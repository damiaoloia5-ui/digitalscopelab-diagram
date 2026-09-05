<script setup lang="ts">
import { parseSequenceScript } from '@digitalscopelab/diagram-core'

import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'
import { createGraphEditorStore, type ParsedSourceResult } from '@/stores/graph-editor'

/**
 * 交互脚本 → UML 时序图工作台（F3）。
 * 确定性 DSL：participant/actor 声明 + A -> B: 消息（--> 返回，->> 同步）。
 */

const useSequenceEditor = createGraphEditorStore({
  type: 'UML_SEQUENCE',
  parseSource: (source): ParsedSourceResult | null => {
    const parsed = parseSequenceScript(source)
    if (parsed.elements.length === 0) return null
    return {
      elements: parsed.elements,
      connections: parsed.connections,
      warnings: parsed.warnings,
      name: '时序图 · 交互脚本',
    }
  },
})

provideGraphEditor(useSequenceEditor())
</script>

<template>
  <GraphEditorShell diagram-type="UML_SEQUENCE" />
</template>
