/**
 * 大纲解析（Authoring v1 Phase C）：从 Markdown 源文实时解析 H1-H4 树 + 结构警告。
 * 纯函数无依赖；围栏代码块内的 # 不算标题。
 */

export interface OutlineNode {
  level: 1 | 2 | 3 | 4
  text: string
  /** 0-based 行号（编辑器跳转用） */
  line: number
}

export interface OutlineWarning {
  kind: 'multiple-h1' | 'skipped-level'
  detail: string
}

export interface Outline {
  nodes: OutlineNode[]
  warnings: OutlineWarning[]
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/
const FENCE_RE = /^\s*(```|~~~)/

/** 解析 H1-H4 树（H5/H6 过深的层级不进大纲）并给出结构警告 */
export function parseOutline(markdown: string): Outline {
  const nodes: OutlineNode[] = []
  const warnings: OutlineWarning[] = []
  const lines = markdown.split(/\r?\n/)

  let inFence = false
  let previousLevel: number | null = null

  lines.forEach((line, index) => {
    if (FENCE_RE.test(line)) {
      inFence = !inFence
      return
    }
    if (inFence) return

    const match = line.match(HEADING_RE)
    if (match === null) return

    const level = (match[1] ?? '').length
    const text = (match[2] ?? '').trim()
    if (level < 1 || level > 4 || text.length === 0) return

    nodes.push({ level: level as OutlineNode['level'], text, line: index })

    if (level === 1 && nodes.filter((node) => node.level === 1).length > 1) {
      if (!warnings.some((warning) => warning.kind === 'multiple-h1')) {
        warnings.push({ kind: 'multiple-h1', detail: '全文出现多个 H1，建议仅保留一个一级标题' })
      }
    }
    if (previousLevel !== null && level > previousLevel + 1) {
      warnings.push({
        kind: 'skipped-level',
        detail: `「${text}」从 H${previousLevel} 直接跳到 H${level}，标题层级出现跳跃`,
      })
    }
    previousLevel = level
  })

  return { nodes, warnings }
}

/** 大纲扁平展示用缩进（level → 左侧留白 px，4px 栅格） */
export function outlineIndent(level: OutlineNode['level']): number {
  return (level - 1) * 12
}
