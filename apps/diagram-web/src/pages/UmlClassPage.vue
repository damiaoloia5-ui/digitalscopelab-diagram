<script setup lang="ts">
import { computed, onMounted } from 'vue'

import { parseJavaToClassDiagram } from '@digitalscopelab/diagram-core'
import { JAVA_EXAMPLES } from '@/config/examples'

import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'
import { useI18n } from '@/locales'
import { createGraphEditorStore, type ParsedSourceResult } from '@/stores/graph-editor'

/**
 * Java 源码 → UML 类图工作台（F2）。
 * 解析为确定性解析器（无 AI）：类/接口/枚举/抽象类、成员、继承/实现/关联/依赖。
 */

const { t } = useI18n()

const useClassEditor = createGraphEditorStore({
  type: 'UML_CLASS',
  parseSource: (source): ParsedSourceResult | null => {
    const parsed = parseJavaToClassDiagram(source)
    if (parsed.elements.length === 0) return null
    const firstName = /(?:class|interface|enum)\s+([A-Za-z_$][\w$]*)/.exec(source)?.[1]
    return {
      elements: parsed.elements,
      connections: parsed.connections,
      warnings: parsed.warnings,
      name:
        firstName !== undefined
          ? t.value.pages.umlClass.defaultName.replace('{name}', firstName)
          : undefined,
    }
  },
})

const editor = useClassEditor()
provideGraphEditor(editor)

/** Phase 6.4.3 示例库（Java 源） */
const javaExamples = computed(() =>
  JAVA_EXAMPLES.map((example) => ({
    id: example.id,
    label: (t.value.pages.umlClass.examples as Record<string, string>)[example.id] ?? example.id,
    source: example.source,
  })),
)

// 确保 store 初始化（draft 恢复由 shell onMounted 触发）
onMounted(() => {
  if (editor.document === null && editor.source.trim().length === 0 && !editor.initialized) {
    // 不自动建文档：让用户选择生成/空白/示例（空态引导文案在 shell 中）
  }
})
</script>

<template>
  <GraphEditorShell diagram-type="UML_CLASS" :examples="javaExamples" />
</template>
