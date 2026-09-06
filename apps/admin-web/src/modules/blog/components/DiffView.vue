<script setup lang="ts">
/**
 * 共享行级 Diff 视图（Phase E 抽取自 ConflictBanner）：
 * 冲突对比（diffLines 本地计算）与 Revision 对比（服务端 diff）共用。
 * 行结构统一为 { type, fromLine, toLine, text }（服务端行号可空）。
 */

export interface DiffViewRow {
  type: 'add' | 'del' | 'ctx'
  fromLine: number | null
  toLine: number | null
  text: string
}

withDefaults(
  defineProps<{
    rows: DiffViewRow[]
    /** 左右端标签（如 本地/服务器、Revision A/B） */
    fromLabel?: string
    toLabel?: string
  }>(),
  { fromLabel: '原版本', toLabel: '新版本' },
)
</script>

<template>
  <div class="pe-diff">
    <div class="pe-diff__head">
      <span>{{ fromLabel }} → {{ toLabel }}</span>
      <span>+{{ rows.filter((row) => row.type === 'add').length }}</span>
      <span>-{{ rows.filter((row) => row.type === 'del').length }}</span>
    </div>
    <div class="pe-diff__body">
      <div
        v-for="(row, index) in rows"
        :key="index"
        class="pe-diff__row"
        :class="`pe-diff__row--${row.type}`"
      >
        <span class="pe-diff__lineno">{{ row.type === 'add' ? '' : (row.fromLine ?? '') }}</span>
        <span class="pe-diff__lineno">{{ row.type === 'del' ? '' : (row.toLine ?? '') }}</span>
        <span style="flex: 1">{{ row.text }}</span>
      </div>
    </div>
  </div>
</template>
