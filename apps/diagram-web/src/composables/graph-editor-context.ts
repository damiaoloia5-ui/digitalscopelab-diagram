import { inject, provide } from 'vue'
import type { InjectionKey } from 'vue'

import type { createGraphEditorStore } from '@/stores/graph-editor'

/**
 * 图形编辑器 store 注入（F2 / ADR-013）：
 * 工厂 store（每图种一个 Pinia id）由页面创建并 provide，
 * 画布/检查器/工具栏经 inject 取用——组件不绑定具体图种。
 */

type GraphEditorStore = ReturnType<ReturnType<typeof createGraphEditorStore>>

export const GRAPH_EDITOR_KEY: InjectionKey<GraphEditorStore> = Symbol('graph-editor')

export function provideGraphEditor(store: GraphEditorStore): void {
  provide(GRAPH_EDITOR_KEY, store)
}

export function useGraphEditorContext(): GraphEditorStore {
  const store = inject(GRAPH_EDITOR_KEY)
  if (store === undefined) {
    throw new Error('GraphCanvas 必须在 provideGraphEditor 的页面内使用')
  }
  return store
}
