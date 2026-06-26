// docml 单位换算 + 中文字号表
// 对应 docml-spec.md 附录 A

/** 1 厘米 = 28.35 磅 */
export const CM_TO_PT = 28.3464567
/** 1 毫米 = 2.835 磅 */
export const MM_TO_PT = 2.83464567

/** 中文字号名 → 磅（spec 附录 A.2） */
export const FONT_SIZE_NAME_TO_PT: Record<string, number> = {
  '初号': 42,
  '小初': 36,
  '一号': 26,
  '小一': 24,
  '二号': 22,
  '小二': 18,
  '三号': 16,
  '小三': 15,
  '四号': 14,
  '小四': 12,
  '五号': 10.5,
  '小五': 9,
}

/**
 * 解析字号字符串 → 磅。
 * - 中文字号名（小四）→ 查表
 * - 裸数字（12）→ 磅
 */
export function parseFontSize(raw: string): number {
  const named = FONT_SIZE_NAME_TO_PT[raw]
  if (named !== undefined) return named
  const n = parseFloat(raw)
  return Number.isNaN(n) ? 12 : n
}

/**
 * 解析长度字符串 → 磅。
 * - `2em`  → 2 × currentFontSize
 * - `0.5L` → 0.5 × currentLineHeight（单倍行距近似 = 字号 × 1.2）
 * - `2`    → 2 磅（裸数字）
 * - `2.54cm` / `28mm` → 换算
 */
export function parseLength(
  raw: string,
  ctx: { currentFontSize: number; currentLineHeight: number },
): number {
  const s = raw.trim()
  if (s === '') return 0

  // em（字符）
  const em = /^(-?[\d.]+)em$/.exec(s)
  if (em) return parseFloat(em[1]) * ctx.currentFontSize

  // L（行）
  const L = /^(-?[\d.]+)L$/.exec(s)
  if (L) return parseFloat(L[1]) * ctx.currentLineHeight

  // cm
  const cm = /^(-?[\d.]+)cm$/.exec(s)
  if (cm) return parseFloat(cm[1]) * CM_TO_PT

  // mm
  const mm = /^(-?[\d.]+)mm$/.exec(s)
  if (mm) return parseFloat(mm[1]) * MM_TO_PT

  // 裸数字 = 磅
  const n = parseFloat(s)
  return Number.isNaN(n) ? 0 : n
}

/**
 * 若 raw 是 em 单位（如 2em），返回字符数（2）；否则返回 undefined。
 * 用于导出 docx 时区分"按字符缩进"（firstLineChars）与"按绝对值缩进"（firstLine）。
 */
export function parseEmToChars(raw: string): number | undefined {
  const em = /^(-?[\d.]+)em$/.exec(raw.trim())
  return em ? parseFloat(em[1]) : undefined
}

/** 解析布尔字符串 */
export function parseBool(raw: string): boolean {
  return raw.trim() === 'true'
}

/**
 * 解析行距字符串 → { rule, value }。
 * - `1.5L` → multiple（行），value=1.5（倍数）
 * - `28`   → exact（磅），value=28
 * 即：带 L = 行（multiple），裸数字 = 磅（exact）。与全文单位语义一致。
 */
export function parseLineSpacing(
  raw: string,
): { rule: 'multiple' | 'exact'; value: number } {
  const s = raw.trim()
  const lineMatch = /^(-?[\d.]+)L$/.exec(s)
  if (lineMatch) {
    return { rule: 'multiple', value: parseFloat(lineMatch[1]) }
  }
  // 裸数字 = 磅
  return { rule: 'exact', value: parseFloat(s) }
}
