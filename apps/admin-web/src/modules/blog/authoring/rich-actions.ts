/**
 * Rich 工具栏动作表（Authoring v1 Phase F）：
 * 纯数据（id/布局/文案/调色板），动作执行在 RichTextEditor 内映射为
 * Tiptap 命令链；组件层不掺业务逻辑（与 markdown-actions 同构）。
 */

export type RichActionId =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'inline-code'
  | 'sub'
  | 'sup'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'ul'
  | 'ol'
  | 'task'
  | 'quote'
  | 'code-block'
  | 'link'
  | 'unlink'
  | 'highlight'
  | 'clear-format'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'table-insert'
  | 'image'
  | 'table-add-row'
  | 'table-add-col'
  | 'table-del-row'
  | 'table-del-col'
  | 'table-delete'
  /** 调色板选中颜色（payload.value = #hex）；由 RichToolbar 弹层发出 */
  | 'set-color'
  | 'set-bg'

/** 携带参数的动作（调色板选中具体颜色 token） */
export interface RichActionPayload {
  /** set-color / set-bg 的 #hex；align 系列不需要 payload */
  value?: string
}

export const RICH_TOOLBAR_LAYOUT: RichActionId[][] = [
  ['bold', 'italic', 'underline', 'strike', 'inline-code', 'sub', 'sup'],
  ['h1', 'h2', 'h3', 'quote'],
  ['ul', 'ol', 'task', 'code-block'],
  ['link', 'unlink', 'highlight'],
  ['align-left', 'align-center', 'align-right', 'clear-format'],
  [
    'table-insert',
    'image',
    'table-add-row',
    'table-add-col',
    'table-del-row',
    'table-del-col',
    'table-delete',
  ],
]

export const RICH_TOOLBAR_TITLE: Record<RichActionId, string> = {
  bold: '粗体（Ctrl+B）',
  italic: '斜体（Ctrl+I）',
  underline: '下划线（Ctrl+U）',
  strike: '删除线',
  'inline-code': '行内代码',
  sub: '下标',
  sup: '上标',
  h1: '一级标题',
  h2: '二级标题',
  h3: '三级标题',
  ul: '无序列表',
  ol: '有序列表',
  task: '任务列表',
  quote: '引用',
  'code-block': '代码块',
  link: '链接（Ctrl+K）',
  unlink: '取消链接',
  highlight: '高亮',
  'clear-format': '清除格式',
  'align-left': '左对齐',
  'align-center': '居中',
  'align-right': '右对齐',
  'table-insert': '插入表格',
  image: '插入图片（媒体库 / 上传）',
  'table-add-row': '表格：下方加行',
  'table-add-col': '表格：右侧加列',
  'table-del-row': '表格：删除当前行',
  'table-del-col': '表格：删除当前列',
  'table-delete': '删除表格',
  'set-color': '文字颜色',
  'set-bg': '背景色',
}

export const RICH_TOOLBAR_LABEL: Record<RichActionId, string> = {
  bold: 'B',
  italic: 'I',
  underline: 'U',
  strike: 'S',
  'inline-code': '</>',
  sub: 'X₂',
  sup: 'X²',
  h1: 'H1',
  h2: 'H2',
  h3: 'H3',
  ul: '•',
  ol: '1.',
  task: '☑',
  quote: '❝',
  'code-block': '{ }',
  link: '↗',
  unlink: '⛓✕',
  highlight: '▮',
  'clear-format': '✕A',
  'align-left': '⇤',
  'align-center': '↔',
  'align-right': '⇥',
  'table-insert': '▦',
  image: '▣',
  'table-add-row': '+行',
  'table-add-col': '+列',
  'table-del-row': '−行',
  'table-del-col': '−列',
  'table-delete': '删表',
  'set-color': 'A',
  'set-bg': '▦',
}

/** 颜色调色板（token 全部满足 #hex 白名单；编辑器 CSS 逐 token 固化展示样式） */
export const DS_COLOR_PALETTE = [
  '#e03131',
  '#e8590c',
  '#b2720f',
  '#2f9e44',
  '#0e9f8a',
  '#2456e6',
  '#4c6ef5',
  '#7048e8',
  '#c2255c',
  '#8a94a8',
] as const

export const DS_BG_PALETTE = [
  '#fff3bf',
  '#ffe8cc',
  '#d3f9d8',
  '#d0ebff',
  '#e5dbff',
  '#ffe3e3',
] as const
