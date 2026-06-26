// s3 build：DocNode → DocIR（装配 + 样式合并）
// 对应 docml-pipeline.md §3 s3

import type {
  Block,
  DocIR,
  DocNode,
  InlineRun,
  Meta,
  PageLayout,
  RawFontDecl,
  RawParagraphDecl,
  ResolvedFont,
  ResolvedStyle,
  StyleRule,
} from '../../ir/types'
import { fail, log, ok, type LogEntry, type StageResult } from '../../utils/types'
import { builtinFor } from '../../style/builtin'
import { resolveBlockStyle, resolveSpanStyle } from '../../style/merge'
import { parseBool, parseFontSize, parseLength } from '../../style/units'
import { toDocx } from '../../docx/toDocx'
import { s1_parse } from '../s1_parse/s1_parse'

/**
 * s3：装配 DocNode → DocIR。
 * 三件事：①内容装配 ②样式解析（含 link 外部引用） ③样式合并（含单位换算）。
 * 上游有 error 时仍尽量产出（is_valid=false），让作者能预览。
 *
 * 异步：因 <link> 需读文件。
 */
export async function s3_build(
  prev: StageResult<DocNode>,
  options?: { readFile?: (path: string, baseDir?: string) => Promise<string> | string; baseDir?: string },
): Promise<StageResult<DocIR>> {
  const start = Date.now()
  if (!prev.result) {
    return fail(prev.log, Date.now() - start)
  }

  const logs: LogEntry[] = [...prev.log]
  const root = prev.result

  // 解析 meta
  const metaNode = root.children.find(c => c.tag === 'meta')
  const meta = metaNode ? parseMeta(metaNode) : {}

  // 解析 style → StyleRule[]（含 <link> 外部引用，按文档顺序合并）
  const styleNode = root.children.find(c => c.tag === 'style')
  const styleRules: StyleRule[] = styleNode
    ? await collectStyleRules(styleNode, options, logs)
    : []

  // 解析 page-layout
  const layoutNode = root.children.find(c => c.tag === 'page-layout')
  const pageLayout = layoutNode ? parsePageLayout(layoutNode) : defaultPageLayout()

  // 装配 body
  const bodyNode = root.children.find(c => c.tag === 'body')
  const body: Block[] = bodyNode ? buildBody(bodyNode, styleRules, logs) : []

  const ir: DocIR = {
    meta,
    body,
    pageLayout,
    styleRules,
    log: logs,
    toDocx: () => toDocx(ir),
  }

  return ok(ir, logs, Date.now() - start)
}

/**
 * 收集 style 节点的所有规则：按文档顺序处理 <link> 和本地选择器块。
 * 规则：后者盖前者。link 子元素和选择器子元素一视同仁，按出现顺序叠加。
 *
 * 递归：link 进来的文件，其 <style> 又可能有 <link>，递归解析。
 * 循环检测：维护已访问的绝对路径集合，重复则记 error 不再递归。
 */
async function collectStyleRules(
  styleNode: DocNode,
  options: { readFile?: (path: string, baseDir?: string) => Promise<string> | string; baseDir?: string } | undefined,
  logs: LogEntry[],
  visited: Set<string> = new Set(),
): Promise<StyleRule[]> {
  const rules: StyleRule[] = []

  for (const child of styleNode.children) {
    if (child.tag === 'link') {
      const href = child.attrs.href
      if (!href) {
        logs.push(log('warning', '<link> 缺少 href 属性，已忽略', 3, 'link'))
        continue
      }
      if (!options?.readFile) {
        logs.push(log('warning', `未提供 readFile，<link href="${href}"> 已忽略`, 3, 'link'))
        continue
      }

      // 解析绝对路径用于循环检测
      const absPath = resolvePath(href, options?.baseDir)
      if (visited.has(absPath)) {
        logs.push(log('error', `检测到循环引用：${href}（已访问）`, 3, 'link'))
        continue
      }
      visited.add(absPath)

      // 读文件 → 解析其 style 块 → 递归收集
      try {
        const linkedXml = await options!.readFile(href, options?.baseDir)
        const linkedRules = await parseLinkedStyle(linkedXml, options, absPath, visited, logs)
        rules.push(...linkedRules)
      } catch (e) {
        logs.push(log('error', `读取 <link href="${href}"> 失败：${(e as Error).message}`, 3, 'link'))
      }
    } else if (child.tag === 'font' || child.tag === 'paragraph') {
      // 跳过（这是误放在 style 直接子级的样式声明，非选择器）
    } else {
      // 本地选择器块：<title> <p> <h2> <span class="x"> 等
      const rule = parseStyleBlock(child)
      if (rule) rules.push(rule)
    }
  }

  return rules
}

/** 解析 link 进来的 docml 文件，提取其 <style> 块并递归收集规则 */
async function parseLinkedStyle(
  xml: string,
  options: { readFile?: (path: string, baseDir?: string) => Promise<string> | string; baseDir?: string },
  currentPath: string,
  visited: Set<string>,
  logs: LogEntry[],
): Promise<StyleRule[]> {
  // 复用 s1 解析被引文件
  const parsed = s1_parse(xml)
  if (!parsed.is_valid || !parsed.result) {
    logs.push(...parsed.log)
    return []
  }
  const linkedStyle = parsed.result.children.find(c => c.tag === 'style')
  if (!linkedStyle) return []

  // 被引文件的 baseDir 是它自己的目录（用于解析它的相对 link）
  const linkedBaseDir = dirname(currentPath)
  return collectStyleRules(linkedStyle, { ...options, baseDir: linkedBaseDir }, logs, visited)
}

/** 简化的路径解析（避免引入 path 模块依赖，保持环境无关） */
function resolvePath(href: string, baseDir?: string): string {
  if (!baseDir) return href
  // 简化：baseDir + '/' + href，不去重 ./ 或 ../（够用于循环检测）
  return `${baseDir.replace(/\/$/, '')}/${href}`
}

/** 取目录名（简化版） */
function dirname(p: string): string {
  const idx = p.lastIndexOf('/')
  return idx >= 0 ? p.slice(0, idx) : ''
}

// ---------- meta 解析 ----------

function parseMeta(node: DocNode): Meta {
  const meta: Meta = {}
  const get = (tag: string) => node.children.find(c => c.tag === tag)?.text
  meta.title = get('title') || undefined
  meta.author = get('author') || undefined
  meta.date = get('date') || undefined
  meta.time = get('time') || undefined
  meta.id = get('id') || undefined
  meta.docType = get('doc-type') || undefined
  return meta
}

// ---------- style 解析 ----------

/** 解析单个选择器块（<p>/<title>/<span class="x"> 等） → StyleRule */
function parseStyleBlock(block: DocNode): StyleRule | null {
  const tag = block.tag
  const className = block.attrs.class
  const fontNode = block.children.find(c => c.tag === 'font')
  const paraNode = block.children.find(c => c.tag === 'paragraph')
  return {
    selector: { tag, className },
    rawFont: fontNode ? parseFontDecl(fontNode) : {},
    rawParagraph: paraNode ? parseParagraphDecl(paraNode) : {},
  }
}

function parseFontDecl(node: DocNode): Partial<RawFontDecl> {
  const get = (tag: string) => node.children.find(c => c.tag === tag)?.text
  const decl: Partial<RawFontDecl> = {}
  const fzh = get('font-family-zh')
  const fen = get('font-family-en')
  const fs = get('font-size')
  const b = get('bold')
  const it = get('italic')
  const u = get('underline')
  const st = get('strike')
  const co = get('color')
  if (fzh) decl.fontFamilyZh = fzh
  if (fen) decl.fontFamilyEn = fen
  if (fs) decl.fontSize = fs
  if (b) decl.bold = b
  if (it) decl.italic = it
  if (u) decl.underline = u
  if (st) decl.strike = st
  if (co) decl.color = co
  return decl
}

function parseParagraphDecl(node: DocNode): Partial<RawParagraphDecl> {
  const get = (tag: string) => node.children.find(c => c.tag === tag)?.text
  const decl: Partial<RawParagraphDecl> = {}
  const ta = get('text-align')
  const ti = get('text-indent')
  const hi = get('hanging-indent')
  const ls = node.children.find(c => c.tag === 'line-spacing')
  const mt = get('margin-top')
  const mb = get('margin-bottom')
  if (ta) decl.textAlign = ta
  if (ti) decl.textIndent = ti
  if (hi) decl.hangingIndent = hi
  if (mt) decl.marginTop = mt
  if (mb) decl.marginBottom = mb
  if (ls) {
    const rule = ls.children.find(c => c.tag === 'rule')?.text
    const value = ls.children.find(c => c.tag === 'value')?.text
    if (rule && value) {
      // 展开式：<line-spacing><rule>multiple</rule><value>1.5</value></line-spacing>
      decl.lineSpacingRule = rule
      decl.lineSpacingValue = value
    } else if (ls.text) {
      // 紧凑式：<line-spacing>1.5L</line-spacing>（带 L=行/multiple）或 <line-spacing>28</line-spacing>（裸数字=磅/exact）
      // rule 留空，由 merge 时 parseLineSpacing 从 value 后缀推断
      decl.lineSpacingValue = ls.text
    }
  }
  return decl
}

// ---------- page-layout 解析 ----------

function defaultPageLayout(): PageLayout {
  return {
    size: 'A4',
    orientation: 'portrait',
    margin: { top: 2.54 * 28.35, bottom: 2.54 * 28.35, left: 3.18 * 28.35, right: 3.18 * 28.35 },
    pageNumber: null,
  }
}

function parsePageLayout(node: DocNode): PageLayout {
  const layout = defaultPageLayout()
  const get = (tag: string) => node.children.find(c => c.tag === tag)?.text

  const size = get('size')
  if (size) layout.size = size

  const orient = get('orientation')
  if (orient === 'landscape' || orient === 'portrait') layout.orientation = orient

  const marginNode = node.children.find(c => c.tag === 'margin')
  if (marginNode) {
    const m = (tag: string) => marginNode!.children.find(c => c.tag === tag)?.text
    const ctx = { currentFontSize: 12, currentLineHeight: 12 * 1.2 }
    const t = m('top')
    const b = m('bottom')
    const l = m('left')
    const r = m('right')
    if (t) layout.margin.top = parseLength(t, ctx)
    if (b) layout.margin.bottom = parseLength(b, ctx)
    if (l) layout.margin.left = parseLength(l, ctx)
    if (r) layout.margin.right = parseLength(r, ctx)
  }

  const pnNode = node.children.find(c => c.tag === 'page-number')
  if (pnNode) {
    const p = (tag: string) => pnNode!.children.find(c => c.tag === tag)?.text
    const show = p('show')
    if (show !== 'true') {
      layout.pageNumber = null
    } else {
      // 页码字体：用户指定则解析，否则默认 Times New Roman（页码是阿拉伯数字，用西文字体）
      const fontNode = pnNode!.children.find(c => c.tag === 'font')
      const font = fontNode ? resolveFontFromDecl(parseFontDecl(fontNode), DEFAULT_PAGE_NUMBER_FONT) : { ...DEFAULT_PAGE_NUMBER_FONT }
      layout.pageNumber = {
        show: true,
        align: (p('align') as 'left' | 'center' | 'right') ?? 'center',
        position: (p('position') as 'top' | 'bottom') ?? 'bottom',
        start: parseInt(p('start') ?? '1', 10),
        font,
      }
    }
  }

  return layout
}

/** 页码默认字体：Times New Roman（西文字体，适配阿拉伯数字页码） */
const DEFAULT_PAGE_NUMBER_FONT: ResolvedFont = {
  fontFamilyZh: 'Times New Roman',
  fontFamilyEn: 'Times New Roman',
  fontSize: 9, // 小五
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: '#000000',
}

/** 从 raw 字体声明合并出 ResolvedFont（页码用，缺省取默认） */
function resolveFontFromDecl(decl: Partial<RawFontDecl>, base: ResolvedFont): ResolvedFont {
  const out = { ...base }
  if (decl.fontFamilyZh) out.fontFamilyZh = decl.fontFamilyZh
  if (decl.fontFamilyEn) out.fontFamilyEn = decl.fontFamilyEn
  if (decl.fontSize) out.fontSize = parseFontSize(decl.fontSize)
  if (decl.bold) out.bold = parseBool(decl.bold)
  if (decl.italic) out.italic = parseBool(decl.italic)
  if (decl.underline) out.underline = parseBool(decl.underline)
  if (decl.strike) out.strike = parseBool(decl.strike)
  if (decl.color) out.color = decl.color
  return out
}

// ---------- body 装配 ----------

function buildBody(bodyNode: DocNode, rules: StyleRule[], logs: LogEntry[]): Block[] {
  const blocks: Block[] = []
  for (const node of bodyNode.children) {
    const block = buildBlock(node, rules, builtinFor('body'), logs)
    if (block) blocks.push(block)
  }
  return blocks
}

/** 父样式默认（body 层：用 body 的内置默认作为继承起点） */
function buildBlock(
  node: DocNode,
  rules: StyleRule[],
  parentStyle: ResolvedStyle,
  logs: LogEntry[],
): Block | null {
  const remark = node.attrs.remark

  switch (node.tag) {
    case 'title': {
      const resolvedStyle = resolveBlockStyle('title', node.attrs.class, rules, parentStyle, builtinFor('title'))
      return { kind: 'title', text: node.text, remark, resolvedStyle }
    }

    case 'subtitle': {
      const resolvedStyle = resolveBlockStyle('subtitle', node.attrs.class, rules, parentStyle, builtinFor('subtitle'))
      return { kind: 'subtitle', text: node.text, remark, resolvedStyle }
    }

    case 'center-title': {
      const resolvedStyle = resolveBlockStyle('center-title', node.attrs.class, rules, parentStyle, builtinFor('center-title'))
      return { kind: 'center-title', text: node.text, remark, resolvedStyle }
    }

    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4': {
      const resolvedStyle = resolveBlockStyle(node.tag, node.attrs.class, rules, parentStyle, builtinFor(node.tag))
      return {
        kind: 'heading',
        level: Number(node.tag[1]) as 1 | 2 | 3 | 4,
        text: node.text,
        remark,
        resolvedStyle,
      }
    }

    case 'p': {
      const resolvedStyle = resolveBlockStyle('p', node.attrs.class, rules, parentStyle, builtinFor('p'))
      const runs = buildRuns(node, rules, resolvedStyle, logs)
      return {
        kind: 'paragraph',
        runs,
        className: node.attrs.class,
        remark,
        resolvedStyle,
      }
    }

    case 'g': {
      const children: Block[] = []
      for (const child of node.children) {
        // g 不参与样式，子元素用 body 父样式
        const block = buildBlock(child, rules, parentStyle, logs)
        if (block) children.push(block)
      }
      return { kind: 'group', children, remark }
    }

    case 'sign-off': {
      const org = node.children.find(c => c.tag === 'org')?.text
      const date = node.children.find(c => c.tag === 'date')?.text
      return { kind: 'sign-off', org, date, remark }
    }

    case 'remark':
      return { kind: 'remark', text: node.text }

    default:
      logs.push(log('warning', `装配时跳过未知/内联标签 <${node.tag}>`, 3, node.tag))
      return null
  }
}

/** 装配段落内的内联片段 */
function buildRuns(
  pNode: DocNode,
  rules: StyleRule[],
  parentStyle: ResolvedStyle,
  _logs: LogEntry[],
): InlineRun[] {
  const runs: InlineRun[] = []
  // p 的文本与子元素混排：先收集 #text 片段
  // DocNode 已把纯文本放进 .text，子元素在 .children
  // 这里简化：若 p 有 text，先放一个 text run；再遍历子元素
  if (pNode.text) {
    runs.push({ kind: 'text', text: pNode.text })
  }
  for (const child of pNode.children) {
    if (child.tag === 'span') {
      const font = resolveSpanStyle(child.attrs.class, rules, parentStyle.font)
      runs.push({
        kind: 'span',
        text: child.text,
        className: child.attrs.class,
        remark: child.attrs.remark,
        resolvedStyle: { font, paragraph: parentStyle.paragraph },
      })
    } else if (child.tag === 'br') {
      runs.push({ kind: 'br' })
    } else if (child.tag === 'remark') {
      // 段内 remark 跳过（不渲染）
    } else {
      // 未知内联：当纯文本兜底
      if (child.text) runs.push({ kind: 'text', text: child.text })
    }
  }
  return runs
}
