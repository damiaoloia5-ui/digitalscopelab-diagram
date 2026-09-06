<script setup lang="ts">
import { computed, ref } from 'vue'

import type { DiffViewRow } from './DiffView.vue'
import DiffView from './DiffView.vue'
import { diffLines } from '../authoring/diff'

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

const rows = computed<DiffViewRow[]>(() => {
  if (props.serverContent === null) return []
  return diffLines(props.localContent, props.serverContent).map((row) => ({
    type: row.type,
    fromLine: row.fromLine,
    toLine: row.toLine,
    text: row.text,
  }))
})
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

    <div v-if="showDiff" class="pe-banner__diff">
      <DiffView :rows="rows" from-label="本地" to-label="服务器" />
    </div>
  </div>
</template>
