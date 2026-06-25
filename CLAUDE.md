# CLAUDE.md

本文件为 Claude Code (claude.ai/code) 在本仓库中工作时提供指导。

## 工作流程

- 每次对话结束前，自动 commit 当前未提交的所有改动（`git add -A`），提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/) 规范
- **绝对禁止执行 `git push` 或任何推送到远程仓库的命令**

## 项目概述

`docml` 是一种用 **XML** 书写的**公文标记语言**，专门用于中文公文的内容记录与排版输出，可导出为 Word（.docx）和 PDF（计划中）。

- **格式规范**：[`docs/docml-spec.md`](docs/docml-spec.md)（v0.1）。XML 单根 `<docml>`，四块 meta/body/style/page-layout；body 元素 title/center-title/h1-h4/p/g/span/br/sign-off/remark；class 派生变体机制（所有 body 标签都能带 class，g/remark 除外）。
- **解析流水线**：[`docs/docml-pipeline.md`](docs/docml-pipeline.md)。3 个阶段（s1 parse → s2 validate → s3 build），**终点是 `DocIR`**；校验单列 s2；docx 导出是 `DocIR` 的**方法**（手写 OOXML + jszip），不是阶段。

## 架构决策

### 解析流水线：函数式（对齐 tonicml-js）

每阶段是纯函数 `sN(prev: StageResult<Prev>) => StageResult<Curr>`，失败不中断。`StageResult<T>` 带 `result/log/is_valid/duration_ms`。编排器 `docmlCompile(xml)` 顺序串联 s1–s3，对外返回带 `getResult()/getStageResult(n)/getErrors()/getWarnings()/isSuccess/stageDurations` 的编译器实例。

### 样式合并是核心难点

docml 承担排版（区别于 tonicml）。样式合并遵循**逐属性 fallback**（spec §6.4.1）：class 选择器 → 标签选择器 → 继承父 → 内置默认。`em`/`L` 单位依赖当前字号/行距，换算必须在合并后进行。

## 常用命令

```bash
pnpm install          # 安装依赖
pnpm typecheck        # 仅类型检查
pnpm build            # 构建库（ESM + CJS，preserveModules）
pnpm test             # 运行 vitest 测试（watch 模式）
pnpm test:run         # 运行测试一次
```

## 模块结构

```
src/
├── index.ts                  # 统一导出（docmlCompile, DocIR, 类型）
├── stages/                   # 解析流水线（函数式）
│   ├── index.ts              # 编排器 docmlCompile()
│   ├── s1_parse/             # XML → DocNode 树
│   ├── s2_validate/          # DocNode 校验
│   └── s3_build/             # DocNode → DocIR（装配 + 样式合并）
├── ir/                       # DocIR 及其类型
│   └── types.ts
├── style/                    # 样式合并引擎
│   ├── builtin.ts            # 内置默认样式
│   ├── units.ts              # 单位换算（em/L/磅/cm/mm + 字号名表）
│   └── merge.ts              # resolveBlockStyle() / resolveSpanStyle()
├── docx/                     # DocIR.toDocx()：OOXML 序列化（手写）+ jszip
│   ├── toDocx.ts
│   └── escape.ts             # escapeXml()
└── utils/                    # StageResult / LogEntry / 工具函数
    └── types.ts
```

## 构建架构

- **Vite + Rollup**，`preserveModules: true`，每个源文件在 dist 中保持独立模块
- **双格式**：ESM (`dist/esm/*.mjs`) + CJS (`dist/cjs/*.cjs`)
- **类型**：`tsc --emitDeclarationOnly` 输出到 `dist/types/`
- **外部依赖**：`fast-xml-parser`（XML 解析）、`docx`（docx 生成，dolanmiu/docx 库）
- **导出用 docx 库**：能用优秀轮子就不造——OOXML 规范数千页，手写不现实；IR 仍手写（核心价值），导出层用库
