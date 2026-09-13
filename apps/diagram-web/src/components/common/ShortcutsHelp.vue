<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

import { useI18n } from '@/locales'

/**
 * 快捷键帮助（Phase 6.4.5）：列出画布实际绑定的快捷键（与
 * GraphCanvas/ErCanvas/SequenceCanvas 的 onKeydown 保持一致，禁止虚构）。
 * 触发：工具栏 "?" 按钮或非输入态按 ? 键。
 */
const { t } = useI18n()
const open = ref(false)
const root = ref<HTMLElement | null>(null)

function toggle(): void {
  open.value = !open.value
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== '?' && event.key !== '/') return
  const target = event.target as HTMLElement
  const typing =
    target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable
  if (typing) return
  event.preventDefault()
  toggle()
}

function onPointerDownOutside(event: PointerEvent): void {
  if (open.value && root.value !== null && !root.value.contains(event.target as Node)) {
    open.value = false
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pointerdown', onPointerDownOutside)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pointerdown', onPointerDownOutside)
})
</script>

<template>
  <div ref="root" class="shortcuts">
    <button
      type="button"
      class="shortcuts__trigger"
      :aria-expanded="open"
      :aria-label="t.editor.shortcutsLabel"
      :title="t.editor.shortcutsLabel"
      @click="toggle"
    >
      ?
    </button>
    <div v-if="open" class="shortcuts__panel" role="dialog" :aria-label="t.editor.shortcutsLabel">
      <p class="shortcuts__title">{{ t.editor.shortcutsTitle }}</p>
      <dl class="shortcuts__list">
        <div v-for="entry in t.editor.shortcuts" :key="entry.keys" class="shortcuts__row">
          <dt>
            <kbd>{{ entry.keys }}</kbd>
          </dt>
          <dd>{{ entry.action }}</dd>
        </div>
      </dl>
    </div>
  </div>
</template>

<style scoped>
.shortcuts {
  position: relative;
}

.shortcuts__trigger {
  width: 26px;
  height: 26px;
  border: 1px solid var(--ds-border, #d5dbe6);
  border-radius: 6px;
  background: transparent;
  font-family: var(--ds-font-mono, ui-monospace, Consolas, monospace);
  font-size: 13px;
  color: var(--ds-text-secondary, #5b6879);
  cursor: pointer;
}

.shortcuts__trigger:hover,
.shortcuts__trigger:focus-visible {
  color: var(--ds-text-primary, #1c2434);
  border-color: var(--ds-border-strong, #aab4c4);
}

.shortcuts__panel {
  position: absolute;
  top: 32px;
  right: 0;
  z-index: 40;
  width: 280px;
  padding: 12px 14px;
  border: 1px solid var(--ds-border, #d5dbe6);
  border-radius: 10px;
  background: var(--ds-surface, #ffffff);
  box-shadow: 0 12px 32px rgb(15 23 42 / 12%);
}

.shortcuts__title {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ds-text-primary, #1c2434);
}

.shortcuts__list {
  margin: 0;
  display: grid;
  gap: 6px;
}

.shortcuts__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.shortcuts__row dt {
  flex-shrink: 0;
}

.shortcuts__row dd {
  margin: 0;
  font-size: 12px;
  color: var(--ds-text-secondary, #5b6879);
  text-align: right;
}

kbd {
  padding: 1px 6px;
  border: 1px solid var(--ds-border, #d5dbe6);
  border-bottom-width: 2px;
  border-radius: 5px;
  background: var(--ds-surface-muted, #f4f6fa);
  font-family: var(--ds-font-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  color: var(--ds-text-primary, #1c2434);
}
</style>
