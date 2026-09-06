/**
 * Markdown 工具栏事务生成器（Authoring v1 Phase C）：
 * 纯函数产出「补丁描述」（替换文本 + 新选区），由 MarkdownEditor 组件转换为
 * CodeMirror 6 dispatch（changes + selection），组件层不掺业务逻辑。
 *
 * 约定：
 * - 内联包裹：有选区 → 包裹并保持选中；无选区 → 插占位并选中占位文本；
 * - 行前缀（标题/列表/引用）：已是目标前缀 → 取消；否则替换现有块级前缀；
 * - 块模板（代码块/表格/Callout/Mermaid/公式/HR）：光标处按行对齐插入并选中首占位。
 */

export interface ActionTarget {
  /** 全文 */
  text: string
  /** 选区起点（offset） */
  from: number
  /** 选区终点（offset） */
  to: number
}

export interface TextPatch {
  from: number
  to: number
  insert: string
  /** 应用后的选区（anchor/head 等价区间） */
  nextFrom: number
  nextTo: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function lineStartOf(text: string, offset: number): number {
  const index = text.lastIndexOf('\n', Math.max(0, offset - 1))
  return index === -1 ? 0 : index + 1
}

function lineEndOf(text: string, offset: number): number {
  const index = text.indexOf('\n', offset)
  return index === -1 ? text.length : index
}

/* ---------------- 行前缀（标题/列表/引用） ---------------- */

/** 逐个识别行首块级标记：任务列表须先于无序列表匹配 */
const MARKER_MATCHERS: Array<{ marker: string; re: RegExp }> = [
  { marker: '# ', re: /^#{1,6}\s+/ },
  { marker: '- [ ] ', re: /^-\s\[[\sxX]?\]\s+/ },
  { marker: '- ', re: /^[-*+]\s+/ },
  { marker: '1. ', re: /^\d+[.)]\s+/ },
  { marker: '> ', re: /^>\s?/ },
]

interface ParsedLine {
  indent: string
  markers: string[]
  rest: string
}

function parseLinePrefix(line: string): ParsedLine {
  const indentMatch = line.match(/^[ \t]*/)
  let body = line.slice((indentMatch?.[0] ?? '').length)
  const indent = indentMatch?.[0] ?? ''
  const markers: string[] = []
  let matched = true
  while (matched) {
    matched = false
    for (const { re } of MARKER_MATCHERS) {
      const hit = body.match(re)
      if (hit !== null) {
        // 记录实际匹配到的前缀原文（如 '## '、'- [x] '），保证「已是目标前缀 → 取消」判定成立
        markers.push(hit[0])
        body = body.slice(hit[0].length)
        matched = true
        break
      }
    }
  }
  return { indent, markers, rest: body }
}

/** 行前缀切换：目标 marker 已是唯一标记 → 移除（取消）；否则替换全部现有标记 */
function toggleLinePrefix(target: ActionTarget, marker: string): TextPatch {
  const start = lineStartOf(target.text, target.from)
  const end = lineEndOf(target.text, Math.max(target.from, target.to))
  const lines = target.text.slice(start, end).split('\n')

  const parsed = lines.map(parseLinePrefix)
  const allTarget =
    parsed.length > 0 &&
    parsed.every((line) => line.markers.length === 1 && line.markers[0] === marker)

  const rebuilt = parsed
    .map((line) => line.indent + (allTarget ? '' : marker) + line.rest)
    .join('\n')

  const caret = clamp(
    Math.max(target.from, start) + (allTarget ? -marker.length : marker.length),
    start,
    start + rebuilt.length,
  )
  return { from: start, to: end, insert: rebuilt, nextFrom: caret, nextTo: caret }
}

/* ---------------- 内联包裹与链接 ---------------- */

/** 内联包裹（bold/italic/strike/code）：有选区包裹并保持选中；无选区插占位并选中 */
export function wrapSelection(
  target: ActionTarget,
  before: string,
  after: string,
  placeholder: string,
): TextPatch {
  const selected = target.text.slice(target.from, target.to)
  const insert =
    selected.length > 0 ? `${before}${selected}${after}` : `${before}${placeholder}${after}`
  const contentStart = target.from + before.length
  const contentEnd = contentStart + (selected.length > 0 ? selected.length : placeholder.length)
  return { from: target.from, to: target.to, insert, nextFrom: contentStart, nextTo: contentEnd }
}

/** 链接：[text](url)；有选区 → 选区作文字并选中 url 占位；无选区 → 选中 text 占位 */
export function insertLink(target: ActionTarget): TextPatch {
  const selected = target.text.slice(target.from, target.to)
  const label = selected.length > 0 ? selected : 'text'
  const insert = `[${label}](url)`
  const urlStart = target.from + label.length + 3
  return {
    from: target.from,
    to: target.to,
    insert,
    nextFrom: selected.length > 0 ? urlStart : target.from + 1,
    nextTo: selected.length > 0 ? urlStart + 3 : target.from + 1 + label.length,
  }
}

/* ---------------- 块模板插入 ---------------- */

/**
 * 光标处插入块模板：行首/空行直接插入，行中先换行空行；模板后补换行（便于续写）。
 * selectOffset/selectLength 相对模板起点选中占位（如代码块语言、表格首单元格）。
 */
export function insertBlock(
  target: ActionTarget,
  template: string,
  selectOffset = template.length,
  selectLength = 0,
): TextPatch {
  const beforeOnLine = target.text.slice(lineStartOf(target.text, target.from), target.from)
  const prefix = beforeOnLine.trim().length > 0 ? '\n\n' : ''
  const nextChar = target.text[target.from]
  const suffix = nextChar !== undefined && nextChar !== '\n' ? '\n' : ''
  const insert = `${prefix}${template}${suffix}`

  const anchor = target.from + prefix.length + clamp(selectOffset, 0, template.length)
  const head =
    anchor + clamp(selectLength, 0, template.length - (anchor - target.from - prefix.length))
  return { from: target.from, to: target.from, insert, nextFrom: anchor, nextTo: head }
}

/* ---------------- 工具栏动作表 ---------------- */

export type ToolbarActionId =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'link'
  | 'inline-code'
  | 'code-block'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'ul'
  | 'ol'
  | 'task'
  | 'quote'
  | 'table'
  | 'callout'
  | 'mermaid'
  | 'math'
  | 'hr'
  | 'image'

const TEMPLATES = {
  codeBlock: ['```ts', '// 代码', '```'].join('\n'),
  table: ['| 列一 | 列二 | 列三 |', '| --- | --- | --- |', '| 内容 | 内容 | 内容 |'].join('\n'),
  callout: [':::note 标题', '在这里写提示内容。', ':::'].join('\n'),
  mermaid: ['```mermaid', 'graph TD', '  A --> B', '```'].join('\n'),
  math: '$$\nE = mc^2\n$$',
} as const

/** 由动作 id 生成补丁（工具栏与快捷键 Ctrl+B/I/K 共用） */
export function buildToolbarPatch(target: ActionTarget, action: ToolbarActionId): TextPatch | null {
  switch (action) {
    case 'bold':
      return wrapSelection(target, '**', '**', '文本')
    case 'italic':
      return wrapSelection(target, '*', '*', '文本')
    case 'strike':
      return wrapSelection(target, '~~', '~~', '文本')
    case 'inline-code':
      return wrapSelection(target, '`', '`', 'code')
    case 'link':
      return insertLink(target)
    case 'h1':
      return toggleLinePrefix(target, '# ')
    case 'h2':
      return toggleLinePrefix(target, '## ')
    case 'h3':
      return toggleLinePrefix(target, '### ')
    case 'ul':
      return toggleLinePrefix(target, '- ')
    case 'ol':
      return toggleLinePrefix(target, '1. ')
    case 'task':
      return toggleLinePrefix(target, '- [ ] ')
    case 'quote':
      return toggleLinePrefix(target, '> ')
    case 'code-block':
      // 选中语言占位 ts
      return insertBlock(target, TEMPLATES.codeBlock, 3, 2)
    case 'table':
      // 选中首个单元格「列一」
      return insertBlock(target, TEMPLATES.table, 2, 2)
    case 'callout':
      // 选中 Callout 标题占位
      return insertBlock(target, TEMPLATES.callout, 8, 2)
    case 'mermaid':
      // 光标落在首行图语句
      return insertBlock(target, TEMPLATES.mermaid, 11, 0)
    case 'math':
      // 选中公式占位
      return insertBlock(target, TEMPLATES.math, 3, 8)
    case 'hr':
      return insertBlock(target, '---', 3, 0)
    default:
      return null
  }
}

/** 工具栏分组布局 */
export const TOOLBAR_LAYOUT: ToolbarActionId[][] = [
  ['bold', 'italic', 'strike'],
  ['h1', 'h2', 'h3'],
  ['ul', 'ol', 'task', 'quote'],
  ['link', 'image', 'inline-code', 'code-block'],
  ['table', 'callout'],
  ['mermaid', 'math', 'hr'],
]

export const TOOLBAR_TITLE: Record<ToolbarActionId, string> = {
  bold: '粗体（Ctrl+B）',
  italic: '斜体（Ctrl+I）',
  strike: '删除线',
  link: '链接（Ctrl+K）',
  'inline-code': '行内代码',
  'code-block': '代码块',
  h1: '一级标题',
  h2: '二级标题',
  h3: '三级标题',
  ul: '无序列表',
  ol: '有序列表',
  task: '任务列表',
  quote: '引用',
  table: '表格',
  callout: 'Callout 提示块',
  mermaid: 'Mermaid 图表',
  math: '数学公式',
  hr: '分隔线',
  image: '插入图片（媒体库 / 上传）',
}

export const TOOLBAR_LABEL: Record<ToolbarActionId, string> = {
  bold: 'B',
  italic: 'I',
  strike: 'S',
  link: '↗',
  'inline-code': '</>',
  'code-block': '{ }',
  h1: 'H1',
  h2: 'H2',
  h3: 'H3',
  ul: '•',
  ol: '1.',
  task: '☑',
  quote: '❝',
  table: '▦',
  callout: '◆',
  mermaid: '◈',
  math: '∑',
  hr: '—',
  image: '▣',
}
