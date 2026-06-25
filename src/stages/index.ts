// docmlCompile 编排器：串联 s1 → s2 → s3
// 对应 docml-pipeline.md §2.2

import type { DocIR } from '../ir/types'
import type { LogEntry, StageResult } from '../utils/types'
import { errors, warnings } from '../utils/types'
import { s1_parse } from './s1_parse/s1_parse'
import { s2_validate } from './s2_validate/s2_validate'
import { s3_build } from './s3_build/s3_build'

/** 编译器实例 —— 对外暴露查询接口 */
export interface DocmlCompiler {
  /** 终点产物（失败为 null） */
  getResult(): DocIR | null
  /** 第 n 阶段的 StageResult（1/2/3） */
  getStageResult(n: 1 | 2 | 3): StageResult<unknown>
  /** 全流水线累积 error */
  getErrors(): LogEntry[]
  /** 全流水线累积 warning */
  getWarnings(): LogEntry[]
  /** 整条流水线是否成功（无 error） */
  readonly isSuccess: boolean
  /** 各阶段耗时 */
  readonly stageDurations: Record<string, number>
}

/**
 * 编译 docml：XML → DocIR。
 * 串联 s1 parse → s2 validate → s3 build，失败不中断。
 */
export function docmlCompile(xml: string): DocmlCompiler {
  // s1
  const s1 = s1_parse(xml)
  // s2（上游失败则透传）
  const s2 = s2_validate(s1)
  // s3（上游失败仍尽量产出）
  const s3 = s3_build(s2)

  const allLogs: LogEntry[] = s3.log

  return {
    getResult: () => s3.result,
    getStageResult: (n) => [s1, s2, s3][n - 1] as StageResult<unknown>,
    getErrors: () => errors(allLogs),
    getWarnings: () => warnings(allLogs),
    isSuccess: errors(allLogs).length === 0 && s3.result !== null,
    stageDurations: {
      s1_parse: s1.duration_ms,
      s2_validate: s2.duration_ms,
      s3_build: s3.duration_ms,
    },
  }
}
