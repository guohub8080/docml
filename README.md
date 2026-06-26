# docml

中文公文标记语言：XML → DocIR → docx。

## 安装

```bash
pnpm add docml
# 或全局装 CLI
pnpm add -g docml
```

## CLI 用法

```bash
docml <xml路径> [输出路径]
```

- 不写输出路径时，默认输出同名 `.docx` 到 xml 旁边
- 自动解析 `<style><link>` 的相对引用（相对当前文件目录）

```bash
docml report.xml              # → report.docx（同目录）
docml report.xml out.docx     # → out.docx
docml ./docs/通知.docml       # → ./docs/通知.docx
```

## 库用法

```ts
import { docmlCompile } from 'docml'
import { readFileSync, writeFileSync } from 'node:fs'

const xml = readFileSync('report.xml', 'utf-8')
const compiler = await docmlCompile(xml, {
  readFile: (path, baseDir) => readFileSync(`${baseDir}/${path}`, 'utf-8'),
})

if (!compiler.isSuccess) {
  console.error(compiler.getErrors())
  process.exit(1)
}

const bytes = await compiler.getResult()!.toDocx()
writeFileSync('report.docx', bytes)
```

## 文档

- 格式规范：[`docs/docml-spec.md`](docs/docml-spec.md)
- 解析流水线：[`docs/docml-pipeline.md`](docs/docml-pipeline.md)
