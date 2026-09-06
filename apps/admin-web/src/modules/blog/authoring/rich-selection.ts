/**
 * Rich 模式选区状态快照类型（Authoring v1 Phase F）：
 * RichTextEditor 在 selectionUpdate 时发出，PostEditor 透传给 RichToolbar
 * 做按钮高亮/可用性渲染。独立成模块避免组件导出类型（script setup 不允许 export）。
 */

import type { RichActionId } from './rich-actions'

export interface RichSelectionState {
  /** 各动作的激活态（标题/列表/行内格式…） */
  marks: Partial<Record<RichActionId, boolean>>
  /** 光标是否在表格内（表格行/列操作可用性） */
  inTable: boolean
}
