// docml 流水线通用类型

/** 日志级别 */
export type LogLevel = 'error' | 'warning' | 'info'

/** 单条诊断日志 */
export interface LogEntry {
  level: LogLevel
  message: string
  /** 关联的阶段号（1/2/3）；-1 表示跨阶段累积 */
  stage: number
  /** 可选：关联的 XML 元素标签或路径，便于定位 */
  tag?: string
}

/** 每个阶段的统一返回结构（对齐 tonicml） */
export interface StageResult<T> {
  /** 该阶段产物；失败时为 null */
  result: T | null
  /** 累积的诊断日志（含本阶段产生 + 上游透传） */
  log: LogEntry[]
  /** 本阶段是否成功 */
  is_valid: boolean
  /** 本阶段耗时（毫秒） */
  duration_ms: number
}

/** 构造一个成功的 StageResult */
export function ok<T>(result: T, log: LogEntry[] = [], duration_ms = 0): StageResult<T> {
  return { result, log, is_valid: true, duration_ms }
}

/** 构造一个失败的 StageResult（result 为 null） */
export function fail<T>(log: LogEntry[], duration_ms = 0): StageResult<T> {
  return { result: null, log, is_valid: false, duration_ms }
}

/** 便捷构造日志条目 */
export function log(
  level: LogLevel,
  message: string,
  stage: number,
  tag?: string,
): LogEntry {
  return { level, message, stage, tag }
}

/** 过滤出 error 级日志 */
export function errors(log: LogEntry[]): LogEntry[] {
  return log.filter(e => e.level === 'error')
}

/** 过滤出 warning 级日志 */
export function warnings(log: LogEntry[]): LogEntry[] {
  return log.filter(e => e.level === 'warning')
}
