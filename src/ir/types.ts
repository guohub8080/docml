// docml DocIR 数据模型 —— 流水线终点
// 对应 docml-pipeline.md §5

import type { LogEntry } from '../utils/types'

// ---------- DocNode：s1 产出的中立 XML 树 ----------

/** 对 XML 节点的中立表示（s1 产出，s2/s3 消费） */
export interface DocNode {
  tag: string
  attrs: Record<string, string>
  /** 元素子节点（不含游离文本） */
  children: DocNode[]
  /** 叶子节点的文本内容；非叶子时为 '' */
  text: string
}

// ---------- 元信息 ----------

/** <meta> 解析产物 */
export interface Meta {
  title?: string
  author?: string
  date?: string
  time?: string
  id?: string
  /** <doc-type> 公文种类 */
  docType?: string
}

// ---------- 物理版面 ----------

/** 行距规则（对应 Word 两种行距：固定 / 多倍） */
export type LineSpacingRule = 'multiple' | 'exact'

/** 已合并的行距（value 已按 rule 换算：multiple=倍数，exact=磅） */
export interface ResolvedLineSpacing {
  rule: LineSpacingRule
  value: number
}

/** 已合并的字体（所有单位已换算为磅；字号名已查表） */
export interface ResolvedFont {
  fontFamilyZh: string
  fontFamilyEn: string
  /** 磅 */
  fontSize: number
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  /** #RRGGBB */
  color: string
}

/** 已合并的段落属性（em/L 已按当前字号/行距换算为磅） */
export interface ResolvedParagraph {
  textAlign: 'left' | 'center' | 'right' | 'justify'
  /** 磅（首行缩进，正=缩进，负=凸出）。缩进用 em 写时此值是 fallback。 */
  textIndent: number
  /** 首行缩进的字符数（仅当用 em 写时有效，否则 undefined）。导出 docx 用 firstLineChars。 */
  textIndentChars?: number
  /** 磅（悬挂缩进）。 */
  hangingIndent: number
  /** 悬挂缩进的字符数（仅当用 em 写时有效）。 */
  hangingIndentChars?: number
  lineSpacing: ResolvedLineSpacing
  /** 磅（段前距） */
  marginTop: number
  /** 磅（段后距） */
  marginBottom: number
}

/** 元素最终生效的样式（字体继承自父，段落实即本元素自带） */
export interface ResolvedStyle {
  font: ResolvedFont
  paragraph: ResolvedParagraph
}

// ---------- 页面布局 ----------

export interface PageMargin {
  top: number
  bottom: number
  left: number
  right: number
}

export interface PageNumber {
  show: boolean
  align: 'left' | 'center' | 'right'
  position: 'top' | 'bottom'
  start: number
  font?: ResolvedFont
}

/** <page-layout> 解析产物（边距已换算为磅） */
export interface PageLayout {
  size: string
  orientation: 'portrait' | 'landscape'
  margin: PageMargin
  /** null 表示不显示页码 */
  pageNumber: PageNumber | null
}

// ---------- 样式规则（合并前） ----------

/** 选择器：标签名 + 可选 class */
export interface Selector {
  tag: string
  /** undefined = 标签选择器；有值 = 类选择器 */
  className: string | undefined
}

/** 一条已解析的样式规则（<style> 内的一个选择器块） */
export interface StyleRule {
  selector: Selector
  /** 原始声明（单位未换算，字符串值） */
  rawFont: Partial<RawFontDecl>
  rawParagraph: Partial<RawParagraphDecl>
}

/** <font> 的原始声明（字符串值，单位未换算） */
export interface RawFontDecl {
  fontFamilyZh: string
  fontFamilyEn: string
  fontSize: string
  bold: string
  italic: string
  underline: string
  strike: string
  color: string
}

/** <paragraph> 的原始声明（字符串值，em/L 未换算） */
export interface RawParagraphDecl {
  textAlign: string
  textIndent: string
  hangingIndent: string
  lineSpacingRule: string
  lineSpacingValue: string
  marginTop: string
  marginBottom: string
}

// ---------- 主体内容：Block / InlineRun ----------

/** 块级元素 —— body 流的每一项 */
export type Block =
  | { kind: 'title'; text: string; remark?: string; resolvedStyle: ResolvedStyle }
  | { kind: 'subtitle'; text: string; remark?: string; resolvedStyle: ResolvedStyle }
  | { kind: 'center-title'; text: string; remark?: string; resolvedStyle: ResolvedStyle }
  | {
      kind: 'heading'
      level: 1 | 2 | 3 | 4
      text: string
      remark?: string
      resolvedStyle: ResolvedStyle
    }
  | {
      kind: 'paragraph'
      runs: InlineRun[]
      className?: string
      remark?: string
      resolvedStyle: ResolvedStyle
    }
  | { kind: 'group'; children: Block[]; remark?: string }
  | { kind: 'sign-off'; org?: string; date?: string; remark?: string }
  | { kind: 'remark'; text: string }

/** 内联片段 —— paragraph.runs 的每一项 */
export type InlineRun =
  | { kind: 'text'; text: string }
  | {
      kind: 'span'
      text: string
      className?: string
      remark?: string
      resolvedStyle: ResolvedStyle
    }
  | { kind: 'br' }

// ---------- 终点：DocIR ----------

/** 文档中间表示 —— 流水线终点 */
export interface DocIR {
  meta: Meta
  body: Block[]
  pageLayout: PageLayout
  /** 已解析的样式规则（合并前，供调试） */
  styleRules: StyleRule[]
  /** 全流水线累积日志 */
  log: LogEntry[]
  /** 导出为 docx（用 docx 库，dolanmiu/docx） */
  toDocx(): Promise<Uint8Array>
}

