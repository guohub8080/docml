// s2 validate：DocNode 校验（不改结构，只记日志）
// 对应 docml-pipeline.md §3 s2

import type { DocNode } from '../../ir/types'
import type { LogEntry } from '../../utils/types'
import { fail, log, ok, type StageResult } from '../../utils/types'

/** <docml> 的合法直接子块 */
const TOP_LEVEL_BLOCKS = new Set(['meta', 'body', 'style', 'page-layout'])

/** body 内合法的块级内容标签 */
const BODY_BLOCK_TAGS = new Set([
  'title',
  'subtitle',
  'center-title',
  'h1',
  'h2',
  'h3',
  'h4',
  'p',
  'g',
  'span', // span 合法，但只能作子元素（下面校验位置）
  'sign-off',
  'remark',
  'br',
])

/** 内联元素（只能嵌在块级元素内，不能直接出现在 body） */
const INLINE_TAGS = new Set(['span', 'br'])

/** 允许带 class 的标签（g/remark 除外，spec §6.1） */
const NO_CLASS_TAGS = new Set(['g', 'remark'])

/**
 * s2：校验 DocNode 的结构合法性。
 * 不修改树，只产出 error/warning 日志。is_valid 表示是否有 error。
 */
export function s2_validate(prev: StageResult<DocNode>): StageResult<DocNode> {
  const start = Date.now()
  // 上游失败则透传
  if (!prev.is_valid || !prev.result) {
    return { ...prev, duration_ms: Date.now() - start }
  }

  const logs: LogEntry[] = [...prev.log]
  const root = prev.result

  // 顶层块检查
  for (const child of root.children) {
    if (!TOP_LEVEL_BLOCKS.has(child.tag)) {
      logs.push(
        log('error', `<docml> 的直接子元素必须是 meta/body/style/page-layout，发现 <${child.tag}>`, 2, child.tag),
      )
    }
    // g/remark 不能带 class
    if (NO_CLASS_TAGS.has(child.tag) && child.attrs.class !== undefined) {
      logs.push(
        log('error', `<${child.tag}> 不能带 class（仅 remark）`, 2, child.tag),
      )
    }
  }

  // 校验 body
  const body = root.children.find(c => c.tag === 'body')
  if (body) {
    validateBody(body, logs)
  }

  const hasError = logs.some(l => l.level === 'error')
  return hasError ? fail(logs, Date.now() - start) : ok(root, logs, Date.now() - start)
}

/** 校验 body 内容 */
function validateBody(body: DocNode, logs: LogEntry[]): void {
  for (const child of body.children) {
    // 内联元素不能直接出现在 body
    if (INLINE_TAGS.has(child.tag)) {
      logs.push(
        log('error', `<${child.tag}> 不能直接出现在 <body>，必须嵌在块级元素内`, 2, child.tag),
      )
      continue
    }

    // 未知标签
    if (!BODY_BLOCK_TAGS.has(child.tag)) {
      logs.push(log('error', `<body> 内出现未知标签 <${child.tag}>`, 2, child.tag))
      continue
    }

    // g 不允许嵌套
    if (child.tag === 'g') {
      for (const gc of child.children) {
        if (gc.tag === 'g') {
          logs.push(log('error', '<g> 不允许嵌套 <g>', 2, 'g'))
        }
      }
    }

    // g/remark 不能带 class
    if (NO_CLASS_TAGS.has(child.tag) && child.attrs.class !== undefined) {
      logs.push(log('error', `<${child.tag}> 不能带 class`, 2, child.tag))
    }
  }
}
