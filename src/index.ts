// docml —— 中文公文标记语言
// XML → DocIR → docx/pdf

// 编译入口
export { docmlCompile } from './stages/index'
export type { DocmlCompiler, CompileOptions } from './stages/index'

// IR 类型
export type {
  DocIR,
  Meta,
  PageLayout,
  PageMargin,
  PageNumber,
  Block,
  InlineRun,
  ResolvedStyle,
  ResolvedFont,
  ResolvedParagraph,
  ResolvedLineSpacing,
  DocNode,
  StyleRule,
  Selector,
} from './ir/types'

// 流水线类型
export type { StageResult, LogEntry, LogLevel } from './utils/types'

// 单位换算（供下游工具复用）
export {
  parseFontSize,
  parseLength,
  FONT_SIZE_NAME_TO_PT,
  CM_TO_PT,
  MM_TO_PT,
} from './style/units'
