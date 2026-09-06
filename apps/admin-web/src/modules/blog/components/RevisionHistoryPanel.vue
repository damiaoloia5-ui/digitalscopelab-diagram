<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostDetail } from '@digitalscopelab/types'

import type { RevisionDiffData, RevisionListItem } from '@/api/blog'
import { diffBlogPostRevisions, listBlogPostRevisions, restoreBlogPostRevision } from '@/api/blog'

import type { DiffViewRow } from './DiffView.vue'
import DiffView from './DiffView.vue'

/**
 * Revision 历史抽屉（Phase E）：
 * - 列表：note 徽标（autosave/manual/publish-snapshot/restore）+ 时间 + 字数 + 预览；
 * - 点选两项（旧→新）自动拉取服务端 diff（DiffView 共享渲染）；
 * - [恢复此版本] → POST restore → emit restored（表单回填为草稿工作副本）。
 */

const props = defineProps<{ open: boolean; postId: string }>()
const emit = defineEmits<{ close: []; restored: [detail: BlogPostDetail] }>()

const items = ref<RevisionListItem[]>([])
const loading = ref(false)
const errorMessage = ref<string | null>(null)
/** 已选中的 revision id（最多两个；第一个为 from、第二个为 to） */
const selected = ref<string[]>([])
const diff = ref<RevisionDiffData | null>(null)
const diffLoading = ref(false)
const restoringId = ref<string | null>(null)

const NOTE_META: Record<string, { label: string; cls: string }> = {
  autosave: { label: 'autosave', cls: 'rev-note--autosave' },
  manual: { label: 'manual', cls: 'rev-note--manual' },
  'publish-snapshot': { label: 'publish-snapshot', cls: 'rev-note--publish' },
  restore: { label: 'restore', cls: 'rev-note--restore' },
}

function noteMeta(note: string): { label: string; cls: string } {
  return NOTE_META[note] ?? { label: note, cls: '' }
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'medium' })
}

const diffRows = computed<DiffViewRow[]>(() =>
  (diff.value?.diff ?? []).map((row) => ({
    type: row.type,
    fromLine: row.fromLine,
    toLine: row.toLine,
    text: row.text,
  })),
)

async function load(): Promise<void> {
  loading.value = true
  errorMessage.value = null
  selected.value = []
  diff.value = null
  try {
    const data = await listBlogPostRevisions(props.postId)
    items.value = data.items
  } catch (thrown) {
    errorMessage.value = thrown instanceof ApiClientError ? thrown.message : '历史加载失败'
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) void load()
  },
)

/** 点选：未满两项追加；已满两项重置为新起点；再点已选项取消选中 */
function toggleSelect(id: string): void {
  const index = selected.value.indexOf(id)
  if (index >= 0) {
    selected.value.splice(index, 1)
    diff.value = null
    return
  }
  if (selected.value.length >= 2) {
    selected.value = [id]
    diff.value = null
    return
  }
  selected.value.push(id)
  // 保证 selected[0]=from（旧）、selected[1]=to（新）：列表按时间 desc（索引大 = 旧）
  const order = items.value.map((item) => item.id)
  selected.value.sort((a, b) => order.indexOf(b) - order.indexOf(a))
  if (selected.value.length === 2) void loadDiff()
}

async function loadDiff(): Promise<void> {
  const [from, to] = selected.value
  if (from === undefined || to === undefined || props.postId.length === 0) return
  diffLoading.value = true
  try {
    diff.value = await diffBlogPostRevisions(props.postId, from, to)
  } catch (thrown) {
    errorMessage.value = thrown instanceof ApiClientError ? thrown.message : 'diff 加载失败'
    diff.value = null
  } finally {
    diffLoading.value = false
  }
}

async function restore(revisionId: string): Promise<void> {
  restoringId.value = revisionId
  errorMessage.value = null
  try {
    const detail = await restoreBlogPostRevision(props.postId, revisionId)
    emit('restored', detail)
    await load()
  } catch (thrown) {
    errorMessage.value = thrown instanceof ApiClientError ? thrown.message : '恢复失败'
  } finally {
    restoringId.value = null
  }
}
</script>

<template>
  <div v-if="open" class="rev-mask" @click="emit('close')"></div>
  <aside v-if="open" class="rev-drawer" aria-label="Revision 历史">
    <header class="rev-drawer__head">
      <span class="au-section-label">history</span>
      <button type="button" class="au-mini-btn" @click="emit('close')">关闭</button>
    </header>

    <p class="rev-drawer__hint ins-hint">
      点击任意两个版本对比差异（旧 → 新）；「恢复」会将其写回草稿工作副本，不改变线上发布状态。
    </p>

    <p v-if="errorMessage !== null" class="pe-error">{{ errorMessage }}</p>
    <p v-else-if="loading" class="ins-hint">加载中…</p>
    <p v-else-if="items.length === 0" class="ins-hint">暂无历史快照（保存/发布后自动累积）。</p>

    <div v-else class="rev-list">
      <div
        v-for="item in items"
        :key="item.id"
        class="rev-item"
        :class="{ 'rev-item--selected': selected.includes(item.id) }"
      >
        <button type="button" class="rev-item__main" @click="toggleSelect(item.id)">
          <span class="rev-item__row1">
            <span class="rev-note" :class="noteMeta(item.note).cls">{{
              noteMeta(item.note).label
            }}</span>
            <span class="au-meta">{{ formatTime(item.createdAt) }}</span>
            <span class="au-meta">{{ item.contentLength.toLocaleString() }} 字</span>
            <span v-if="selected[0] === item.id" class="au-chip">from</span>
            <span v-if="selected[1] === item.id" class="au-chip">to</span>
          </span>
          <span class="rev-item__preview">{{ item.contentHead }}</span>
        </button>
        <button
          type="button"
          class="au-mini-btn rev-item__restore"
          :disabled="restoringId !== null"
          @click="restore(item.id)"
        >
          {{ restoringId === item.id ? '恢复中…' : '恢复此版本' }}
        </button>
      </div>
    </div>

    <div v-if="diffLoading" class="rev-diff">diff 加载中…</div>
    <div v-else-if="diff !== null" class="rev-diff">
      <DiffView
        :rows="diffRows"
        :from-label="`${diff.from.note} · ${formatTime(diff.from.createdAt)}`"
        :to-label="`${diff.to.note} · ${formatTime(diff.to.createdAt)}`"
      />
    </div>
    <p v-else-if="selected.length === 1" class="ins-hint">
      再点一个版本即可对比（当前已选 1 项）。
    </p>
  </aside>
</template>
