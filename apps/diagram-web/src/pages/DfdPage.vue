<script setup lang="ts">
import { createGraphEditorStore } from '@/stores/graph-editor'
import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'

const useDfdEditor = createGraphEditorStore({ type: 'DFD' })
provideGraphEditor(useDfdEditor())
</script>

<template>
  <GraphEditorShell diagram-type="DFD" />
</template>
