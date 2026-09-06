/**
 * 行级 Diff（Phase E 冲突对比与 Revision 对比共用）：
 * 经典 LCS 动态规划（内容规模：文章行数 × 文章行数，长文 30k 字≈千行，
 * 1000×1000 整数矩阵可接受；超限走逐行截断保护）。
 */

export interface DiffRow {
  type: 'add' | 'del' | 'ctx'
  fromLine: number
  toLine: number
  text: string
}

const MAX_LINES = 1500

export function diffLines(from: string, to: string, context = 3): DiffRow[] {
  const a = from.split('\n').slice(0, MAX_LINES)
  const b = to.split('\n').slice(0, MAX_LINES)
  const n = a.length
  const m = b.length

  // LCS 长度表（滚动数组求路径需要完整表，直接建表）
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const diag = dp[i + 1]?.[j + 1] ?? 0
      const down = dp[i + 1]?.[j] ?? 0
      const right = dp[i]?.[j + 1] ?? 0
      dp[i]![j] = a[i] === b[j] ? diag + 1 : Math.max(down, right)
    }
  }

  // 回溯得到完整 op 序列
  type Op = { type: 'add' | 'del' | 'ctx'; text: string }
  const ops: Op[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    const lineA = a[i] ?? ''
    const lineB = b[j] ?? ''
    if (lineA === lineB) {
      ops.push({ type: 'ctx', text: lineA })
      i += 1
      j += 1
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      ops.push({ type: 'del', text: lineA })
      i += 1
    } else {
      ops.push({ type: 'add', text: lineB })
      j += 1
    }
  }
  while (i < n) {
    ops.push({ type: 'del', text: a[i] ?? '' })
    i += 1
  }
  while (j < m) {
    ops.push({ type: 'add', text: b[j] ?? '' })
    j += 1
  }

  // 行号标注
  const rows: DiffRow[] = []
  let fromLine = 0
  let toLine = 0
  for (const op of ops) {
    if (op.type === 'ctx') {
      fromLine += 1
      toLine += 1
      rows.push({ type: 'ctx', fromLine, toLine, text: op.text })
    } else if (op.type === 'del') {
      fromLine += 1
      rows.push({ type: 'del', fromLine, toLine, text: op.text })
    } else {
      toLine += 1
      rows.push({ type: 'add', fromLine, toLine, text: op.text })
    }
  }

  return collapseContext(rows, context)
}

/** 压缩连续 ctx 行，仅保留变更处前后 context 行 */
function collapseContext(rows: DiffRow[], context: number): DiffRow[] {
  const keep = new Set<number>()
  rows.forEach((row, index) => {
    if (row.type === 'ctx') return
    for (let k = index - context; k <= index + context; k += 1) {
      if (k >= 0 && k < rows.length) keep.add(k)
    }
  })
  if (keep.size === 0) return rows.slice(0, Math.min(rows.length, context * 2))

  const result: DiffRow[] = []
  let skipping = false
  rows.forEach((row, index) => {
    if (keep.has(index)) {
      result.push(row)
      skipping = false
    } else if (!skipping) {
      result.push({ type: 'ctx', fromLine: -1, toLine: -1, text: '⋯' })
      skipping = true
    }
  })
  return result
}

export function diffStats(rows: DiffRow[]): { added: number; deleted: number } {
  return {
    added: rows.filter((r) => r.type === 'add').length,
    deleted: rows.filter((r) => r.type === 'del').length,
  }
}
