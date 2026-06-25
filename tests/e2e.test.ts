import { describe, it, expect } from 'vitest'
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { docmlCompile } from '../src/index'
import type { DocIR } from '../src/index'

// 读取项目根的 example.xml 作为真实输入
const exampleXml = readFileSync(resolve(__dirname, '../example.xml'), 'utf-8')

describe('docml 端到端', () => {
  it('example.xml 能编译成功（无 error）', () => {
    const compiler = docmlCompile(exampleXml)
    expect(compiler.isSuccess).toBe(true)
    expect(compiler.getErrors()).toEqual([])
  })

  it('编译产物 DocIR 结构完整', () => {
    const compiler = docmlCompile(exampleXml)
    const ir = compiler.getResult()
    expect(ir).not.toBeNull()
    const body = (ir as DocIR).body
    // 至少有 title + 若干段落
    expect(body.length).toBeGreaterThan(0)
    const hasTitle = body.some(b => b.kind === 'title')
    expect(hasTitle).toBe(true)
  })

  it('能导出为 docx（Uint8Array，非空）', async () => {
    const compiler = docmlCompile(exampleXml)
    const ir = compiler.getResult() as DocIR
    const bytes = await ir.toDocx()
    expect(bytes).toBeInstanceOf(Uint8Array)
    expect(bytes.length).toBeGreaterThan(0)
    // docx 是 zip，开头应为 PK（0x50 0x4B）
    expect(bytes[0]).toBe(0x50) // 'P'
    expect(bytes[1]).toBe(0x4b) // 'K'
  })

  it('样式合并：p 的 resolvedStyle 含首行缩进', () => {
    const compiler = docmlCompile(exampleXml)
    const ir = compiler.getResult() as DocIR
    const firstP = ir.body.find(b => b.kind === 'paragraph') as
      | { kind: 'paragraph'; resolvedStyle: { paragraph: { textIndent: number } } }
      | undefined
    expect(firstP).toBeDefined()
    // example.xml 的 style 给 body 设了 text-indent 2em；若未设则用内置默认（也是 2em）
    // 小四 12pt 下 2em = 24pt
    expect(firstP!.resolvedStyle.paragraph.textIndent).toBeGreaterThan(0)
  })

  it('把导出的 docx 写到 dist-test/example.docx（人工打开验证）', async () => {
    const compiler = docmlCompile(exampleXml)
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
