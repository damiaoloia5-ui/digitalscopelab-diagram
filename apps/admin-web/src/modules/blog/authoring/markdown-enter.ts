/**
 * Markdown 智能续行（Authoring v1.1 / Audit #6）：
 * 纯函数产出 Enter 键的「补丁描述」，由 MarkdownEditor 组件转换为
 * CodeMirror 6 dispatch（changes + selection），保持撤销栈正常。
 *
 * 行为约定：
 * - 代码围栏：```lang 行末回车 → 自动闭合 ``` 并把光标置于中间空行（Audit P2）；
 * - 列表/引用续行：当前行匹配 ^(\s*)(任务列表|无序列表|有序列表|引用) →
 *   新行自动带相同前缀（有序列表序号 +1；任务列表恒为 [ ]）；
 * - 退出续行：前缀后为空的列表/引用行回车 → 删除前缀（不插入新前缀）；
 * - 其余（普通行/选区非空/光标在前缀内/闭合围栏行）→ 返回 null 走默认行为。
 */

import type { ActionTarget } from './markdown-actions'

export interface EnterPatch {
  from: number
  to: number
  insert: string
  /** 应用后的光标位置（anchor=head） */
  nextFrom: number
  nextTo: number
}

/** 行首块级前缀：任务列表须先于无序列表匹配（与任务规格的正则一致） */
const LINE_PREFIX_RE = /^(\s*)([-*+]\s\[[ xX]\]\s|[-*+]\s|\d+\.\s|>\s?)(.*)$/

/** 围栏行（```lang / ~~~lang），行末光标时考虑补全 */
const FENCE_LINE_RE = /^```[^\s`]*$/

/** 已有的围栏行（开或闭）——用于判断当前行是「开」还是「闭」 */
const FENCE_ANY_RE = /^\s*(```|~~~)/

function lineStartOf(text: string, offset: number): number {
  const index = text.lastIndexOf('\n', Math.max(0, offset - 1))
  return index === -1 ? 0 : index + 1
}

function lineEndOf(text: string, offset: number): number {
  const index = text.indexOf('\n', offset)
  return index === -1 ? text.length : index
}

/** 光标前已有的围栏行数：偶数 → 当前行开启新代码块，奇数 → 当前行是闭合围栏 */
function fenceCountBefore(before: string): number {
  let count = 0
  for (const line of before.split('\n')) {
    if (FENCE_ANY_RE.test(line)) count += 1
  }
  return count
}

/** 由当前行标记推导下一行标记：有序列表序号 +1；任务列表恒为 [ ] */
function nextMarker(marker: string): string {
  const ordered = marker.match(/^(\d+)\.\s$/)
  if (ordered !== null) return `${Number(ordered[1]) + 1}. `
  const task = marker.match(/^([-*+])\s\[[ xX]\]\s$/)
  if (task !== null) return `${task[1]} [ ] `
  return marker
}

export function buildEnterPatch(input: ActionTarget): EnterPatch | null {
  // 只处理单光标（无选区）：选区回车走默认「替换选区」行为
  if (input.from !== input.to) return null

  const lineStart = lineStartOf(input.text, input.from)
  const lineEnd = lineEndOf(input.text, input.from)
  const line = input.text.slice(lineStart, lineEnd)

  /* ① 代码围栏补全：```lang 行末回车 → 插入中间空行 + 闭合 ``` */
  if (FENCE_LINE_RE.test(line) && input.from === lineEnd) {
    const fencesBefore = fenceCountBefore(input.text.slice(0, lineStart))
    if (fencesBefore % 2 === 0) {
      return {
        from: input.from,
        to: input.from,
        insert: '\n\n```',
        nextFrom: input.from + 1,
        nextTo: input.from + 1,
      }
    }
    return null // 闭合围栏行：默认换行
  }

  /* ② 列表/引用续行 */
  const match = line.match(LINE_PREFIX_RE)
  if (match === null) return null
  const indent = match[1] ?? ''
  const marker = match[2] ?? ''
  const rest = match[3] ?? ''
  const prefixEnd = lineStart + indent.length + marker.length

  // 光标须在完整前缀之后（前缀内回车走默认行为）
  if (input.from < prefixEnd) return null

  // 前缀后为空 → 删除前缀退出续行（不插入新行）
  if (rest.trim().length === 0) {
    const from = lineStart + indent.length
    return {
      from,
      to: prefixEnd,
      insert: '',
      nextFrom: from,
      nextTo: from,
    }
  }

  // 有内容 → 换行 + 相同缩进 + 续行标记
  const next = `\n${indent}${nextMarker(marker)}`
  const cursor = input.from + next.length
  return { from: input.from, to: input.from, insert: next, nextFrom: cursor, nextTo: cursor }
}
