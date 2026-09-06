<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { CommandPaletteState, PaletteCommand } from '@/composables/command-palette'

/**
 * Command Palette（Phase J）：⌘K/Ctrl+K 唤起，搜索过滤 + 分组 + 键盘导航。
 * 独立组件，命令来自 provide/inject 注册表（宿主 AdminLayout，编辑器/页面注入）。
 * 编辑器内 CM6 的 Mod-K（链接）已 preventDefault，此处不抢键。
 */

const props = defineProps<{ state: CommandPaletteState }>()

const query = ref('')
const index = ref(0)
const inputEl = ref<HTMLInputElement | null>(null)

function isPaletteEvent(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k'
}

function onKeydown(event: KeyboardEvent): void {
  if (isPaletteEvent(event) && !event.defaultPrevented) {
    event.preventDefault()
    if (props.state.open.value) props.state.hide()
    else props.state.show()
    return
  }
  if (!props.state.open.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    props.state.hide()
  }
}

const normalizedQuery = computed(() => query.value.trim().toLowerCase())

const filtered = computed<PaletteCommand[]>(() => {
  const q = normalizedQuery.value
  if (q.length === 0) return props.state.commands.value
  return props.state.commands.value.filter((command) =>
    `${command.label}${command.group}${command.keywords ?? ''}`.toLowerCase().includes(q),
  )
})

interface CommandGroupEntry {
  group: string
  items: PaletteCommand[]
}

const groups = computed<CommandGroupEntry[]>(() => {
  const map = new Map<string, PaletteCommand[]>()
  for (const command of filtered.value) {
    const list = map.get(command.group) ?? []
    list.push(command)
    map.set(command.group, list)
  }
  return [...map.entries()].map(([group, items]) => ({ group, items }))
})

const flatItems = computed(() => groups.value.flatMap((entry) => entry.items))

watch(
  () => props.state.open.value,
  async (open) => {
    if (open) {
      query.value = ''
      index.value = 0
      await nextTick()
      inputEl.value?.focus()
    }
  },
)
watch(normalizedQuery, () => {
  index.value = 0
})

function move(delta: number): void {
  if (flatItems.value.length === 0) return
  index.value = (index.value + delta + flatItems.value.length) % flatItems.value.length
}

function pick(command: PaletteCommand): void {
  props.state.hide()
  command.run()
}

function onEnter(): void {
  const item = flatItems.value[index.value]
  if (item !== undefined) pick(item)
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div v-if="state.open.value" class="cp-mask" @click="state.hide()"></div>
    <div
      v-if="state.open.value"
      class="cp-panel"
      role="dialog"
      aria-modal="true"
      aria-label="命令面板"
      @keydown.arrow-down.prevent="move(1)"
      @keydown.arrow-up.prevent="move(-1)"
      @keydown.enter.prevent="onEnter"
      @keydown.esc.prevent="state.hide()"
    >
      <input
        ref="inputEl"
        v-model="query"
        class="cp-input"
        type="text"
        placeholder="搜索命令…（新建 / 打开 / 切换 / 保存）"
        maxlength="60"
      />
      <div class="cp-list">
        <template v-for="entry in groups" :key="entry.group">
          <p class="cp-group">{{ entry.group }}</p>
          <button
            v-for="command in entry.items"
            :key="command.id"
            type="button"
            class="cp-item"
            :class="{ 'cp-item--active': flatItems[index] === command }"
            @mouseenter="index = flatItems.indexOf(command)"
            @click="pick(command)"
          >
            <span class="cp-item__label">{{ command.label }}</span>
            <span v-if="command.shortcut !== undefined" class="cp-item__shortcut">{{
              command.shortcut
            }}</span>
          </button>
        </template>
        <p v-if="flatItems.length === 0" class="cp-empty">无匹配命令（Esc 关闭）</p>
      </div>
      <p class="cp-foot">↑↓ 选择 · Enter 执行 · Esc 关闭</p>
    </div>
  </Teleport>
</template>
