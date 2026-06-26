// docml 样式合并引擎
// 对应 docml-spec.md §6.4 / §6.4.1（逐属性 fallback）

import type {
  Block,
  InlineRun,
  RawFontDecl,
  RawParagraphDecl,
  ResolvedFont,
  ResolvedParagraph,
  ResolvedStyle,
  StyleRule,
} from '../ir/types'
import { parseBool, parseEmToChars, parseFontSize, parseLength, parseLineSpacing } from './units'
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
  if (decl.lineSpacingValue !== undefined) {
    if (decl.lineSpacingRule !== undefined) {
      // 展开式：显式 rule + value
      out.lineSpacing.rule = decl.lineSpacingRule as 'multiple' | 'exact'
      out.lineSpacing.value = parseFloat(decl.lineSpacingValue)
    } else {
      // 紧凑式：从 value 后缀推断（带 L=行/multiple，裸数字=磅/exact）
      const parsed = parseLineSpacing(decl.lineSpacingValue)
      out.lineSpacing.rule = parsed.rule
      out.lineSpacing.value = parsed.value
    }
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
  // fallback 链（从低到高叠加，后者盖前者）：
  //   全局 builtin → body 标签选择器 → 标签专属 builtin → 标签选择器 → class 选择器
  // （块级标签不继承父；内联 span 的继承在 resolveSpanStyle 单独处理）
  // （builtin 参数 = builtinFor(tag)，含标签专属设定如 h1=黑体）

  // 1. 全局 builtin（最底层：DEFAULT_FONT/PARAGRAPH，不依赖 tag）
  let font: ResolvedFont = { ...DEFAULT_FONT }
  let paragraph: ResolvedParagraph = { ...DEFAULT_PARAGRAPH, lineSpacing: { ...DEFAULT_PARAGRAPH.lineSpacing } }

  // 2. body 标签选择器（全局基线）
  const bodyRule = rules.find(r => r.selector.className === undefined && r.selector.tag === 'body')
  if (bodyRule) {
    font = mergeFont(font, bodyRule.rawFont)
    paragraph = mergeParagraph(paragraph, bodyRule.rawParagraph, {
      currentFontSize: font.fontSize,
      currentLineHeight: singleLineHeight(font.fontSize),
    })
  }

  // 3. 标签专属 builtin（h1=黑体/p=2字符缩进 等），覆盖 body
  font = mergeFont(font, builtinToFontDecl(builtin.font))
  paragraph = mergeParagraph(paragraph, builtinToParaDecl(builtin.paragraph), {
    currentFontSize: font.fontSize,
    currentLineHeight: singleLineHeight(font.fontSize),
  })

  // 换算上下文（按当前字号估）
  let ctx = {
    currentFontSize: font.fontSize,
    currentLineHeight: singleLineHeight(font.fontSize),
  }

  // 4. 不带 class 的标签选择器（按顺序叠加：link 在前、本地在后）
  const tagRules = rules.filter(r => r.selector.className === undefined && r.selector.tag === tag)
  for (const rule of tagRules) {
    font = mergeFont(font, rule.rawFont)
    ctx = { currentFontSize: font.fontSize, currentLineHeight: singleLineHeight(font.fontSize) }
    paragraph = mergeParagraph(paragraph, rule.rawParagraph, ctx)
  }

  // 5. 带 class 的标签选择器（盖过标签，spec §6.4 绝对规则）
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

/** ResolvedFont → 可喂给 mergeFont 的声明（数值转字符串） */
function builtinToFontDecl(f: ResolvedFont): Partial<RawFontDecl> {
  return {
    fontFamilyZh: f.fontFamilyZh,
    fontFamilyEn: f.fontFamilyEn,
    fontSize: String(f.fontSize),
    bold: String(f.bold),
    italic: String(f.italic),
    underline: String(f.underline),
    strike: String(f.strike),
    color: f.color,
  }
}

/** ResolvedParagraph → 可喂给 mergeParagraph 的声明（数值转字符串） */
function builtinToParaDecl(p: ResolvedParagraph): Partial<RawParagraphDecl> {
  return {
    textAlign: p.textAlign,
    textIndent: String(p.textIndent),
    hangingIndent: String(p.hangingIndent),
    lineSpacingRule: p.lineSpacing.rule,
    lineSpacingValue: String(p.lineSpacing.value),
    marginTop: String(p.marginTop),
    marginBottom: String(p.marginBottom),
  }
}

/** 内联 span 的样式解析：fallback 到父段落字体 */
export function resolveSpanStyle(
  className: string | undefined,
  rules: StyleRule[],
  parentFont: ResolvedFont,
): ResolvedFont {
  // fallback 链：builtin → body → 继承父p → 裸span标签 → span class

  // 1. builtin（span 无专属 builtin，用 DEFAULT_FONT）
  let font: ResolvedFont = { ...DEFAULT_FONT }

  // 2. body 标签选择器
  const bodyRule = rules.find(r => r.selector.className === undefined && r.selector.tag === 'body')
  if (bodyRule) font = mergeFont(font, bodyRule.rawFont)

  // 3. 继承父段落字体（覆盖前面的 body/builtin）
  font = { ...font, ...parentFont }

  // 4. 裸 <span> 标签选择器（按顺序叠加）
  const tagRules = rules.filter(r => r.selector.className === undefined && r.selector.tag === 'span')
  for (const rule of tagRules) font = mergeFont(font, rule.rawFont)

  // 5. class 选择器（按顺序叠加）
  if (className) {
    const classRules = rules.filter(
      r => r.selector.className === className && r.selector.tag === 'span',
    )
    for (const rule of classRules) font = mergeFont(font, rule.rawFont)
  }

  return font
}
