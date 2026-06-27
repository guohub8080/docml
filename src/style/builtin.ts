// docml 内置默认样式
// 对应 docml-spec.md §6.4 "内置默认" 层

import type { ResolvedFont, ResolvedParagraph, ResolvedStyle } from '../ir/types'

/** 默认字体（body 的内置默认 = 正文默认：仿宋_GB2312 / Times New Roman / 三号） */
export const DEFAULT_FONT: ResolvedFont = {
  fontFamilyZh: '仿宋_GB2312',
  fontFamilyEn: 'Times New Roman',
  fontSize: 16, // 三号
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  color: '#000000',
}

/** 默认段落（正文，spec §6.3 缺省列） */
export const DEFAULT_PARAGRAPH: ResolvedParagraph = {
  textAlign: 'justify',
  textIndent: 0, // 实际默认 2em，需按字号换算，见 builtinFor()
  hangingIndent: 0,
  lineSpacing: { rule: 'multiple', value: 1.3 },
  marginTop: 0,
  marginBottom: 0,
}

/** 默认完整样式 */
export const DEFAULT_STYLE: ResolvedStyle = {
  font: { ...DEFAULT_FONT },
  paragraph: { ...DEFAULT_PARAGRAPH },
}

/**
 * 按标签返回内置默认样式。
 * 正文 <p> 的默认首行缩进是 2em，需按默认字号换算。
 * 标题类默认居中。
 */
export function builtinFor(tag: string): ResolvedStyle {
  const style: ResolvedStyle = {
    font: { ...DEFAULT_FONT },
    paragraph: { ...DEFAULT_PARAGRAPH },
  }

  if (tag === 'title') {
    // 主标题：方正小标宋简体、二号、居中
    style.font.fontFamilyZh = '方正小标宋简体'
    style.font.fontSize = 22
    style.paragraph.textAlign = 'center'
    style.paragraph.textIndent = 0
  } else if (tag === 'center-title' || tag === 'subtitle') {
    // 居中标题/副标题：楷体、居中（字号继承三号）
    style.font.fontFamilyZh = '楷体'
    style.paragraph.textAlign = 'center'
    style.paragraph.textIndent = 0
  } else if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
    // 层级标题：三号、顶格（无首行缩进），按 level 区分字体
    // h1 黑体、h2 楷体加粗、h3 仿宋_GB2312 加粗、h4 仿宋_GB2312
    const fontMap: Record<string, { zh: string; bold: boolean }> = {
      h1: { zh: '黑体', bold: false },
      h2: { zh: '楷体', bold: true },
      h3: { zh: '仿宋_GB2312', bold: true },
      h4: { zh: '仿宋_GB2312', bold: false },
    }
    const f = fontMap[tag]
    style.font.fontFamilyZh = f.zh
    style.font.bold = f.bold
    // 两端对齐（justify 继承自默认）+ 首行缩进 2 字符
    style.paragraph.textAlign = 'justify'
    style.paragraph.textIndentChars = 2
    style.paragraph.textIndent = 2 * style.font.fontSize // fallback 绝对值
  } else if (tag === 'p') {
    // 正文：字体继承 body 默认（仿宋_GB2312/三号），首行缩进 2 字符
    style.paragraph.textIndentChars = 2
    style.paragraph.textIndent = 2 * style.font.fontSize // fallback 绝对值
  }

  return style
}
