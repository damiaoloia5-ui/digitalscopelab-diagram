<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'

import type { RichActionId, RichActionPayload } from '../authoring/rich-actions'
import {
  DS_BG_PALETTE,
  DS_COLOR_PALETTE,
  RICH_TOOLBAR_LABEL,
  RICH_TOOLBAR_LAYOUT,
  RICH_TOOLBAR_TITLE,
} from '../authoring/rich-actions'
import type { RichSelectionState } from '../authoring/rich-selection'

/**
 * Rich 工具栏（与 MarkdownToolbar 同位置的富文本动作条）：
 * 只负责发动作 id（+ 调色板 payload），命令链执行在 RichTextEditor 内完成。
 */

defineProps<{ active: RichSelectionState | null }>()
const emit = defineEmits<{ action: [id: RichActionId, payload?: RichActionPayload] }>()

const palette = ref<null | 'color' | 'bg'>(null)
const paletteEl = ref<HTMLElement | null>(null)

function togglePalette(kind: 'color' | 'bg'): void {
  palette.value = palette.value === kind ? null : kind
}

function pick(value: string): void {
  if (palette.value === 'color') emit('action', 'set-color', { value })
  else if (palette.value === 'bg') emit('action', 'set-bg', { value })
  palette.value = null
}

function clearPalette(): void {
  if (palette.value === 'color') emit('action', 'set-color')
  else if (palette.value === 'bg') emit('action', 'set-bg')
  palette.value = null
}

function onDocumentClick(event: MouseEvent): void {
  if (palette.value === null) return
  const target = event.target as HTMLElement | null
  if (target !== null && target.closest('.pe-richtoolbar') === null) palette.value = null
}

watch(palette, (open) => {
  if (open !== null) document.addEventListener('click', onDocumentClick)
  else document.removeEventListener('click', onDocumentClick)
})
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))
</script>

<template>
  <div
    ref="paletteEl"
    class="pe-toolbar pe-richtoolbar"
    role="toolbar"
    aria-label="富文本格式工具栏"
  >
    <span
      v-for="(group, groupIndex) in RICH_TOOLBAR_LAYOUT"
      :key="groupIndex"
      class="pe-toolbar__group"
    >
      <template v-for="action in group" :key="action">
        <!-- 表格编辑操作仅在光标位于表格内可用 -->
        <button
          v-if="action !== 'table-insert' && action.startsWith('table-')"
          type="button"
          class="pe-toolbar__btn"
          :class="{ 'pe-toolbar__btn--active': active?.marks[action] === true }"
          :disabled="active === null || !active.inTable"
          :title="RICH_TOOLBAR_TITLE[action]"
          @click="emit('action', action)"
        >
          {{ RICH_TOOLBAR_LABEL[action] }}
        </button>
        <button
          v-else
          type="button"
          class="pe-toolbar__btn"
          :class="{ 'pe-toolbar__btn--active': active?.marks[action] === true }"
          :title="RICH_TOOLBAR_TITLE[action]"
          @click="emit('action', action)"
        >
          {{ RICH_TOOLBAR_LABEL[action] }}
        </button>
      </template>
    </span>

    <span class="pe-toolbar__group pe-richtoolbar__palette-group">
      <button
        type="button"
        class="pe-toolbar__btn pe-richtoolbar__color-btn"
        :class="{ 'pe-toolbar__btn--active': palette === 'color' }"
        title="文字颜色"
        @click="togglePalette('color')"
      >
        A
      </button>
      <button
        type="button"
        class="pe-toolbar__btn pe-richtoolbar__bg-btn"
        :class="{ 'pe-toolbar__btn--active': palette === 'bg' }"
        title="背景高亮色"
        @click="togglePalette('bg')"
      >
        ▦
      </button>
    </span>

    <div v-if="palette !== null" class="pe-richtoolbar__palette">
      <button
        v-for="color in palette === 'color' ? DS_COLOR_PALETTE : DS_BG_PALETTE"
        :key="color"
        type="button"
        class="rt-swatch rt-swatch--lg"
        :style="{ backgroundColor: color }"
        :title="color"
        @click="pick(color)"
      ></button>
      <button type="button" class="au-mini-btn" @click="clearPalette">清除</button>
    </div>
  </div>
</template>
