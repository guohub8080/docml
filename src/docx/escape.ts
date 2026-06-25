// OOXML 文本转义工具
// 对应 docml-pipeline.md §6.1 转义注意事项

/**
 * 转义 XML 文本节点中的特殊字符。
 * 公文全角字符（＜＞＆）不受影响。
 */
export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
