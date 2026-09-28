<script setup lang="ts">
/**
 * TOOLBAR-CONSOLIDATION-01 / EXPORT-PRIORITY-01：导出动作组（共享原语）。
 * PNG（含透明/3x 变体）+ SVG 主位；JSON 降权为文档格式（advanced）。
 * 处理器经 props 注入（各壳导出几何不同），错误提示由宿主呈现。
 */
import { useI18n } from '@/locales'

defineProps<{
  enabled: boolean
  onPng: (options?: { transparent?: boolean; scale?: number }) => void | Promise<void>
  onSvg: () => void
  onJson: () => void
}>()

const { t } = useI18n()
</script>

<template>
  <div v-if="enabled" class="ex-group">
    <button type="button" class="ex-quiet" @click="onPng()">{{ t.editor.exportPng }}</button>
    <button type="button" class="ex-quiet" @click="onPng({ transparent: true })">
      {{ t.editor.exportPngTransparent }}
    </button>
    <button type="button" class="ex-quiet" @click="onPng({ scale: 3 })">
      {{ t.editor.exportPng3x }}
    </button>
    <button type="button" class="ex-quiet" @click="onSvg">{{ t.editor.exportSvg }}</button>
    <button
      type="button"
      class="ex-quiet ex-quiet--advanced"
      :title="t.editor.exportJsonTitle"
      @click="onJson"
    >
      {{ t.editor.exportJson }}
    </button>
    <slot />
  </div>
</template>

<style scoped>
.ex-group {
  display: flex;
  gap: 0;
  flex-wrap: wrap;
  align-items: center;
}
.ex-quiet {
  border: none;
  background: transparent;
  color: var(--ds-text-muted, #64748b);
  padding: 4px 8px;
  cursor: pointer;
  font-size: 12.5px;
}
.ex-quiet:hover:not(:disabled) {
  color: var(--ds-primary, #2563eb);
  background: color-mix(in srgb, var(--ds-primary, #2563eb) 7%, transparent);
  border-radius: 6px;
}
.ex-quiet--advanced {
  margin-left: 6px;
  padding-left: 10px;
  border-left: 1px dashed #cbd5e1;
  font-size: 12px;
  opacity: 0.85;
}
</style>
