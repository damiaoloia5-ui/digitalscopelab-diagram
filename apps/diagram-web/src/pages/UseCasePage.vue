<script setup lang="ts">
import { createGraphEditorStore } from '@/stores/graph-editor'
import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'

const useUseCaseEditor = createGraphEditorStore({ type: 'UML_USE_CASE' })
provideGraphEditor(useUseCaseEditor())
</script>

<template>
  <GraphEditorShell diagram-type="UML_USE_CASE" />
</template>
