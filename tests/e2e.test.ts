import { describe, it, expect } from 'vitest'
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { docmlCompile } from '../src/index'
import type { DocIR } from '../src/index'

// 读取项目根的 example.xml 作为真实输入
const exampleXml = readFileSync(resolve(__dirname, '../example.xml'), 'utf-8')

describe('docml 端到端', () => {
  it('example.xml 能编译成功（无 error）', async () => {
    const compiler = await docmlCompile(exampleXml)
    expect(compiler.isSuccess).toBe(true)
    expect(compiler.getErrors()).toEqual([])
  })

  it('编译产物 DocIR 结构完整', async () => {
    const compiler = await docmlCompile(exampleXml)
    const ir = compiler.getResult()
    expect(ir).not.toBeNull()
    const body = (ir as DocIR).body
    // 至少有 title + 若干段落
    expect(body.length).toBeGreaterThan(0)
    const hasTitle = body.some(b => b.kind === 'title')
    expect(hasTitle).toBe(true)
  })

  it('能导出为 docx（Uint8Array，非空）', async () => {
    const compiler = await docmlCompile(exampleXml)
    const ir = compiler.getResult() as DocIR
    const bytes = await ir.toDocx()
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeGreaterThan(0)
    // docx 是 zip，开头应为 PK（0x50 0x4B）
    expect(bytes[0]).toBe(0x50) // 'P'
    expect(bytes[1]).toBe(0x4b) // 'K'
  })

  it('样式合并：p 的 resolvedStyle 含首行缩进', async () => {
    const compiler = await docmlCompile(exampleXml)
    const ir = compiler.getResult() as DocIR
    const firstP = ir.body.find(b => b.kind === 'paragraph') as
      | { kind: 'paragraph'; resolvedStyle: { paragraph: { textIndent: number } } }
      | undefined
    expect(firstP).toBeDefined()
    // example.xml 的 style 给 body 设了 text-indent 2em；若未设则用内置默认（也是 2em）
    // 小四 12pt 下 2em = 24pt
    expect(firstP!.resolvedStyle.paragraph.textIndent).toBeGreaterThan(0)
  })

  it('标题类标签走样式合并：title 的 resolvedStyle 含方正小标宋简体', async () => {
    const compiler = await docmlCompile(exampleXml)
    const ir = compiler.getResult() as DocIR
    const title = ir.body.find(b => b.kind === 'title') as
      | { kind: 'title'; resolvedStyle: { font: { fontFamilyZh: string } } }
      | undefined
    expect(title).toBeDefined()
    // example.xml style 里 title 设了方正小标宋简体
    expect(title!.resolvedStyle.font.fontFamilyZh).toBe('方正小标宋简体')
  })

  it('把导出的 docx 写到 dist-test/example.docx（人工打开验证）', async () => {
    const compiler = await docmlCompile(exampleXml)
    const ir = compiler.getResult() as DocIR
    const bytes = await ir.toDocx()
    const outDir = resolve(__dirname, '../dist-test')
    mkdirSync(outDir, { recursive: true })
    const outPath = resolve(outDir, 'example.docx')
    writeFileSync(outPath, bytes)
    // 不断言内容，只确保文件写出成功（人工用 Word/WPS 打开验证）
    expect(bytes.length).toBeGreaterThan(0)
  })
})

describe('docml <link> 外部样式引用', () => {
  // 用一个虚拟文件系统（Map）模拟 readFile
  const fixturesDir = resolve(__dirname, 'fixtures')
  const readFile = (path: string, baseDir?: string) => {
    const fullPath = baseDir ? resolve(baseDir, path) : resolve(fixturesDir, path)
    return readFileSync(fullPath, 'utf-8')
  }

  it('link 引入外部 style：title 字号被 base-style 覆盖', async () => {
    const xml = `<docml>
      <body><title>测试</title></body>
      <style>
        <link href="base-style.docml" />
      </style>
    </docml>`
    const compiler = await docmlCompile(xml, { readFile, baseDir: fixturesDir })
    expect(compiler.isSuccess).toBe(true)
    const ir = compiler.getResult() as DocIR
    const title = ir.body.find(b => b.kind === 'title') as
      | { kind: 'title'; resolvedStyle: { font: { fontFamilyZh: string; fontSize: number } } }
      | undefined
    // base-style.docml 里 title 是黑体二号（22pt）
    expect(title!.resolvedStyle.font.fontFamilyZh).toBe('黑体')
    expect(title!.resolvedStyle.font.fontSize).toBe(22)
  })

  it('本地 style 覆盖 link：本地 title 字体盖过 base-style', async () => {
    const xml = `<docml>
      <body><title>测试</title></body>
      <style>
        <link href="base-style.docml" />
        <title>
          <font><font-family-zh>楷体</font-family-zh></font>
        </title>
      </style>
    </docml>`
    const compiler = await docmlCompile(xml, { readFile, baseDir: fixturesDir })
    expect(compiler.isSuccess).toBe(true)
    const ir = compiler.getResult() as DocIR
    const title = ir.body.find(b => b.kind === 'title') as
      | { kind: 'title'; resolvedStyle: { font: { fontFamilyZh: string } } }
      | undefined
    // 本地 title 是楷体，盖过 base-style 的黑体
    expect(title!.resolvedStyle.font.fontFamilyZh).toBe('楷体')
  })

  it('循环引用检测：a link b, b link a 报 error', async () => {
    // 构造内存文件系统
    const memFs: Record<string, string> = {
      'a.docml': `<docml><style><link href="b.docml" /></style></docml>`,
      'b.docml': `<docml><style><link href="a.docml" /></style></docml>`,
    }
    const memRead = (path: string) => memFs[path] ?? ''
    const compiler = await docmlCompile(memFs['a.docml'], { readFile: memRead, baseDir: '/mem' })
    // 循环引用应报 error
    const errs = compiler.getErrors()
    expect(errs.length).toBeGreaterThan(0)
    expect(errs.some(e => e.message.includes('循环引用'))).toBe(true)
  })

  it('未提供 readFile 时，link 记 warning 不报 error', async () => {
    const xml = `<docml>
      <body><title>测试</title></body>
      <style>
        <link href="base-style.docml" />
      </style>
    </docml>`
    const compiler = await docmlCompile(xml) // 无 options
    expect(compiler.isSuccess).toBe(true) // 无 error
    const warns = compiler.getWarnings()
    expect(warns.some(w => w.message.includes('readFile'))).toBe(true)
  })
})
