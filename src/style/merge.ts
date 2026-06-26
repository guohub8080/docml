// docml 样式合并引擎
// 对应 docml-spec.md §6.4 / §6.4.1（逐属性 fallback）

import type {
  Block,
  InlineRun,
  ResolvedFont,
  ResolvedParagraph,
  ResolvedStyle,
  StyleRule,
} from '../ir/types'
import { parseBool, parseEmToChars, parseFontSize, parseLength } from './units'
import { DEFAULT_FONT, DEFAULT_PARAGRAPH } from './builtin'

/** 浅合并字体：后者的已声明属性覆盖前者 */
function mergeFont(base: ResolvedFont, decl: Partial<{
  fontFamilyZh: string
  fontFamilyEn: string
  fontSize: string
  bold: string
  italic: string
  underline: string
  strike: string
  color: string
}>): ResolvedFont {
  const out = { ...base }
  if (decl.fontFamilyZh !== undefined) out.fontFamilyZh = decl.fontFamilyZh
  if (decl.fontFamilyEn !== undefined) out.fontFamilyEn = decl.fontFamilyEn
  if (decl.fontSize !== undefined) out.fontSize = parseFontSize(decl.fontSize)
  if (decl.bold !== undefined) out.bold = parseBool(decl.bold)
  if (decl.italic !== undefined) out.italic = parseBool(decl.italic)
  if (decl.underline !== undefined) out.underline = parseBool(decl.underline)
  if (decl.strike !== undefined) out.strike = parseBool(decl.strike)
  if (decl.color !== undefined) out.color = decl.color
  return out
}

/** 浅合并段落：em/L 按当前字号换算 */
function mergeParagraph(
  base: ResolvedParagraph,
  decl: Partial<{
    textAlign: string
    textIndent: string
    hangingIndent: string
    lineSpacingRule: string
    lineSpacingValue: string
    marginTop: string
    marginBottom: string
  }>,
  ctx: { currentFontSize: number; currentLineHeight: number },
): ResolvedParagraph {
  const out = { ...base, lineSpacing: { ...base.lineSpacing } }
  if (decl.textAlign !== undefined) {
    out.textAlign = decl.textAlign as ResolvedParagraph['textAlign']
  }
  if (decl.textIndent !== undefined) {
    out.textIndent = parseLength(decl.textIndent, ctx)
    const chars = parseEmToChars(decl.textIndent)
    if (chars !== undefined) out.textIndentChars = chars
    else delete out.textIndentChars
  }
  if (decl.hangingIndent !== undefined) {
    out.hangingIndent = parseLength(decl.hangingIndent, ctx)
    const chars = parseEmToChars(decl.hangingIndent)
    if (chars !== undefined) out.hangingIndentChars = chars
    else delete out.hangingIndentChars
  }
  if (decl.lineSpacingRule !== undefined) {
    out.lineSpacing.rule = decl.lineSpacingRule as 'multiple' | 'exact'
  }
  if (decl.lineSpacingValue !== undefined) {
    out.lineSpacing.value = parseFloat(decl.lineSpacingValue)
  }
  if (decl.marginTop !== undefined) {
    out.marginTop = parseLength(decl.marginTop, ctx)
  }
  if (decl.marginBottom !== undefined) {
    out.marginBottom = parseLength(decl.marginBottom, ctx)
  }
  return out
}

/** 单倍行距近似值（磅），用于 L 单位换算 */
function singleLineHeight(fontSize: number): number {
  return fontSize * 1.2
}

/**
 * 为一个块级元素解析最终样式。
 *
 * fallback 链（spec §6.4.1）：逐属性 fallback
 *   class 选择器 → 标签选择器 → 继承父 → 内置默认
 */
export function resolveBlockStyle(
  tag: string,
  className: string | undefined,
  rules: StyleRule[],
  parentStyle: ResolvedStyle,
  builtin: ResolvedStyle,
): ResolvedStyle {
  // 1. 最底层基线：继承父字体（段落属性不继承，spec §4.3）
  let font: ResolvedFont = { ...parentStyle.font }
  let paragraph: ResolvedParagraph = { ...builtin.paragraph, lineSpacing: { ...builtin.paragraph.lineSpacing } }

  // 2. 内置默认（标签专属，如 p=仿宋/h1=黑体），覆盖继承的基线
  font = { ...font, ...builtin.font }

  // 换算上下文（先按当前已知字号估）
  let ctx = {
    currentFontSize: font.fontSize,
    currentLineHeight: singleLineHeight(font.fontSize),
  }

  // 3. 标签选择器（按顺序叠加：link 在前、本地在后，后者盖前者）
  const tagRules = rules.filter(r => r.selector.className === undefined && r.selector.tag === tag)
  for (const rule of tagRules) {
    font = mergeFont(font, rule.rawFont)
    ctx = { currentFontSize: font.fontSize, currentLineHeight: singleLineHeight(font.fontSize) }
    paragraph = mergeParagraph(paragraph, rule.rawParagraph, ctx)
  }

  // 4. 类选择器（盖过标签，spec §6.4 绝对规则；同样按顺序叠加）
  if (className) {
    const classRules = rules.filter(
      r => r.selector.className === className && r.selector.tag === tag,
    )
    for (const rule of classRules) {
      font = mergeFont(font, rule.rawFont)
      ctx = { currentFontSize: font.fontSize, currentLineHeight: singleLineHeight(font.fontSize) }
      paragraph = mergeParagraph(paragraph, rule.rawParagraph, ctx)
    }
  }

  return { font, paragraph }
}

/** 内联 span 的样式解析：fallback 到父段落字体 */
export function resolveSpanStyle(
  className: string | undefined,
  rules: StyleRule[],
  parentFont: ResolvedFont,
): ResolvedFont {
  // 起点：继承父字体
  let font: ResolvedFont = { ...parentFont }

  // 裸 <span> 标签选择器（按顺序叠加）
  const tagRules = rules.filter(r => r.selector.className === undefined && r.selector.tag === 'span')
  for (const rule of tagRules) font = mergeFont(font, rule.rawFont)

  // class 选择器（按顺序叠加）
  if (className) {
    const classRules = rules.filter(
      r => r.selector.className === className && r.selector.tag === 'span',
    )
    for (const rule of classRules) font = mergeFont(font, rule.rawFont)
  }

  return font
}

/** 从父字体提取可继承属性（字体全继承） */
function inheritFont(parent: ResolvedFont): Partial<ResolvedFont> {
  return { ...parent }
}

/** 缺省样式常量（导出供 stages 使用） */
export { DEFAULT_FONT, DEFAULT_PARAGRAPH }
