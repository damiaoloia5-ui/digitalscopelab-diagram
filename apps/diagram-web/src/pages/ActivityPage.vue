<script setup lang="ts">
import { createGraphEditorStore } from '@/stores/graph-editor'
import GraphEditorShell from '@/components/graph/GraphEditorShell.vue'
import { provideGraphEditor } from '@/composables/graph-editor-context'

const useActivityEditor = createGraphEditorStore({ type: 'UML_ACTIVITY' })
provideGraphEditor(useActivityEditor())
</script>

<template>
  <GraphEditorShell diagram-type="UML_ACTIVITY" />
</template>
