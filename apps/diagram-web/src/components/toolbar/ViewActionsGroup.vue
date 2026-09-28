<script setup lang="ts">
/**
 * TOOLBAR-CONSOLIDATION-01：编辑器工具栏共享原语——视图动作组。
 * Graph / Sequence 壳共用（ER 画布为浮动工具栏，命名已统一，不适用本组件）。
 * 契约：editor 须满足 undo/redo/canUndo/canRedo/hasResult/layoutRunning/
 * applyAutoLayout/fitView/resetView——两个 store 均已满足；图种专属动作
 * （方向切换/网格吸附等）经 #extra 插槽注入，不强行同质化。
 */
import { useI18n } from '@/locales'

defineProps<{
  editor: {
    canUndo: boolean
    canRedo: boolean
    hasResult: boolean
    layoutRunning: boolean
    undo: () => void
    redo: () => void
    applyAutoLayout: (...args: unknown[]) => void | Promise<void>
    fitView: () => void
    resetView: () => void
  }
  /** 布局触发（默认走 editor.applyAutoLayout；需自定义入参时由调用方传入） */
  relayout?: () => void
}>()

const { t } = useI18n()
</script>

<template>
  <div class="vt-group">
    <button type="button" :disabled="!editor.canUndo" @click="editor.undo()">
      {{ t.editor.undo }}
    </button>
    <button type="button" :disabled="!editor.canRedo" @click="editor.redo()">
      {{ t.editor.redo }}
    </button>
  </div>
  <span class="vt-sep" aria-hidden="true" />
  <div class="vt-group">
    <button
      type="button"
      :disabled="!editor.hasResult || editor.layoutRunning"
      @click="relayout !== undefined ? relayout() : editor.applyAutoLayout()"
    >
      {{ editor.layoutRunning ? t.editor.layoutRunning : t.editor.relayout }}
    </button>
    <button type="button" :disabled="!editor.hasResult" @click="editor.fitView()">
      {{ t.editor.fitCanvas }}
    </button>
    <button type="button" :disabled="!editor.hasResult" @click="editor.resetView()">
      {{ t.editor.resetView }}
    </button>
    <slot name="extra" />
  </div>
</template>

<style scoped>
.vt-group {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.vt-sep {
  width: 1px;
  align-self: stretch;
  background: #e2e8f0;
  margin: 2px 4px;
}
button {
  border: 1px solid var(--ds-border, #cbd5e1);
  background: var(--ds-bg, #fff);
  color: var(--ds-text, #1e293b);
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
  font-size: 12.5px;
}
button:disabled {
  opacity: 0.45;
  cursor: default;
}
button:hover:not(:disabled) {
  border-color: var(--ds-primary, #2563eb);
  color: var(--ds-primary, #2563eb);
}
</style>
