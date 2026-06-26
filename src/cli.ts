#!/usr/bin/env node
// docml CLI：docml <xml路径> [输出路径]
// 不写输出路径时，默认输出同名 .docx 到 xml 旁边。

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname, basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { docmlCompile } from './index.js'
import type { DocIR } from './index.js'

async function main() {
  const args = process.argv.slice(2)

  // 帮助
  if (args.length === 0 || args[0] === '-h' || args[0] === '--help') {
    console.log(`docml —— 中文公文标记语言，XML → docx

用法：
  docml <xml路径> [输出路径]

参数：
  xml路径    输入的 .xml / .docml 文件路径
  输出路径   可选。不写则默认输出同名 .docx 到 xml 旁边

示例：
  docml report.xml              # → report.docx（同目录）
  docml report.xml out.docx     # → out.docx
  docml ./docs/通知.docml       # → ./docs/通知.docx`)
    process.exit(0)
  }

  const inputPath = resolve(args[0])
  if (args.length < 1) {
    console.error('错误：缺少 xml 路径。运行 docml --help 查看用法。')
    process.exit(1)
  }

  // 默认输出：同名 .docx 放旁边
  const outputPath =
    args[1] !== undefined
      ? resolve(args[1])
      : resolve(
          dirname(inputPath),
          basename(inputPath, extname(inputPath)) + '.docx',
        )

  // 读输入
  let xml: string
  try {
    xml = readFileSync(inputPath, 'utf-8')
  } catch (e) {
    console.error(`错误：无法读取输入文件 ${inputPath}\n  ${(e as Error).message}`)
    process.exit(1)
  }

  // readFile：用于 <link> 外部样式引用（相对当前文件目录）
  const baseDir = dirname(inputPath)
  const readFile = (path: string, dir?: string) => {
    const from = dir ?? baseDir
    return readFileSync(resolve(from, path), 'utf-8')
  }

  // 编译
  const compiler = await docmlCompile(xml, { readFile, baseDir })

  // 错误报告
  if (!compiler.isSuccess) {
    console.error('编译失败，发现以下 error：')
    for (const e of compiler.getErrors()) {
      console.error(`  [error] ${e.message}`)
    }
    process.exit(1)
  }

  // warning 提示（不阻断）
  const warns = compiler.getWarnings()
  if (warns.length > 0) {
    console.error('提示：')
    for (const w of warns) {
      console.error(`  [warning] ${w.message}`)
    }
  }

  // 导出 docx
  const ir = compiler.getResult() as DocIR
  try {
    const bytes = await ir.toDocx()
    writeFileSync(outputPath, bytes)
    console.log(`已生成：${outputPath}`)
  } catch (e) {
    console.error(`错误：导出 docx 失败\n  ${(e as Error).message}`)
    process.exit(1)
  }
}

main().catch(e => {
  console.error(`错误：${(e as Error).message}`)
  process.exit(1)
})

// 标记 fileURLToPath 已使用（避免某些打包器警告，CLI 用 ESM）
void fileURLToPath
