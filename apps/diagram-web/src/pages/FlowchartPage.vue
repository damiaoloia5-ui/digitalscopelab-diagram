<script setup lang="ts">
import { computed } from 'vue'
import { parseFlowchartScript } from '@digitalscopelab/diagram-core'
import { FLOWCHART_EXAMPLES } from '@/config/examples'

import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'
import { useI18n } from '@/locales'
import { createGraphEditorStore, type ParsedSourceResult } from '@/stores/graph-editor'

/**
 * 流程脚本 → 流程图工作台（F4）。
 * 确定性 DSL：节点声明（start/end/process/decision/input/output/document/connector）+ A --> B[分支]。
 */

const { t } = useI18n()

const useFlowchartEditor = createGraphEditorStore({
  type: 'FLOWCHART',
  parseSource: (source): ParsedSourceResult | null => {
    const parsed = parseFlowchartScript(source)
    if (parsed.elements.length === 0) return null
    const firstName = parsed.elements[0]?.data.name
    return {
      elements: parsed.elements,
      connections: parsed.connections,
      warnings: parsed.warnings,
      name:
        typeof firstName === 'string'
          ? t.value.pages.flowchart.defaultName.replace('{name}', firstName)
          : undefined,
    }
  },
})

const editor = useFlowchartEditor()
provideGraphEditor(editor)

/** Phase 6.4.3 示例库（流程脚本） */
const flowchartExamples = computed(() =>
  FLOWCHART_EXAMPLES.map((example) => ({
    id: example.id,
    label: (t.value.pages.flowchart.examples as Record<string, string>)[example.id] ?? example.id,
    source: example.source,
  })),
)
</script>

<template>
  <GraphEditorShell diagram-type="FLOWCHART" :examples="flowchartExamples" />
</template>
