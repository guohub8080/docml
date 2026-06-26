# docml 用户手册

本手册讲清楚 docml 的格式定义与解析方式。

---

## 1. docml 是什么

docml 是一种用 **XML** 书写的**公文标记语言**，专门用于中文公文（党政机关公文、企业公文、报告等）的**内容记录与排版输出**，可导出为 Word（.docx）和 PDF。

它的设计目标：

- **结构语义化、对标国标**：标签对应《党政机关公文格式》（GB/T 9704-2012）的主体与落款要素，让一份 docml 文档天然就是一份"符合公文规范"的公文。
- **纯内容、排版独立**：内容写在 `<body>`，排版交给 `<style>`。同一份内容，套不同样式就能输出红头文件、白头文件、内部简报。
- **中文友好**：原生支持中文字号名（二号、三号、小四），以及 `em`（字符）、`L`（行）、磅等简练的单位语法，作者按习惯写，换算交给引擎。
- **人 & 机器 & AI 都好读**：写起来像写公文，结构上又是规范的 XML，解析无歧义，便于 AI 生成与分析。

---

## 2. 文档总体结构

一份 docml 文档的根是 `<docml>`，它最多分成四块：

```xml
<docml>
  <meta>          ... </meta>         <!-- ① 元信息：标题、作者、日期等全局描述 -->
  <body>          ... </body>         <!-- ② 文档本体：标题、正文、落款（自上而下） -->
  <style>         ... </style>        <!-- ③ 样式：字体、段落等排版设定 -->
  <page-layout>   ... </page-layout>  <!-- ④ 版面：纸张、页边距、页码等物理页面设定 -->
</docml>
```

| 块 | 职责 | 回答的问题 |
| :-- | :-- | :-- |
| `<meta>` | 元信息 + 全局默认 | "这是一份什么文档？" |
| `<body>` | 真正会被渲染的内容 | "具体写了什么？" |
| `<style>` | 排版设定 | "长什么样？" |
| `<page-layout>` | 物理页面设定 | "用多大的纸、留多少边距、页码怎么排？" |

几条总规则：

- `<docml>` 是唯一的根，整个文档有且只有一个。
- 四块都是 `<docml>` 的直接子元素，**顺序无关**（习惯上 meta → body → style → page-layout）。
- 除 `<body>` 外，其余三块**均可省略**：
  - 缺 `<meta>`：元信息留空。
  - 缺 `<style>`：用内置默认样式（见 §6）。
  - 缺 `<page-layout>`：用普通 Word 默认版面（A4、标准边距，见 §7）。
- `<body>` 也可省略，但那样就是一份空文档，无实际意义。

### 各块的分工

公文的核心是**内容**——标题、正文、落款，这些都是要渲染到版面上的，属于文档本体，而非元数据。把它们统一放在 `<body>` 里，按"标题 → 正文 → 落款"的自然书写顺序自上而下排列；元数据（作者、日期、文种等机器用的描述）放 `<meta>`；**字/行的排版**交给 `<style>`；**纸张、边距、页码等物理页面**交给 `<page-layout>`。四块各司其职，互不重叠。

```xml
<body>
  <title>关于做好防汛工作的通知</title>          <!-- 标题 -->
  <p>正文内容。</p>
  <sign-off>...</sign-off>                       <!-- 落款 -->
</body>
```

> docml 聚焦**内容与排版**，不承担版头版记（发文字号、密级、签发人、抄送、印发等）这类公文行政要素的表达。需要红头文件的版头版记时，交给下游的 Word 模板或排版工具处理。

---

## 3. `<meta>` 详解

`<meta>` 放整份文档的**元信息**，是给机器和下游工具看的描述性数据。里面的字段顺序无关，重复声明以最后一次为准（覆盖）。

> `<meta>` 是"关于这份文档的数据"，不直接渲染到版面上（标题、作者等内容若要显示，写在 `<body>` 里，见 §4）。

### 3.1 文本元信息

纯文本描述，解析器不校验格式：

| 字段 | 含义 | 例 |
| :-- | :-- | :-- |
| `<title>` | 文档标题 | `<title>关于xxx的通知</title>` |
| `<author>` | 作者 / 拟稿人 | `<author>某某单位 某某某</author>` |
| `<date>` | 日期 | `<date>2024-06-01</date>` |
| `<time>` | 时间 | `<time>12:00:00</time>` |
| `<id>` | 标识符 | `<id>example-copy</id>` |

这些都可省略，省略时就是不填写。

### 3.2 文档设定

| 字段 | 含义 | 类型 | 缺省值 |
| :-- | :-- | :-- | :-- |
| `<doc-type>` | 公文种类 | `通知`/`报告`/`请示`/`函`/`决定`/`批复`… | 空（不指定） |

```xml
<doc-type>通知</doc-type>
```

> `<doc-type>` 仅作标记，供下游工具分类、归档，不影响内容本身。具体文种对应的规范格式（字体、字号、行距等）由作者在 `<style>`（见 §6）里手写。
>
> 纸张尺寸、页边距、页码等**物理页面设定**不放在 `<meta>`，而由 `<page-layout>`（见 §7）统一负责。

### 3.3 `<meta>` 完整示例

```xml
<meta>
  <title>关于做好2024年防汛工作的通知</title>
  <author>某某单位 某某某</author>
  <date>2024-06-01</date>
  <time>12:00:00</time>
  <id>example-copy</id>
  <doc-type>通知</doc-type>
</meta>
```

---

## 4. `<body>` 详解

`<body>` 是文档本体——所有会被渲染到版面上的内容都在这里。它是一段**自上而下的块级流**：标题在上，正文居中，落款在下。

### 4.1 核心原则：块级流，自上而下

`<body>` 内的元素按书写顺序**从上到下**排列，每个块级元素独占若干行，前后元素依次堆叠。没有并行、没有时间线——这是文档，不是乐谱。

```xml
<body>
  <title>...</title>             <!-- 标题 -->
  <p>...</p>                     <!-- 正文 -->
  <h1>...</h1>
  <p>...</p>
  <sign-off>...</sign-off>       <!-- 落款 -->
</body>
```

### 4.2 `<body>` 里能放什么

`<body>` 的直接子元素分两类：

| 类别 | 元素 | 作用 |
| :-- | :-- | :-- |
| 标题类 | `<title>` `<center-title>` `<h1>`~`<h4>` | 各级标题 |
| 正文与落款 | `<p>` `<g>` `<sign-off>` | 段落、分组与落款 |

下面分组展开。

### 4.3 标题

#### 文档大标题 `<title>`

整份文档的主标题，居中、大字。习惯上放在文档最前，但**不限出现次数**（省略则为无标题文档）。

```xml
<title>关于做好2024年防汛工作的通知</title>
```

#### 居中标题 `<center-title>`

需要居中显示但非主标题的独立标题（如"摘要"、"附录"），常配合 `<g>` 使用：

```xml
<g>
  <center-title>摘要</center-title>
  <p>这是摘要内容。</p>
</g>
```

#### 副标题 `<subtitle>`

文档副标题，紧跟主标题 `<title>` 之下，常用于补充说明、副题、发布单位等。默认**楷体、居中**，字号介于标题与正文之间。

```xml
<title>关于做好2024年防汛工作的通知</title>
<subtitle>——附防汛台账填报说明</subtitle>
```

> `<subtitle>` 是普通块级标签，**不限出现次数、不限位置**（虽然习惯上紧跟 title）。可带 `class` 派生变体（spec §6.1）。

#### 层级标题 `<h1>`~`<h4>`

公文正文用四级层次组织，对应中文公文习惯的编号体系：

| 标签 | 对应层级 | 典型编号写法 | 示例 |
| :-- | :-- | :-- | :-- |
| `<h1>` | 第一层 | `一、` `二、` `三、` | `<h1>一、总体要求</h1>` |
| `<h2>` | 第二层 | `（一）` `（二）` | `<h2>（一）指导思想。</h2>` |
| `<h3>` | 第三层 | `1.` `2.` | `<h3>1.完善工作机制。</h3>` |
| `<h4>` | 第四层 | `（1）` `（2）` | `<h4>（1）建立台账。</h4>` |

**编号由作者手写进文本，docml 不自动生成。** 这样设计有两个理由：

1. **显式可控**——公文编号一旦印发出去就是定稿，不该被工具隐式改写。
2. **灵活**——作者可按习惯调整（`1.1` `1.2` 或 `1.` `2.`），不被锁死。

```xml
<h1>一、坚持严谨细致工作作风</h1>
<p>...</p>
<h2>（一）以细致入微的态度提高质量。</h2>
<p>...</p>
<h3>1.完善工作流程。</h3>
<p>...</p>
<h4>（1）建立问题台账。</h4>
<p>...</p>
```

> 标题层级**不必严格嵌套**，但应保持递进（不要 h1 后直接 h4）。跨级跳跃会被校验阶段以**警告**（非错误）提示。

### 4.4 殾落 `<p>`

正文段落，最基本的块级元素。`<p>` 内部可包含纯文本和**内联元素**（见 §4.6）。

```xml
<p>在工作中，我们要坚持严谨细致的工作作风，注重细节。</p>
```

#### 带 class 的 `<p>` = 另一个标签

`<p>` 可以带 `class`，带 class 后在 `<style>` 里就是**一个独立的选择器目标**，和不带 class 的 `<p>` 互不干扰：

```xml
<!-- 正文：选 <p> -->
<p>这是普通正文。</p>

<!-- 引用段落：选 <p class="quote">，是另一个目标 -->
<p class="quote">引自《XX文件》的内容。</p>
```

```xml
<!-- style 里分别定义 -->
<p>                          <!-- 命中不带 class 的 <p> -->
  <paragraph><text-indent>2em</text-indent></paragraph>
</p>
<p class="quote">            <!-- 命中带 class="quote" 的 <p>，是独立目标 -->
  <paragraph>
    <text-indent>0</text-indent>
    <margin-left>2em</margin-left>
  </paragraph>
</p>
```

> **带 class 的 `<p>` 相当于派生出一个新标签**。`<p>` 管"普通正文长什么样"，`<p class="quote">` 管"引用段落长什么样"，两者在 `<style>` 里各选各的，class 那个永远盖过普通 `<p>`（见 §6.4）。公文里的"正文/引用/落款行/备注行"等段落变种，都用这套机制，不必各造标签。`<h1>`~`<h4>` 等其它块级标签同理。

### 4.5 分组 `<g>`

`<g>` 是**纯嵌套容器**，把若干元素打包成一个逻辑组，常用于"摘要""附录""附件说明"等需要整体处理的小节。它**不影响任何布局，也不改变句容**——里面的元素该怎么排还是怎么排，`<g>` 只在结构上把它们圈在一起，渲染时如同透明。

```xml
<g>
  <center-title>附件：防汛台账</center-title>
  <p>本台账由各单位填写。</p>
</g>
```

> "不影响布局、不改变句容"意味着：`<g>` 不产生额外间距、不改变子元素的字体/段落、不截断文本流。它纯粹是结构标记，对最终版面零影响。

`<g>` **不能带 `class`**，也不参与 `<style>` 排版——它就是纯粹的分组。但 `<g>` 可以带 `remark`（备注），用来给这组内容加注释：

```xml
<g remark="以下为附件内容">
  <center-title>附件：防汛台账</center-title>
  <p>本台账由各单位填写。</p>
</g>
```

> `<g>` **不允许嵌套**（`<g>` 里再套 `<g>` 没有意义）。需要给子内容标注时，用 `remark`，不要再嵌一层 `<g>`。

### 4.6 内联元素

内联元素**不允许单独出现在 `<body>` 直接子级**，只能嵌在 `<p>`、`<h1>` 等块级元素的文本内部，用于局部强调或样式标记。

#### 内联样式标记 `<span>`

`<span>` 嵌在 `<p>` 等块级元素内部，给一段文字加局部样式。它**靠 `class` 定向**——在 `<style>` 里用 `<span class="xxx">` 选择器给它单独的字体/颜色等，而它之外的文字仍用本段的默认样式：

```xml
<p>细致入微的工作态度是保证质量的重要因素。
<span class="emphasis">一是爱护设备，二是保持环境整洁。</span></p>
```

对应的 `<style>` 写法：

```xml
<span class="emphasis">
  <font>
    <bold>true</bold>
    <color>#CC0000</color>
  </font>
</span>
```

`<span>` 也可以**裸用**（不加 class）。裸 `<span>` 不改变任何样式，默认与所在段落一致——它只是结构上的包裹，可用来给下游工具标记一段文本的位置/范围，或留作后续加 class 的占位：

```xml
<p>正文 <span>这段先标记，样式待定</span> 正文</p>
```

> `class` 名字自由取（`emphasis`/`highlight`/`quote`…），docml 不预设其样式，具体加粗/变色全由 `<style>` 决定。
>
> **覆盖关系**：`<span>` 的设定**优先于**所在 `<p>`。`<span>` 默认继承 `<p>` 的字体；一旦 `<span>`（或它的 class）显式声明了某属性，就以 `<span>` 的为准——子级盖过父级（见 §6.4）。

#### 软换行 `<br/>`

在段落**内部**断行，但不另起新段落——视觉上换了一行，仍属于同一个 `<p>`，首行缩进、行距、对齐都延续。对应 Word 里 Shift+Enter 的手动换行符。

```xml
<p>地址：北京市XX区XX路1号<br/>邮编：100000<br/>电话：010-XXXXXXXX</p>
```

| | `<br/>` 软换行 | 另起 `<p>` |
| :-- | :-- | :-- |
| 是否分段 | 否，仍是同一段落 | 是，新段落 |
| 首行缩进 | 不触发（延续本段） | 触发（新段首行缩进） |
| 段间距 | 无（段内紧凑衔接） | 有（段前段后距） |
| 适合 | 一段内的强制断行（地址、诗词、签名行） | 内容上独立的另一层意思 |

> `<br/>` 是自闭合空标签，写 `<br/>` 或 `<br></br>` 均可。它只在**段内**生效——放在 `<body>` 直接子级（段外）没有意义。
>
> `<br/>` 用的是**软换行**：断行不断段。换句话说，它把一个逻辑段落"折"成多个视觉行，但段落的属性（缩进、行距、对齐）和它作为一个整体的语义都不变。这正是 Word 软回车（手动换行符）的行为。

#### 用 `<span class>` 实现强调、下划线等

docml **不单独定义** `<strong>`/`<em>`/`<underline>` 等强调标签——它们本质都是"带不同 class 的 `<span>`"，靠 `<style>` 赋予样式。所谓"加粗""下划线""着重"，就是给 `<span>` 挂个 class，再在 `<style>` 里给这个 class 定字体属性：

```xml
<!-- 正文里用 -->
<p>本通知自<span class="strong">发布之日起执行</span>，请各单位
<span class="underline">务必按时落实</span>。</p>
```

```xml
<!-- style 里定义这些 class 长什么样 -->
<span class="strong">
  <font><bold>true</bold></font>          <!-- 强调 = 加粗 -->
</span>
<span class="underline">
  <font><underline>true</underline></font> <!-- 下划线 -->
</span>
<span class="key">
  <font>
    <bold>true</bold>
    <color>#CC0000</color>                <!-- 关键词 = 加粗+红色 -->
  </font>
</span>
```

> 这是 docml 的核心模型：**少量基础标签 + class 派生变体**，靠 `<style>` 撑起一切。强调、着重、引用、关键词……这些语义上的"变种"，不必各造一个标签，全部由 `<span class="名字">` 承载，class 名自由取，样式自由定。`<p>`、`<h1>` 等块级标签同理（见 §4.4）。

### 4.7 落款 `<sign-off>`

公文末尾的落款——发文单位 + 成文日期。`<sign-off>` 是一个容器，内部按习惯放单位与日期：

```xml
<sign-off>
  <org>XX市人民政府</org>
  <date>2024年6月1日</date>
</sign-off>
```

| 子元素 | 含义 | 备注 |
| :-- | :-- | :-- |
| `<org>` | 发文单位 | 纯文本 |
| `<date>` | 成文日期 | 纯文本，习惯写"2024年6月1日" |

> 落款通常**右对齐**，单位在上、日期在下。具体位置由 `<style>` 控制。

---

## 5. 备注 `remark`

`remark` 是写给人看的**备注**，用来给文档任何一处加注释——说明写作意图、标段落、提醒自己……它**纯粹是描述性的，不影响任何渲染内容**，导出 docx/pdf 时不会出现，只供源码阅读与下游分析。

先分清 remark 和 XML 原生注释 `<!-- ... -->`：

| | XML 注释 `<!-- ... -->` | 备注 remark |
| :-- | :-- | :-- |
| 来源 | XML 标准自带 | docml 的语义元素 |
| 解析器 | 通常丢弃，不进文档数据 | 保留，原样存进文档数据 |
| 归属 | 游离文本，无归属对象 | 可挂在具体元素上（属性），也可独立存在（元素） |
| 下游可用 | 否 | 是——分析工具能取到 |

```xml
<body>
  <!-- 这条注释只给看源码的人，解析后消失 -->
  <p remark="此段待领导审定">...内容...</p>   <!-- 备注被保留 -->
</body>
```

两种等价写法：

### 5.1 作为属性

**几乎所有元素**都可带 `remark="..."`：

```xml
<title remark="标题待定，先用占位">关于xxx的通知</title>
<h1 remark="本节是重点">一、总体要求</h1>
```

### 5.2 作为标签 `<remark>`

`<remark>` 也可以作为一个**独立元素**，直接放在 `<body>`（或 `<g>` 等容器）里，作为一段游离的注释。它**不归属于任何具体元素**，只说明它所在位置附近的内容：

```xml
<body>
  <remark>以下三段引自上级文件，勿改</remark>
  <p>...</p>
  <p>...</p>
</body>
```

也可以紧贴某个元素，就近说明：

```xml
<h1>一、总体要求</h1>
<remark>本节为重点，篇幅不少于500字</remark>
<p>...</p>
```

标签写法适合**没有明确归属对象**的说明（一段总述、一句提醒），或者内容较长、不方便塞进属性的情况。

### 5.3 两种写法的取舍

| | 属性 `remark="..."` | 标签 `<remark>...</remark>` |
| :-- | :-- | :-- |
| 归属对象 | 明确——挂在谁身上就说谁 | 无固定归属，说明所在位置附近 |
| 适合 | 简短、针对某个具体元素 | 较长、或概括性的说明 |
| 位置 | 跟随元素，可在元素内任意位置 | 独占一行，按书写顺序混排在流里 |
| 占行 | 占该元素自身 | **不占任何行**（不渲染、不出现在版面上） |

> 无论哪种写法，remark 都**不渲染、不占行、不改变结构**——它只负责把注释存进文档数据，供人或下游工具取用。

---

## 6. `<style>` 样式详解

`<style>` 是 docml 承担排版的核心。它定义**每个元素长什么样**——字体、字号、对齐、缩进、行距、间距。

### 6.1 核心原则：按选择器定向

`<style>` 内部是若干**选择器块**，每个块以一个元素名或带 `class` 的元素开头，内部声明该目标的字体与段落属性：

```xml
<style>
  <body>
    <font>...</font>
    <paragraph>...</paragraph>
  </body>
  <title>
    <font>...</font>
    <paragraph>...</paragraph>
  </title>
  <p class="quote">
    <font>...</font>
  </p>
  <span class="emphasis">
    <font><bold>true</bold></font>
  </span>
</style>
```

选择器分两种：

| 选择器 | 写法 | 匹配 |
| :-- | :-- | :-- |
| 标签选择器 | `<body>` `<title>` `<p>` `<h1>` | 该标签的所有实例 |
| 类选择器 | `<p class="quote">`、`<span class="emphasis">` | 带 `class="..."` 的对应标签 |

#### `<link>`：引用外部 style

`<style>` 内可以用 `<link>` 子元素引用另一个 docml 文件的样式。被引文件可以是完整文档（取其 `<style>` 块），也可以是**只有 `<style>`、无 `<body>` 的纯样式文件**。

```xml
<style>
  <link href="./styles/base.docml" />   <!-- 引入基线样式 -->
  <link href="./styles/report.docml" /> <!-- 覆盖基线 -->
  <title>...</title>                     <!-- 本地，覆盖所有 link -->
</style>
```

| 属性 | 含义 |
| :-- | :-- |
| `href` | 被引 docml 文件的路径（相对当前文件） |

**合并规则：按文档顺序叠加，后者盖前者。** `<link>` 和本地选择器一视同仁——先写的 link 是基线，后写的 link 覆盖它，本地选择器覆盖所有 link。

**链式引用**：被 link 的文件里又可以有 `<link>`，递归解析。例如 `a → b → c`，c 的样式也会并入 a。

**循环检测**：若出现 `a → b → a` 的循环，解析时检测到已访问的路径则记 error 并停止该分支递归，不无限循环。

> `<link>` 需要文件系统支持。编译器接受 `readFile` 选项（见 pipeline §2.2）；未提供时，`<link>` 被忽略并记 warning（不报 error），这样纯字符串场景仍可用。

> **class 派生变体**：同一个标签带不同 class，在 `<style>` 里就是不同的选择器目标。`<p>` 和 `<p class="quote">` 各选各的，互不干扰；带 class 的盖过不带的（见 §6.4）。这意味着 docml 不必为"引用段落""备注行""关键词"等变种各造一个标签——**基础标签 + class 就能派生出任意变体**，样式全靠 `<style>` 撑。这是 docml 用少量标签覆盖丰富排版的核心机制（详见 §4.4、§4.6）。

#### 选择器范围：style 重现 body 的合法标签

一条核心原则：

> **`<style>` 里能作为选择器的标签 = `<body>` 里能出现的合法标签。**

也就是说，`<style>` 里写的标签选择器，覆盖范围就是 `<body>` 的内容标签——`title`/`center-title`/`h1`~`h4`/`p`/`span` 等。`<meta>`、`<page-layout>` **不在 body 里，不是合法内容标签，因此不能作为 style 选择器**（这就是 page-layout 独立成第四块的原因）。

#### 所有标签都能带 class

为简单起见，**body 里的所有内容标签都能带 class 派生变体**，无一例外。`<title>`、`<h1>`、`<p>`、`<center-title>`、`<span>` 都可以。唯一的例外是 `<g>`（纯结构容器，不带 class，见 §4.5）和 `<remark>`（不渲染，无样式可言）。

> 因此 s2 校验时，对任意 body 内容标签的 `class` 属性都视为合法；唯独 `<g>` 和 `<remark>` 带 class 应报错。

### 6.2 字体 `<font>`

```xml
<font>
  <font-family-zh>宋体</font-family-zh>
  <font-family-en>Times New Roman</font-family-en>
  <font-size>小四</font-size>
  <bold>true</bold>
  <italic>false</italic>
  <underline>false</underline>
  <strike>false</strike>
  <color>#000000</color>
</font>
```

| 属性 | 含义 | 取值 / 单位 | 缺省 |
| :-- | :-- | :-- | :-- |
| `<font-family-zh>` | 东亚文字字体 | 中文字体名 | `宋体` |
| `<font-family-en>` | 西文字体 | 西文字体名（`Times New Roman`/`Arial`…） | `Times New Roman` |
| `<font-size>` | 字号 | 中文字号名（见附录 A）或磅（裸数字） | `小四` |
| `<bold>` | 加粗 | `true`/`false` | `false` |
| `<italic>` | 斜体 | `true`/`false` | `false` |
| `<underline>` | 下划线 | `true`/`false` | `false` |
| `<strike>` | 删除线 | `true`/`false` | `false` |
| `<color>` | 颜色 | `#RRGGBB` 或颜色名 | `#000000` |

**字体族分中西文**：中英混排时，同一段文字里的中文和西文通常要用不同字体（如中文宋体、西文 Times New Roman）。docml 把字体族拆成两个：

```xml
<font>
  <font-family-zh>仿宋</font-family-zh>          <!-- 中文走仿宋 -->
  <font-family-en>Times New Roman</font-family-en> <!-- 西文走 Times -->
</font>
```

> 这对应 Word "字体"对话框里的"东亚文字字体"和"西文字体"两个设置——导出 docx 时一对一映射。每个字符按自身是中文还是西文，套用对应的字体族。

> 字体名直接写：中文（`方正小标宋简体` `宋体` `楷体` `仿宋`）或西文（`Times New Roman` `Arial`）。docml 在导出阶段处理字体回退（目标环境缺字体时的替代）。

### 6.3 段落 `<paragraph>`

段落属性涉及多种长度，docml 统一用以下**单位语法**（全文一致，不限于本节）：

| 写法 | 含义 | 例 |
| :-- | :-- | :-- |
| `Nem` | 字符（N 个字符宽） | `2em` |
| 裸数字 | 磅 | `2` = 2 磅 |
| `NL` | 行 | `0.5L` = 半行 |
| `Ncm` / `Nmm` | 厘米 / 毫米（仅页边距用，见 §7.3） | `2.54cm` / `28mm` |

> `em` 依赖当前字号：三号（16 磅）下 `2em` = 32 磅；小四（12 磅）下 `2em` = 24 磅。docml 按当前生效字号动态计算。

```xml
<paragraph>
  <line-spacing>
    <rule>multiple</rule>
    <value>1.5</value>
  </line-spacing>
  <text-align>justify</text-align>
  <text-indent>2em</text-indent>
  <hanging-indent>1.5em</hanging-indent>
  <margin-top>0L</margin-top>
  <margin-bottom>0L</margin-bottom>
</paragraph>
```

| 属性 | 含义 | 取值 / 单位 | 缺省 |
| :-- | :-- | :-- | :-- |
| `<text-align>` | 对齐 | `left`/`center`/`right`/`justify` | `justify`（正文）/ `center`（标题） |
| `<text-indent>` | 首行缩进 | `Nem` 或磅 | `2em`（正文） |
| `<hanging-indent>` | 悬挂缩进 | `Nem` 或磅 | `0`（不悬挂） |
| `<line-spacing>` | 行距 | 见 §6.3.2 | `1.5`倍 |
| `<margin-top>` | 段前距 | `NL` 或磅 | `0L` |
| `<margin-bottom>` | 段后距 | `NL` 或磅 | `0L` |

#### 6.3.1 首行缩进与悬挂缩进

首行缩进 `<text-indent>` 让段落**第一行**比其余行多缩进；悬挂缩进 `<hanging-indent>` 正相反，让**第一行之外**的行比第一行多缩进（即首行"挂"在左、后续行缩进）。

```xml
<!-- 普通正文：首行缩进 2 字符 -->
<text-indent>2em</text-indent>

<!-- 悬挂缩进：首行顶格，后续行缩进 1.5 字符（常见于列表项、引用条目） -->
<text-indent>0</text-indent>
<hanging-indent>1.5em</hanging-indent>
```

| | 首行缩进 | 悬挂缩进 |
| :-- | :-- | :-- |
| 谁多缩进 | 第一行 | 第一行之外的行 |
| 第一行位置 | 缩进 | 顶格 |
| 后续行位置 | 顶格 | 缩进 |
| 适合 | 正文（首行空两格） | 列表项、编号条目、引用 |

> 两者通常**只用其一**。若同时声明，首行 = 悬挂缩进值 − 首行缩进值（可正可负，对应 Word 的 `firstLineChars` / `hangingChars` 关系）。

#### 6.3.2 行距 `<line-spacing>` 的两种写法

行距在 docml 里有**两种等价写法**，对应 Word 的两种行距规则：

**写法一：展开式（结构化，明确规则）**

```xml
<line-spacing>
  <rule>multiple</rule>      <!-- multiple=多倍行距 / exact=固定值 -->
  <value>1.5</value>
</line-spacing>
```

| `<rule>` | 含义 | `<value>` 单位 |
| :-- | :-- | :-- |
| `multiple` | 多倍行距 | 倍数（`1.5` = 1.5 倍） |
| `exact` | 固定值 | 磅（裸数字，如 `28`） |

> docml 只支持这两种行距——多倍（multiple）和固定（exact），对应 Word 段落对话框里常用的两项。不设"最小值"等其它规则。

**写法二：紧凑式（值自带类型）**

```xml
<line-spacing>1.5L</line-spacing>    <!-- 多倍行距：1.5 倍 -->
<line-spacing>28</line-spacing>      <!-- 固定值：28 磅 -->
```

紧凑式**不带 `<rule>`**，由值的后缀推断类型：

| 写法 | 含义 | 对应 rule |
| :-- | :-- | :-- |
| `1.5L` | 多倍行距（L = 行） | `multiple` |
| `28` | 固定值（磅） | `exact` |

> 紧凑式的后缀语义和全文单位一致：`L` = 行（multiple），裸数字 = 磅（exact）。两种写法等价——`<line-spacing>1.5L</line-spacing>` ≡ `<line-spacing><rule>multiple</rule><value>1.5</value></line-spacing>`。

> **公文的行距约定**：GB/T 9704 规定正文一般"每面 22 行，每行 28 字"，实操中常用**固定值 28 磅** 或 **多倍 1.5**。docml 两种都支持，按需选。

### 6.4 样式优先级

当一个元素同时被多条规则命中时，按以下优先级**从低到高**（后者盖前者）：

1. **全局内置默认**（仿宋_GB2312/三号 等出厂值）
2. **body 标签选择器**（全局正文基线）
3. **标签专属内置默认**（title=方正小标宋/h1=黑体/p=2字符缩进 等每个标签的专属默认）
4. **标签选择器**（`<p>` `<h1>` 等，含 `<link>` 按顺序叠加）
5. **类选择器**（`<p class="quote">`，盖过标签）
6. **行内声明**（元素自身的 `style` 属性，计划中）

> **块级标签平级，不继承父**：title/p/h1 等都是平级标签，各自有专属 builtin，互不继承——`<title>` 不继承 `<body>`，`<h1>` 也不继承 `<p>`。每个块级标签独立走"标签 class → 标签（含专属 builtin）→ body → 全局 builtin"的链。
>
> **内联 span 例外，继承父**：`<span>` 嵌在 `<p>` 内，没自己的"段落"，必须继承所在 `<p>` 的字体。span 的链是：span class → span 标签 → **继承父 p** → body → 全局 builtin。

后者永远覆盖前者。

**继承只对内联 span 生效**：块级标签（title/p/h1）平级，不继承父，各自走"标签 → body → 全局 builtin"。但内联 `<span>` 嵌在 `<p>` 内、没自己的段落，必须**继承**所在 `<p>` 的字体——`<span>` 不声明时长得和它的 `<p>` 一样。

**子级优先于父级**：`<span>` 嵌在 `<p>` 内，是 `<p>` 的子元素。一旦 `<span>`（或它的 class）显式声明了某属性，就以 `<span>` 的为准——**子级盖过父级**。典型例子：`<span class="emphasis">` 既继承所在 `<p>` 的字体，又被 `class="emphasis"` 的设定进一步覆盖加粗/变色。

其中一条**绝对规则**：

> **类选择器永远高于同类元素的标签选择器，与书写顺序无关。**

也就是说，只要一个元素带上了 `class`，那么针对这个 `class` 的设定就**一定盖过**针对它标签的设定——不管 `<style>` 里谁写在前面：

```xml
<style>
  <p class="a">                  <!-- 类选择器 -->
    <font><bold>true</bold></font>
  </p>
  <p>                            <!-- 标签选择器 -->
    <font><bold>false</bold></font>
  </p>
</style>

<p class="a">文本</p>            <!-- 结果：加粗（class="a" 胜出）-->
```

即使把上面的 `<p class="a">` 块和 `<p>` 块调换顺序，结果仍是 `class="a"` 加粗生效——**优先级由选择器类型决定，不由位置决定**。

这样设计的原因：标签选择器描述的是"这一类元素的共同长相"，类选择器描述的是"其中某个变种的特例"。特例理应凌驾于共性之上，且作者不应为了覆盖共性而被迫调整书写顺序——那是脆弱的写法。

> 内置默认同样可以被覆盖：只要在 `<style>` 里针对某标签写了设定，它就盖过 docml 的出厂默认。例如 `<title>` 的出厂默认是宋体小四，若写了 `<title><font><font-family-zh>方正小标宋简体</font-family-zh>...</font></title>`，则以自定义的为准。

#### 6.4.1 级联 fallback：缺了就往上找

合并时，每个属性是**逐项 fallback** 的——某条规则没声明某个属性，就往下一级找，直到找到为止：

```
该元素的 class 选择器（如 <span class="x">）
   └─ 没声明？→ 该元素的标签选择器（如 <span>）
       └─ 没声明？→ 父元素的已合并样式（继承）
           └─ 没声明？→ docml 内置默认
```

以 `<span class="x">` 的字体为例：

| 属性 | class="x" 声明？ | 裸 `<span>` 声明？ | 继承自父 `<p>` | 取值 |
| :-- | :-- | :-- | :-- | :-- |
| bold | ✅ true | — | — | **true**（class 命中） |
| color | ❌ | ❌ | 父段红色 | **红色**（继承父段） |
| font-size | ❌ | ❌ | ❌ | **12 磅**（内置默认） |

> 也就是说，`<span class="x">` 里 `class="x"` 声明了什么就是什么；没声明的属性，先看 style 里有没有针对裸 `<span>` 的定义，再没有就继承所在 `<p>`，再没有就用 docml 系统预设。**逐属性 fallback，不是整体替换。**
>
> `<p>` 同理：`<p class="quote">` 没声明的属性，fallback 到裸 `<p>`，再到内置默认。父子关系（span 在 p 内）就是 fallback 的方向——这就是为什么"子级优先于父级"：子有就用子的，子没有才用父的。

---

## 7. `<page-layout>` 版面详解

`<page-layout>` 管**物理版面**——纸张多大、四周留多少边距、页码怎么排。它和 `<style>` 是不同层面：`<style>` 管"字和行长什么样"（排版层），`<page-layout>` 管"纸和页什么样"（页面层）。

### 7.1 单一版面，不支持分节

docml 一份文档**只有一个版面**：所有页共用同一套纸张、边距、页码设定。

> 这是有意限制。Word 的"多分节"（一篇文章前几页竖排 A4、后几页横排 A3，或中间换边距、换页眉）能应付极其复杂的版式，但也把简单文档的模型复杂化了。docml 面向公文这类**版式统一的纯文字文档**，一个版面足够；需要分节复杂版式时，交给下游的 Word 模板或专业排版工具。如果未来确有需求，再考虑扩展。

### 7.2 能设什么

```xml
<page-layout>
  <size>A4</size>
  <orientation>portrait</orientation>
  <margin>
    <top>2.54cm</top>
    <bottom>2.54cm</bottom>
    <left>3.18cm</left>
    <right>3.18cm</right>
  </margin>
  <page-number>
    <show>true</show>
    <align>center</align>
    <position>bottom</position>
    <start>1</start>
    <font>
      <font-size>小五</font-size>
      <font-family-zh>宋体</font-family-zh>
    </font>
  </page-number>
</page-layout>
```

| 子元素 | 含义 | 取值 / 单位 | 缺省 |
| :-- | :-- | :-- | :-- |
| `<size>` | 纸张尺寸 | `A4`/`A3`/`B5`/`16K`… 或自定义 `宽x高` | `A4` |
| `<orientation>` | 方向 | `portrait`（纵向，默认）/ `landscape`（横向） | `portrait` |
| `<margin>` | 页边距 | 见 §7.3 | Word 标准边距 |
| `<page-number>` | 页码 | 见 §7.4 | 不显示 |

### 7.3 页边距 `<margin>`

四个方向各自声明，用**中文单位**（和 docml 全程一致）：

```xml
<margin>
  <top>2.54cm</top>
  <bottom>2.54cm</bottom>
  <left>3.18cm</left>
  <right>3.18cm</right>
</margin>
```

| 子元素 | 含义 | 缺省（普通 Word） |
| :-- | :-- | :-- |
| `<top>` | 上边距 | `2.54cm` |
| `<bottom>` | 下边距 | `2.54cm` |
| `<left>` | 左边距 | `3.18cm` |
| `<right>` | 右边距 | `3.18cm` |

页边距用物理单位（`cm`/`mm`，见附录 A.1）：

```xml
<top>1cm</top>
<bottom>2.5cm</bottom>
<left>28mm</left>        <!-- 公文订口常用毫米 -->
```

> 这组缺省值就是 Word 中文版"普通"模板的默认页边距。省略整个 `<margin>` 时按这套缺省；省略其中某一项，该项也用对应缺省。

### 7.4 页码 `<page-number>`

```xml
<page-number>
  <show>true</show>
  <align>center</align>
  <position>bottom</position>
  <start>1</start>
  <font>
    <font-size>小五</font-size>
    <font-family-zh>宋体</font-family-zh>
  </font>
</page-number>
```

| 子元素 | 含义 | 取值 | 缺省 |
| :-- | :-- | :-- | :-- |
| `<show>` | 是否显示页码 | `true`/`false` | `false`（不显示） |
| `<align>` | 水平对齐 | `left`/`center`/`right` | `center` |
| `<position>` | 垂直位置 | `top`（页眉）/ `bottom`（页脚） | `bottom` |
| `<start>` | 起始页码 | 整数 | `1` |
| `<font>` | 页码字体/字号 | 见 §6.2 | `Times New Roman` 小五 |

`<font>` 内部的写法和 `<style>` 里完全一致（`<font-size>` `<font-family-zh>` `<font-family-en>` `<bold>` `<color>` 等，见 §6.2），同样接受中文字号名：

```xml
<page-number>
  <show>true</show>
  <font>
    <font-size>小五</font-size>
    <font-family-zh>宋体</font-family-zh>
    <color>#666666</color>
  </font>
</page-number>
```

> 省略整个 `<page-number>` 即**不显示页码**——这是缺省行为，纯文字短文常不需要页码。需要时设 `<show>true</show>` 即可。
>
> 省略 `<font>` 时，页码默认用 **Times New Roman 小五**（页码是阿拉伯数字，用西文字体）；省略 `<font>` 的某一项，该项也用此默认。

### 7.5 整块省略 = 普通 Word 版面

省略整个 `<page-layout>` 时，docml 用一套**普通 Word** 版面：A4 纵向、Word 标准边距、不显示页码。大多数公文、报告、通知直接用这套缺省即可，无需声明。

```xml
<!-- 等价于 -->
<page-layout>
  <size>A4</size>
  <orientation>portrait</orientation>
  <margin>
    <top>2.54cm</top>
    <bottom>2.54cm</bottom>
    <left>3.18cm</left>
    <right>3.18cm</right>
  </margin>
  <page-number><show>false</show></page-number>
</page-layout>
```

---

## 8. 完整示例

一份对齐 GB/T 9704 的红头文件示例：

```xml
<docml>
  <meta>
    <title>关于做好2024年防汛工作的通知</title>
    <author>XX市人民政府办公厅</author>
    <date>2024-06-01</date>
    <id>fxbz-2024-012</id>
    <doc-type>通知</doc-type>
  </meta>

  <body>
    <title>关于做好2024年防汛工作的通知</title>

    <p>各区人民政府，市政府各委、办、局：</p>
    <p>为切实做好2024年防汛工作，保障人民群众生命财产安全，现就有关事项通知如下。</p>

    <h1>一、总体要求</h1>
    <p>坚持人民至上、生命至上，立足防大汛、抗大险，全面落实防汛责任制。</p>

    <h2>（一）明确责任分工。</h2>
    <p>各级政府主要负责人是防汛工作第一责任人。<span class="emphasis">要逐级落实，到岗到人。</span></p>

    <h1>二、重点工作</h1>
    <h2>（一）完善预案体系。</h2>
    <h3>1.修订应急预案。</h3>
    <p>各地要于6月底前完成应急预案修订工作。</p>

    <sign-off>
      <org>XX市人民政府</org>
      <date>2024年6月1日</date>
    </sign-off>
  </body>

  <style>
    <body>
      <font>
        <font-family-zh>仿宋</font-family-zh>
        <font-size>三号</font-size>
      </font>
      <paragraph>
        <line-spacing><rule>multiple</rule><value>1.5</value></line-spacing>
        <text-align>justify</text-align>
        <text-indent>2em</text-indent>
      </paragraph>
    </body>
    <title>
      <font>
        <font-family-zh>方正小标宋简体</font-family-zh>
        <font-size>二号</font-size>
      </font>
    </title>
    <h2>
      <font>
        <font-family-zh>楷体</font-family-zh>
        <font-size>三号</font-size>
        <bold>true</bold>
      </font>
    </h2>
  </style>

  <page-layout>
    <size>A4</size>
    <orientation>portrait</orientation>
    <margin>
      <top>2.54cm</top>
      <bottom>2.54cm</bottom>
      <left>3.18cm</left>
      <right>3.18cm</right>
    </margin>
    <page-number>
      <show>true</show>
      <align>center</align>
      <position>bottom</position>
      <font>
        <font-size>小五</font-size>
        <font-family-zh>宋体</font-family-zh>
      </font>
    </page-number>
  </page-layout>
</docml>
```

---

## 附录 A：单位与字号

docml 的长度统一用以下单位语法（1 磅 = 1/72 英寸，A4 页面高 842 磅）：

### A.1 长度单位

| 写法 | 含义 | 换算 | 用途 |
| :-- | :-- | :-- | :-- |
| 裸数字 | 磅 | 1 磅 = 1/72 英寸 | 段间距、固定行距值、字号磅值（`2` = 2 磅） |
| `Nem` | 字符 | `N × 当前字号` | 缩进、悬挂缩进（`2em`） |
| `NL` | 行 | `N × 单倍行距` | 段间距（`0.5L` = 半行） |
| `Ncm` | 厘米 | 1 厘米 = 28.35 磅 | 页边距（仅 `<page-layout>` 用） |
| `Nmm` | 毫米 | 1 毫米 = 2.835 磅 | 页边距（公文订口 `28mm`） |

> `em` 与 `L` 都依赖当前字号/行距，动态计算：
> - `em`：小四（12 磅）下 `2em` = 24 磅；三号（16 磅）下 `2em` = 32 磅。
> - `L`：`1L` ≈ 当前字号 × 单倍行距倍数。

### A.2 中文字号 → 磅

`<font-size>` 既接受裸数字（磅），也接受中文字号名（公文习惯）：

| 字号名 | 磅 | 用途 |
| :-- | :-- | :-- |
| 初号 | 42 | 大标题 |
| 小初 | 36 | — |
| 一号 | 26 | — |
| 小一 | 24 | — |
| 二号 | 22 | 公文大标题 |
| 小二 | 18 | — |
| 三号 | 16 | 公文正文 / 二级标题 |
| 小三 | 15 | — |
| 四号 | 14 | — |
| 小四 | 12 | 一般正文 |
| 五号 | 10.5 | — |
| 小五 | 9 | — |

> 即 `<font-size>三号</font-size>` 与 `<font-size>16</font-size>` 等价。

### A.3 颜色

| 写法 | 含义 |
| :-- | :-- |
| `#RRGGBB` | 十六进制，如 `#FF0000` 红 |
| 颜色名 | `red`/`black`/`white` 等常用名 |

---

## 附录 B：元素清单速查

### B.1 `<docml>` 四大块

| 块 | 必需 | 作用 |
| :-- | :-- | :-- |
| `<meta>` | 否 | 元信息 |
| `<body>` | 否（建议有） | 文档本体 |
| `<style>` | 否 | 样式 |
| `<page-layout>` | 否 | 物理页面设定（纸张/边距/页码） |

### B.2 `<body>` 内元素

| 元素 | 类别 | 说明 |
| :-- | :-- | :-- |
| `<title>` | 标题 | 文档主标题，默认居中二号 |
| `<subtitle>` | 标题 | 副标题，默认楷体居中，不限次数 |
| `<center-title>` | 标题 | 居中独立标题 |
| `<h1>`~`<h4>` | 标题 | 四级层次标题 |
| `<p>` | 正文 | 段落 |
| `<g>` | 正文 | 纯分组容器（不影响布局、不改变句容） |
| `<span>` | 内联 | 段内局部样式标记（仅限块级元素内嵌套，可裸用） |
| `<br/>` | 内联 | 软换行（段内断行，不分段） |
| `<sign-off>` | 落款 | 落款（含 `<org>` `<date>`） |

---

> **本规范状态**：v0.1，初稿。docml 聚焦纯文字公文排版；强调、下划线等局部样式由 `<span class>` + `<style>` 实现，不单设标签。列表/表格/图片暂不支持，未来版本视需求扩展。解析流水线与 DocIR 数据模型另见 `docml-pipeline.md`（待写）。
