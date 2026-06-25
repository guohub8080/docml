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

/**
 * s3：装配 DocNode → DocIR。
 * 三件事：①内容装配 ②样式解析 ③样式合并（含单位换算）。
 * 上游有 error 时仍尽量产出（is_valid=false），让作者能预览。
 */
export function s3_build(prev: StageResult<DocNode>): StageResult<DocIR> {
  const start = Date.now()
  if (!prev.result) {
    return fail(prev.log, Date.now() - start)
  }

  const logs: LogEntry[] = [...prev.log]
  const root = prev.result

  // 解析 meta
  const metaNode = root.children.find(c => c.tag === 'meta')
  const meta = metaNode ? parseMeta(metaNode) : {}

  // 解析 style → StyleRule[]
  const styleNode = root.children.find(c => c.tag === 'style')
  const styleRules: StyleRule[] = styleNode ? parseStyleRules(styleNode) : []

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

function parseStyleRules(styleNode: DocNode): StyleRule[] {
  const rules: StyleRule[] = []
  for (const block of styleNode.children) {
    // 每个子块就是一个选择器：<p> / <p class="x"> / <span class="y">
    const tag = block.tag
    const className = block.attrs.class
    const fontNode = block.children.find(c => c.tag === 'font')
    const paraNode = block.children.find(c => c.tag === 'paragraph')
    rules.push({
      selector: { tag, className },
      rawFont: fontNode ? parseFontDecl(fontNode) : {},
      rawParagraph: paraNode ? parseParagraphDecl(paraNode) : {},
    })
  }
  return rules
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
    // 展开式：<line-spacing><rule>multiple</rule><value>1.5</value></line-spacing>
    const rule = ls.children.find(c => c.tag === 'rule')?.text
    const value = ls.children.find(c => c.tag === 'value')?.text
    // 紧凑式：<line-spacing>1.5</line-spacing>
    decl.lineSpacingRule = rule ?? 'multiple'
    decl.lineSpacingValue = value ?? ls.text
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
    case 'title':
      return { kind: 'title', text: node.text, remark }

    case 'subtitle':
      return { kind: 'subtitle', text: node.text, remark }

    case 'center-title':
      return { kind: 'center-title', text: node.text, remark }

    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
      return {
        kind: 'heading',
        level: Number(node.tag[1]) as 1 | 2 | 3 | 4,
        text: node.text,
        remark,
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
