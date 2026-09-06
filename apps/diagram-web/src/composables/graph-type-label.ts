import { computed } from 'vue'

import type { GraphDiagramType } from '@digitalscopelab/diagram-core'

import { currentDictionary, useI18n } from '@/locales'

/**
 * graphType.* 词条查表（Phase 8B 第二批）：
 * type-config 数据文件保持原中文 label 不动；渲染处以「图种前缀 + 英文 id」
 * 组合键查词典（zh=原文，en=译文），缺键回退原 label——zh 模式行为不变。
 */

/** 图种 → graphType 词条前缀 */
export const GRAPH_TYPE_PREFIX: Record<GraphDiagramType, string> = {
  UML_CLASS: 'class',
  FLOWCHART: 'flowchart',
  UML_USE_CASE: 'useCase',
  UML_ACTIVITY: 'activity',
  DFD: 'dfd',
  ARCHITECTURE: 'arch',
  FUNCTIONAL_MODULE: 'fm',
}

type GraphTypeTable = Record<string, string | undefined>

/** 图种标题（store / service 等非组件上下文使用） */
export function graphTypeTitle(type: GraphDiagramType): string {
  const table = currentDictionary().graphType as GraphTypeTable
  return table[`${GRAPH_TYPE_PREFIX[type]}.title`] ?? type
}

/** 组件内响应式查表：label(id, 原值) → 词典值 ?? 原值 */
export function useGraphTypeLabel() {
  const { t } = useI18n()
  const table = computed(() => t.value.graphType as GraphTypeTable)

  function label(id: string, fallback: string): string {
    return table.value[id] ?? fallback
  }

  return { label }
}
