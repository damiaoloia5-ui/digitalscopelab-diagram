<script setup lang="ts">
import { createGraphEditorStore } from '@/stores/graph-editor'
import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'

const useFunctionalModuleEditor = createGraphEditorStore({ type: 'FUNCTIONAL_MODULE' })
provideGraphEditor(useFunctionalModuleEditor())
</script>

<template>
  <GraphEditorShell diagram-type="FUNCTIONAL_MODULE" />
</template>
