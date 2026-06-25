// s1 parse：XML 字符串 → DocNode 树
// 对应 docml-pipeline.md §3 s1

import { XMLParser, XMLValidator } from 'fast-xml-parser'
import type { DocNode } from '../../ir/types'
import type { LogEntry } from '../../utils/types'
import { fail, log, ok, type StageResult } from '../../utils/types'

// fast-xml-parser preserveOrder 输出的原始节点
type RawNode = Record<string, unknown>

/**
 * s1：把 XML 解析成 DocNode 树。
 * 不做任何语义判断（那是 s2 的事）。XML 非法时报 error。
 */
export function s1_parse(xml: string): StageResult<DocNode> {
  const start = Date.now()
  const logs: LogEntry[] = []

  // XML 合法性校验
  const validation = XMLValidator.validate(xml)
  if (validation !== true) {
    const err = (validation as { err?: { msg?: string; line?: number; col?: number } }).err
    logs.push(
      log('error', `XML 解析失败：${err?.msg ?? ''}（行 ${err?.line ?? '?'}, 列 ${err?.col ?? '?'}）`, 1),
    )
    return fail(logs, Date.now() - start)
  }

  const parser = new XMLParser({
    ignoreAttributes: false,
    preserveOrder: true,
    trimValues: true,
    parseTagValue: false,
    commentPropName: '__comment__', // 捕获 <!-- -->，稍后丢弃
  })
  const ordered = parser.parse(xml) as unknown as RawNode[]

  const nodes = normalize(ordered)
  const root = nodes.find(n => n.tag === 'docml')
  if (!root) {
    logs.push(log('error', '缺少 <docml> 根元素', 1))
    return fail(logs, Date.now() - start)
  }

  return ok(root, logs, Date.now() - start)
}

/** fast-xml-parser 的 preserveOrder 输出 → DocNode 树 */
function normalize(ordered: RawNode[]): DocNode[] {
  return ordered.flatMap(node => toDocNodes(node))
}

function toDocNodes(node: RawNode): DocNode[] {
  const out: DocNode[] = []
  for (const [tag, value] of Object.entries(node)) {
    // 跳过注释节点
    if (tag === '__comment__' || tag === '#text') continue

    const children = Array.isArray(value) ? (value as RawNode[]) : []

    // 提取文本与子元素
    let text = ''
    const elementChildren: DocNode[] = []
    for (const child of children) {
      if ('#text' in child) {
        text += String(child['#text'])
      } else {
        elementChildren.push(...toDocNodes(child))
      }
    }

    // 提取属性（fast-xml-parser 把属性放在 ':@' 键里）
    const attrs: Record<string, string> = {}
    const firstChild = children[0]
    if (firstChild && ':@' in firstChild) {
      const attrObj = (firstChild as { ':@': Record<string, unknown> })[':@']
      for (const [k, v] of Object.entries(attrObj)) {
        attrs[k] = String(v)
      }
    }

    out.push({ tag, attrs, children: elementChildren, text: text.trim() })
  }
  return out
}
