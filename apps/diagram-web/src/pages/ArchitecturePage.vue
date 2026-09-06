<script setup lang="ts">
import { createGraphEditorStore } from '@/stores/graph-editor'
import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'

const useArchitectureEditor = createGraphEditorStore({ type: 'ARCHITECTURE' })
provideGraphEditor(useArchitectureEditor())
</script>

<template>
  <GraphEditorShell diagram-type="ARCHITECTURE" />
</template>
