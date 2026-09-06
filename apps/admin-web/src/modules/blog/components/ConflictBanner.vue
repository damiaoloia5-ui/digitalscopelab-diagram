<script setup lang="ts">
import { computed, ref } from 'vue'

import { diffLines, diffStats } from '../authoring/diff'

/**
 * 保存冲突横幅（409 乐观锁）：
 * [查看差异]（本地 vs error.details.serverPost.content 行级 diff）
 * [保留本地]（不带乐观锁强制覆盖重存）[使用服务器版本]（重载表单）。
 */

const props = defineProps<{
  message: string
  localContent: string
  serverContent: string | null
}>()

const emit = defineEmits<{ 'use-local': []; 'use-server': [] }>()

const showDiff = ref(false)

const rows = computed(() => {
  if (props.serverContent === null) return []
  return diffLines(props.localContent, props.serverContent)
})

const stats = computed(() => diffStats(rows.value))
</script>

<template>
  <div class="pe-banner" role="alert">
    <span class="pe-banner__text">检测到更新冲突</span>
    <span class="ins-hint">{{ message }}（本文已在其他会话被修改）</span>

    <div class="pe-banner__actions">
      <button type="button" class="au-mini-btn" @click="showDiff = !showDiff">
        {{ showDiff ? '收起差异' : '查看差异' }}
      </button>
      <button type="button" class="au-mini-btn au-mini-btn--primary" @click="emit('use-local')">
        保留本地
      </button>
      <button type="button" class="au-mini-btn" @click="emit('use-server')">使用服务器版本</button>
    </div>

    <div v-if="showDiff" class="pe-diff" style="flex-basis: 100%">
      <div class="pe-diff__head">
        <span>本地（左） → 服务器（右）</span>
        <span>+{{ stats.added }}</span>
        <span>-{{ stats.deleted }}</span>
      </div>
      <div class="pe-diff__body">
        <div
          v-for="(row, index) in rows"
          :key="index"
          class="pe-diff__row"
          :class="`pe-diff__row--${row.type}`"
        >
          <span class="pe-diff__lineno">{{ row.type === 'add' ? '' : row.fromLine }}</span>
          <span class="pe-diff__lineno">{{ row.type === 'del' ? '' : row.toLine }}</span>
          <span style="flex: 1">{{ row.text }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
