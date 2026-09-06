<script setup lang="ts">
import { computed, ref } from 'vue'

import type { LocalDraft } from '../authoring/local-draft'
import type { DiffViewRow } from './DiffView.vue'
import DiffView from './DiffView.vue'
import { diffLines } from '../authoring/diff'

/**
 * 本地草稿恢复横幅（Phase E autosave + IndexedDB 保险箱）：
 * loadPost 后检测到未同步本地草稿（isLocalNewer）时展示
 * [恢复]（覆盖表单继续编辑）[比较]（本地 vs 服务器 diff）[放弃]（删除本地草稿）。
 */

const props = defineProps<{ draft: LocalDraft; serverContent: string }>()

const emit = defineEmits<{ restore: []; discard: [] }>()

const showDiff = ref(false)

const draftTime = computed(() =>
  new Date(props.draft.localUpdatedAt).toLocaleString('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'medium',
  }),
)

const rows = computed<DiffViewRow[]>(() =>
  diffLines(props.draft.content, props.serverContent).map((row) => ({
    type: row.type,
    fromLine: row.fromLine,
    toLine: row.toLine,
    text: row.text,
  })),
)
</script>

<template>
  <div class="pe-banner pe-banner--draft" role="status">
    <span class="pe-banner__text pe-banner__text--draft">检测到未同步的本地草稿</span>
    <span class="ins-hint">本地保存于 {{ draftTime }}（可能来自一次未完成或离线的编辑会话）</span>

    <div class="pe-banner__actions">
      <button type="button" class="au-mini-btn" @click="showDiff = !showDiff">
        {{ showDiff ? '收起差异' : '比较' }}
      </button>
      <button type="button" class="au-mini-btn au-mini-btn--primary" @click="emit('restore')">
        恢复
      </button>
      <button type="button" class="au-mini-btn" @click="emit('discard')">放弃</button>
    </div>

    <div v-if="showDiff" class="pe-banner__diff">
      <DiffView :rows="rows" from-label="本地草稿" to-label="服务器" />
    </div>
  </div>
</template>
