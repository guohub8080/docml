# docml 解析流水线

本文件讲清楚 docml 从 XML 输入到导出 docx/pdf 的**解析方式与数据模型**。格式定义见 [`docml-spec.md`](docml-spec.md)，本文只管"怎么解析、怎么导出"。

---

## 1. 总览

docml 的处理是一条单向流水线，终点是 **`DocIR`**（文档中间表示）。导出（docx/pdf）是 `DocIR` 的**方法**，不是流水线阶段。

```
XML 字符串
   │
   ▼
┌─────────────────────────────────────────┐
│  docmlCompile(xml)                      │
│                                         │
│   s1 parse      XML → DocNode 树        │   ← 结构解析
│      │                                  │
│      ▼                                  │
│   s2 validate  DocNode → DocNode（校验） │   ← 合法性检查
│      │                                  │
│      ▼                                  │
│   s3 build      DocNode → DocIR         │   ← 装配 + 样式合并（终点）
│                                         │
└─────────────────────────────────────────┘
   │
   ▼
DocIR
   │
   ├── toDocx()  → .docx 文件（用 docx 库，dolanmiu/docx）
   └── toPdf()   → .pdf 文件（计划中）
```

三个阶段，比 tonicml（5 阶段）少——因为 docml 没有"音符原子文法""作用域""时值系统"这些复杂语义，工作主要是**结构解析 + 样式合并**，不需要拆那么细。

---

## 2. 设计原则

### 2.1 函数式阶段（对齐 tonicml）

每个阶段是纯函数 `sN(prev: StageResult<Prev>) => StageResult<Curr>`，签名与 tonicml 完全一致：

```ts
interface StageResult<T> {
  result: T          // 该阶段的产物；失败时为 null
  log: LogEntry[]    // 累积的诊断信息（error / warning / info）
  is_valid: boolean  // 本阶段是否成功
  duration_ms: number
}
```

**失败不中断**：某个阶段失败，后续阶段仍会执行（拿到 `result: null` 时直接透传失败状态）。这样编排器跑完一次就能收集**所有**错误，而不是在第一个错误处停下——作者改一次、看全全部问题。

### 2.2 编排器 `docmlCompile`

```ts
async function docmlCompile(
  xml: string,
  options?: {
    readFile?: (path: string, baseDir?: string) => Promise<string> | string
    baseDir?: string
  },
): Promise<DocmlCompiler>
```

异步：因 s3 解析 `<style><link>` 需读文件。`readFile` 由调用方提供（环境无关：Node 传 `fs.readFileSync`，浏览器传 `fetch`）；未提供时 `<link>` 记 warning 被忽略。

顺序串联 s1 → s2 → s3，返回一个编译器实例，对外暴露：

| 方法 / 属性 | 含义 |
| :-- | :-- |
| `getResult()` | 终点产物 `DocIR`（失败为 null） |
| `getStageResult(n)` | 第 n 阶段的 `StageResult` |
| `getErrors()` | 全流水线累积的 error 级日志 |
| `getWarnings()` | 全流水线累积的 warning 级日志 |
| `isSuccess` | 整条流水线是否成功 |
| `stageDurations` | 各阶段耗时（调试/性能用） |

---

## 3. 各阶段详解

### s1 parse：XML → DocNode 树

**输入**：XML 字符串。
**输出**：`DocNode`——一棵保留原始结构的 JSON 树。
**职责**：把 XML 解析成树，**不做任何语义判断**。用 `fast-xml-parser`（docml 唯一运行时依赖，与 tonicml-js 一致）。

```ts
// DocNode 是对 XML 节点的中立表示
interface DocNode {
  tag: string                    // 标签名，如 'p' / 'title' / 'span'
  attrs: Record<string, string>  // 属性，如 { class: 'quote', remark: '...' }
  children: DocNode[]            // 子元素（元素节点）
  text?: string                  // 文本内容（叶子节点的文字）
}
```

s1 只关心"XML 合法 + 能成树"，不管标签名是否认识、属性是否有意义——那是 s2 的事。XML 本身非法（标签未闭合等）时，fast-xml-parser 报错，s1 捕获后记 error、`is_valid = false`。

> 注：XML 原生注释 `<!-- -->` 在此阶段被丢弃；`remark` 属性/标签被保留进 DocNode（它们是 docml 语义，不是 XML 注释，见 spec §5）。

### s2 validate：DocNode → DocNode（校验）

**输入**：s1 的 `DocNode`。
**输出**：同一个 `DocNode`（校验不改结构，只记日志）。
**职责**：检查结构合法性，产出 error / warning，**不修改树**。

校验项（含但不限于）：

| 检查 | 级别 | 说明 |
| :-- | :-- | :-- |
| 根必须是 `<docml>` | error | 整棵树的根 tag |
| `<docml>` 的直接子元素只能是 meta/body/style/page-layout | error | 四块之外报错 |
| 标签名是否在已知集合内 | error | 未知标签（拼写错误等） |
| `<span>`/`<br/>` 是否嵌在块级元素内 | error | 内联元素不能单独在 `<body>` 直接子级（spec §4.6） |
| 标题层级是否递进 | warning | h1 后直接 h4 等（spec §4.3，警告非错误） |
| `<sign-off>` 的子元素是否为 org/date | warning | 出现未知子元素提示 |

> s2 之所以单列（不并入 s1 或 s3），是因为**校验逻辑独立于解析与装配**：换一套校验规则不影响 s1 的树构造，也不影响 s3 的 IR 装配。这与 tonicml "校验不单列、各阶段自校验" 的做法略不同——docml 阶段少，把校验集中在一处更好维护。

### s3 build：DocNode → DocIR（装配 + 样式合并）

**输入**：s2 校验通过的 `DocNode`。
**输出**：`DocIR`——**流水线终点**。
**职责**：把 DocNode 装配成结构化 IR，并完成**样式解析与合并**（这是 docml 的核心难点，见 §4）。

s3 做三件事：

1. **内容装配**：把 `<body>` 的 DocNode 流转成 `Block[]` 数组（IR 的主体）。
2. **样式解析**：把 `<style>` 的选择器块解析成 `StyleRule[]`。
3. **样式合并**：为每个 Block 计算出**最终生效的样式**（resolve 内置默认 → 标签选择器 → 类选择器，含继承）。

> 校验未通过（s2 有 error）时，s3 仍可执行——基于"尽可能产出 IR"的原则，让作者能预览部分结果；但 `DocmlCompiler.isSuccess` 为 false，提示有错误。

---

## 4. 样式合并（s3 的核心）

这是 docml 区别于 tonicml 的关键：docml **承担排版**，样式合并是重中之重。

### 4.1 合并的层级

每个元素最终生效的样式，由低到高合并自（spec §6.4）：

```
全局内置默认（仿宋_GB2312/三号）
   └─ body 标签选择器（全局正文基线）
       └─ 标签专属内置默认（title=方正小标宋/h1=黑体 等）
           └─ 标签选择器（<p>/<h1>，含 link 顺序叠加）
               └─ 类选择器（<p class="quote">）
                   └─ 行内声明（计划中）
```

后者覆盖前者。其中"类选择器永远高于同类标签选择器，与书写顺序无关"（spec §6.4 绝对规则）。

**块级标签平级，不继承父**：title/p/h1 各自走"标签 → body → 全局 builtin"，互不继承。
**内联 span 例外，继承父**：span 嵌在 p 内，链是"span标签 → 继承父p → body → 全局"。

### 4.2 合并的算法

```ts
// 伪代码：解析某 Block 的最终样式
function resolveStyle(
  block: Block,
  rules: StyleRule[],
  parentStyle: ResolvedStyle   // 继承来源
): ResolvedStyle {
  // 1. 继承：从父元素继承字体属性（段落属性不继承）
  let s = { ...parentStyle }

  // 2. 内置默认
  s = merge(s, BUILTIN_DEFAULT[block.tag])

  // 3. 标签选择器（命中 <p> / <h1> 等）
  const tagRule = rules.find(r => r.selector.matches(block.tag, null))
  if (tagRule) s = merge(s, tagRule.style)

  // 4. 类选择器（命中 <p class="quote"> 等，class 优先于 tag）
  if (block.class) {
    const classRule = rules.find(r => r.selector.matches(block.tag, block.class))
    if (classRule) s = merge(s, classRule.style)   // 盖过第 3 步
  }

  return s
}
```

关键点：

- **字体属性继承，段落属性不继承**：`<span>` 继承 `<p>` 的字体（font-family/size/bold...），但不继承段落属性（缩进、行距是段落级，内联元素无段）。
- **merge 是浅合并**：后者的已声明属性覆盖前者，未声明的保留前者。不存在"半个属性"合并。

### 4.3 单位换算

s3 在合并时把**人写的单位**统一换算成**导出用的绝对值**（磅）：

| 输入 | 换算 | 时机 |
| :-- | :-- | :-- |
| `2em` | `2 × 当前字号(磅)` | 需当前字号，合并后才知道 |
| `0.5L` | `0.5 × 单倍行距` | 需行距上下文 |
| `2`（裸数字） | `2 磅` | 直接 |
| `2.54cm` | `2.54 × 28.35` | 直接 |
| `小四`（字号名） | `12 磅`（查附录 A.2 表） | 直接 |

> `em`/`L` 的换算依赖上下文（当前字号/行距），所以**单位换算必须在样式合并之后**，不能用解析期的字面值。这是 s3 把"装配 + 合并 + 换算"放一起的原因。

---

## 5. DocIR 数据模型

流水线终点。以下是核心类型（约定，待实现）：

```ts
/** 文档中间表示——流水线终点 */
interface DocIR {
  meta: Meta
  body: Block[]              // 主体内容流
  pageLayout: PageLayout     // 物理版面
  styleRules: StyleRule[]    // 已解析的样式规则（合并前）
  log: LogEntry[]            // 全流水线累积日志
  toDocx(opts?): Uint8Array  // → docx（方法，非阶段）
  toPdf?(opts?): Uint8Array  // → pdf（计划中）
}

/** 元信息 */
interface Meta {
  title?: string
  author?: string
  date?: string
  time?: string
  id?: string
  docType?: string           // <doc-type>
}

/** 物理版面 */
interface PageLayout {
  size: string               // 'A4' 等
  orientation: 'portrait' | 'landscape'
  margin: { top; bottom; left; right }  // 已换算为磅
  pageNumber: {
    show: boolean
    align: 'left' | 'center' | 'right'
    position: 'top' | 'bottom'
    start: number
    font?: ResolvedFont
  } | null                   // null = 不显示
}

/** 块级元素——body 流的每一项 */
type Block =
  | { kind: 'title'; text: string }
  | { kind: 'center-title'; text: string }
  | { kind: 'heading'; level: 1|2|3|4; text: string }
  | { kind: 'paragraph'; runs: InlineRun[]; class?: string }
  | { kind: 'group'; children: Block[]; class?: string }       // <g>
  | { kind: 'sign-off'; org?: string; date?: string }
  | { kind: 'remark'; text: string }                            // 独立 <remark>

/** 内联片段——paragraph.runs 的每一项 */
type InlineRun =
  | { kind: 'text'; text: string }
  | { kind: 'span'; text: string; class?: string; resolvedStyle: ResolvedStyle }
  | { kind: 'br' }                                             // 软换行

/** 已合并的最终样式（每个元素都带一份） */
interface ResolvedStyle {
  font: ResolvedFont
  paragraph: ResolvedParagraph
}

interface ResolvedFont {
  fontFamilyZh: string
  fontFamilyEn: string
  fontSize: number            // 磅
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  color: string               // #RRGGBB
}

interface ResolvedParagraph {
  textAlign: 'left'|'center'|'right'|'justify'
  textIndent: number          // 磅（已换算）
  hangingIndent: number       // 磅
  lineSpacing: { rule: 'multiple'|'exact'; value: number }
  marginTop: number           // 磅
  marginBottom: number        // 磅
}
```

### 5.1 关键设计说明

- **每个 Block / InlineRun 自带 `resolvedStyle`**：样式合并在 s3 一次完成，下游导出（docx/pdf）直接读，无需再次合并。这与 tonicml "`ScoreIR.toMidiBytes()` 只读 IR" 的哲学一致——IR 是自洽的，导出阶段不回看源码。
- **`<g>` 透明**：`group` 在 IR 里保留（供下游识别分组），但其 `resolvedStyle` 不影响子元素——子元素的样式独立合并（spec §4.5，g 不影响布局/句容）。
- **`<br/>` 是 InlineRun 一种**：软换行是段内断行，属于 paragraph 的 runs，不独立成 Block（spec §4.6）。
- **remark 双形态**：作为属性的 remark 存在各 Block/InlineRun 的 `attrs`（IR 里可保留 `remark?: string` 字段）；作为标签的 `<remark>` 是独立的 Block（`kind: 'remark'`），不渲染。

---

## 6. 导出

导出是 `DocIR` 的方法，不是流水线阶段。

### 6.1 toDocx()

用 **docx 库**（[dolanmiu/docx](https://github.com/dolanmiu/docx)）序列化为 .docx。docx 本质是 OOXML 的 zip 包，规范体量数千页、必需文件极多——手写不现实也不可靠，直接用成熟库负责打包所有必需文件（`[Content_Types].xml`、`word/styles.xml`、`docProps/*` 等）和 OOXML 细节。

> 为什么用 docx 库？我们 spec 里的难点它全支持：中西文字体分流（`font: { ascii, eastAsia, hAnsi }`）、悬挂缩进（`indent: { hanging }`）、行距（多倍/固定，`spacing: { line, lineRule }`）、页边距/纸张（`section.properties`）、页眉页脚页码（`Footer`/`Header` + `PageNumber`）。能用好轮子就不造，导出层薄而可靠。
>
> DocIR 已经把样式合并完，导出阶段只是把 IR 机械翻译成 docx 库的 API 调用——IR 是手写的（核心价值所在），导出层用库（避免重复造轮子）。

| docml 概念 | docx 库 API |
| :-- | :-- |
| Block（paragraph/heading） | `new Paragraph({ children, alignment, spacing, indent })` |
| InlineRun（text/span） | `new TextRun({ text, font, size, bold, ... })` |
| `<br/>` 软换行 | `new TextRun({ break: 1 })` |
| ResolvedFont | `font: { ascii, hAnsi, eastAsia }`、`size`(半磅)、`bold`、`italics`、`underline`、`strike`、`color` |
| ResolvedParagraph | `alignment`、`indent: { firstLine, hanging }`、`spacing: { line, lineRule, before, after }` |
| PageLayout.size/orientation | `section.properties.page.size` |
| PageLayout.margin | `section.properties.page.margin` |
| PageLayout.pageNumber | `footers`/`headers` + `PageNumber.CURRENT` |

> 中西文字体一对一映射到 docx 库的 `font.eastAsia`（`fontFamilyZh`）和 `font.ascii`/`font.hAnsi`（`fontFamilyEn`），这正是 spec §6.2 "字体族分中西文"的设计依据。文本转义由 docx 库内部处理，无需自己写 escapeXml。

#### 单位换算（导出层）

docx 库的单位与 docml 内部不同，导出时换算：

| docml（磅） | docx 库 | 说明 |
| :-- | :-- | :-- |
| 字号 N 磅 | `size: N * 2` | docx 字号是半磅 |
| 缩进/边距 N 磅 | twips `N * 20` | 1 磅 = 20 twips |
| 多倍行距 K | `line: K * 240, lineRule: 'auto'` | 240 = 单倍 |
| 固定行距 N 磅 | `line: N * 20, lineRule: 'exact'` | twips |

#### 已知限制：文档网格（snapToGrid）

Word 段落属性里有"如果定义了文档网格，则对齐到网格"（`<w:snapToGrid>`），默认勾选。公文排版常需**关闭**它，否则中文行距会被网格干扰。但 docx 库（dolanmiu/docx）**不支持**这个属性（[Issue #584](https://github.com/dolanmiu/docx/issues/584)），v0.1 不做后处理注入。

> 若确需关闭，可在导出的 docx 里用 Word 手动取消勾选，或等 docx 库支持后再补。这属于导出层的已知缺口，不影响 docml 格式定义本身。

### 6.2 toPdf()（计划中）

两条候选路线，待定：

1. **docx → pdf**：复用 toDocx()，再用 LibreOffice/headless 转 pdf（依赖外部工具，但保真度高）。
2. **DocIR → pdf 直写**：用 pdf-lib 等库直接画（零外部依赖，但要自己处理中文排版/分页/字体嵌入，工作量大）。

---

## 7. 模块划分

```
src/
├── index.ts                  # 统一导出（docmlCompile, DocIR, 类型）
├── stages/                   # 解析流水线（函数式）
│   ├── index.ts              # 编排器 docmlCompile()
│   ├── s1_parse/             # XML → DocNode
│   ├── s2_validate/          # DocNode 校验
│   └── s3_build/             # DocNode → DocIR（装配 + 样式合并）
├── ir/                       # DocIR 及其类型
│   ├── types.ts              # DocIR / Block / InlineRun / ResolvedStyle
│   └── ...
├── style/                    # 样式合并引擎
│   ├── merge.ts              # resolveStyle()
│   ├── units.ts              # 单位换算（em/L/磅/cm/mm + 字号名表）
│   └── builtin.ts            # 内置默认样式
├── docx/                     # DocIR.toDocx()：用 docx 库（dolanmiu/docx）序列化
└── utils/                    # StageResult / LogEntry / 位置工具
```

> 模块划分对齐 tonicml-js 的 `stages/` + `score/`(IR) + `midi/`(导出) 结构，只是 docml 多了独立的 `style/`（因为样式合并是它的核心难点）。

---

## 8. 与 tonicml 的对照

| | tonicml | docml |
| :-- | :-- | :-- |
| 阶段数 | 5（s1–s5） | 3（s1–s3） |
| 核心难点 | 音符原子文法 + 作用域 + 时值 | 样式合并 + 单位换算 |
| IR 终点 | `ScoreIR` | `DocIR` |
| 导出 | `ScoreIR.toMidiBytes()`（手写 SMF） | `DocIR.toDocx()`（用 docx 库） |
| 第三方依赖 | fast-xml-parser（唯一） | fast-xml-parser + docx；pdf 导出待定 |
| 校验 | 不单列，各阶段自校验 | 单列 s2（阶段少，集中维护） |

> 函数式阶段签名、`StageResult<T>`、编排器 API、失败不中断——这些**基础设施完全复用 tonicml 的设计**，只是阶段内容不同。

---

> **本文状态**：v0.1 草案，配合 `docml-spec.md` v0.1。阶段划分与 DocIR 类型为约定，待实现时按需调整。导出 toPdf() 路线待定。
