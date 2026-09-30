<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

import { useI18n } from '@/locales'

/**
 * 快捷键帮助（Phase 6.4.5）：列出画布实际绑定的快捷键（与
 * GraphCanvas/ErCanvas/SequenceCanvas 的 onKeydown 保持一致，禁止虚构）。
 * 触发：工具栏 "?" 按钮或非输入态按 ? 键。
 *
 * 定位（SQL-HELP-CLIP 修复）：面板用 fixed 挂载并对视口夹取——
 * 触发器在 SQL 面板（overflow:hidden）左缘时旧「right:0 向左展开」会被
 * 裁掉左侧，靠近视口底时下方展开又被裁掉底部；fixed 不受祖先
 * overflow 裁剪，且左右/上下自动换向。
 */
const { t } = useI18n()
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const panelStyle = ref<Record<string, string>>({ visibility: 'hidden' })

async function placePanel(): Promise<void> {
  const trigger = root.value
  const panel = panelEl.value
  if (trigger === null || panel === null) return
  await nextTick()
  const rect = trigger.getBoundingClientRect()
  const margin = 8
  const w = panel.offsetWidth
  const h = panel.offsetHeight
  // 默认右对齐触发器（向左展开）；越过视口任一边则夹回
  let x = rect.right - w
  x = Math.min(Math.max(x, margin), window.innerWidth - w - margin)
  // 默认在触发器下方展开；放不下翻到上方；仍溢出则夹回视口
  let y = rect.bottom + margin
  if (y + h > window.innerHeight - margin) y = rect.top - h - margin
  y = Math.min(Math.max(y, margin), window.innerHeight - h - margin)
  panelStyle.value = {
    left: `${Math.round(x)}px`,
    top: `${Math.round(y)}px`,
    visibility: 'visible',
  }
}

function toggle(): void {
  open.value = !open.value
  if (open.value) void placePanel()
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

function onResize(): void {
  if (open.value) void placePanel()
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pointerdown', onPointerDownOutside)
  window.addEventListener('resize', onResize)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pointerdown', onPointerDownOutside)
  window.removeEventListener('resize', onResize)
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
    <div
      v-if="open"
      ref="panelEl"
      class="shortcuts__panel"
      :style="panelStyle"
      role="dialog"
      :aria-label="t.editor.shortcutsLabel"
    >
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

/* fixed + 视口夹取（见组件头注释）：left/top 由 placePanel 内联提供；
   极矮窗口下靠滚动兜底，内容不裁切 */
.shortcuts__panel {
  position: fixed;
  z-index: 40;
  width: 280px;
  max-height: calc(100vh - 16px);
  overflow-y: auto;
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
