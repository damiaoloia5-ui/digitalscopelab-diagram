<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostKind, BlogPostListItem, BlogSeriesItem } from '@digitalscopelab/types'
import { DsButton, DsInput } from '@digitalscopelab/ui'

import { createBlogPost, listBlogPosts, updateBlogPost } from '@/api/blog'
import { createBlogSeries, listBlogSeries } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'
import AdminLayout from '@/layouts/AdminLayout.vue'

import { renderTemplate } from '../authoring/templates'
import { formatRelativeTime } from '../authoring/time'
import { useBlogCommands } from '../composables/useBlogCommands'
import '../styles/authoring.css'

/**
 * Series Workspace（Blog Authoring v1 Phase H 重写）：
 * - 系列卡片：进度条 n/m + 最近更新 + 章节展开；
 * - 章节列表拖拽排序（乐观重排 → 逐项 PATCH 差集，服务端无批量端点）+ 状态点；
 * - [添加现有文章]（未入系列文章选择器）/ [创建下一章]（预填 series+order+模板）。
 */

const router = useRouter()
useBlogCommands()

const series = ref<BlogSeriesItem[]>([])
const loading = ref(true)
const actionError = ref<string | null>(null)
const notice = ref<string | null>(null)

const expandedSlug = ref<string | null>(null)
const creating = ref(false)
const creatingForm = ref({ title: '', slug: '', total: '' })

let noticeTimer: ReturnType<typeof setTimeout> | null = null

function showNotice(text: string): void {
  notice.value = text
  if (noticeTimer !== null) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = null
  }, 5000)
}

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const data = await listBlogSeries()
    series.value = data.items
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  registerCommands('blog-series-page', [
    {
      id: 'series-reload',
      label: '刷新系列',
      group: '系列',
      keywords: 'reload refresh 系列',
      run: () => void load(),
    },
    {
      id: 'series-create',
      label: '创建新系列',
      group: '系列',
      keywords: 'create new series 系列',
      run: () => {
        creating.value = true
        void router.push('/blog/series')
      },
    },
  ])
})

async function create(): Promise<void> {
  const title = creatingForm.value.title.trim()
  if (title.length === 0) {
    actionError.value = '系列标题不能为空'
    return
  }
  creating.value = true
  actionError.value = null
  try {
    await createBlogSeries({
      title,
      slug: creatingForm.value.slug.trim().length > 0 ? creatingForm.value.slug.trim() : undefined,
      total: creatingForm.value.total.trim().length > 0 ? Number(creatingForm.value.total) : 0,
    })
    creatingForm.value = { title: '', slug: '', total: '' }
    showNotice('系列已创建')
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creating.value = false
  }
}

function toggleExpand(slug: string): void {
  expandedSlug.value = expandedSlug.value === slug ? null : slug
}

function seriesPercent(entry: BlogSeriesItem): number {
  const total = entry.total > 0 ? entry.total : (entry.chapters?.length ?? 0)
  if (total <= 0) return 0
  return Math.min(100, Math.round((entry.publishedCount / total) * 100))
}

/* ---------------- 章节拖拽排序（乐观 + 差集 PATCH） ---------------- */

const dragSlug = ref<string | null>(null)
const dragPostId = ref<string | null>(null)
const reordering = ref(false)

function onChapterDragStart(slug: string, postId: string, event: DragEvent): void {
  dragSlug.value = slug
  dragPostId.value = postId
  if (event.dataTransfer !== null) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', postId)
  }
}

function onChapterDragOver(event: DragEvent): void {
  if (dragPostId.value !== null) event.preventDefault()
}

function onChapterDrop(entry: BlogSeriesItem, targetPostId: string, event: DragEvent): void {
  event.preventDefault()
  const postId = dragPostId.value
  dragPostId.value = null
  dragSlug.value = null
  if (postId === null || postId === targetPostId) return

  const chapters = [...(entry.chapters ?? [])]
  const from = chapters.findIndex((chapter) => chapter.postId === postId)
  const to = chapters.findIndex((chapter) => chapter.postId === targetPostId)
  if (from < 0 || to < 0) return

  // 先记录原始 order（乐观重排会覆盖 entry.chapters），供差集计算
  const original = new Map(chapters.map((chapter) => [chapter.postId, chapter.order]))

  const [moved] = chapters.splice(from, 1)
  if (moved !== undefined) chapters.splice(to, 0, moved)

  // 乐观重排：1..n 连续编号
  const reordered = chapters.map((chapter, index) => ({ ...chapter, order: index + 1 }))
  entry.chapters = reordered
  void persistReorder(entry, reordered, original)
}

/** 只提交 order 发生变化的章节（服务端无批量端点 → 逐项 PATCH） */
async function persistReorder(
  entry: BlogSeriesItem,
  reordered: NonNullable<BlogSeriesItem['chapters']>,
  original: Map<string, number>,
): Promise<void> {
  const changed = reordered.filter((chapter) => original.get(chapter.postId) !== chapter.order)
  if (changed.length === 0) return

  reordering.value = true
  actionError.value = null
  try {
    for (const chapter of changed) {
      await updateBlogPost(chapter.postId, { seriesSlug: entry.slug, seriesOrder: chapter.order })
    }
    showNotice(`已更新 ${changed.length} 章的顺序`)
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '排序保存失败（已还原）'
    await load()
  } finally {
    reordering.value = false
  }
}

/* ---------------- 添加现有文章 ---------------- */

const addDialog = ref<null | { slug: string; title: string }>(null)
const addLoading = ref(false)
const addSearch = ref('')
const candidates = ref<BlogPostListItem[]>([])
const addingId = ref<string | null>(null)

const filteredCandidates = computed(() => {
  const q = addSearch.value.trim().toLowerCase()
  if (q.length === 0) return candidates.value
  return candidates.value.filter(
    (post) => post.title.toLowerCase().includes(q) || post.slug.toLowerCase().includes(q),
  )
})

async function openAddDialog(entry: { slug: string; title: string }): Promise<void> {
  addDialog.value = { slug: entry.slug, title: entry.title }
  addSearch.value = ''
  addLoading.value = true
  actionError.value = null
  try {
    const inSeries = new Set(
      series.value.flatMap((item) => (item.chapters ?? []).map((c) => c.postId)),
    )
    const collected: BlogPostListItem[] = []
    let page = 1
    for (;;) {
      const data = await listBlogPosts({ page, pageSize: 50 })
      collected.push(...data.items.filter((post) => !inSeries.has(post.id)))
      if (collected.length >= data.total || page >= 20) break
      page += 1
    }
    candidates.value = collected
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '文章列表加载失败'
  } finally {
    addLoading.value = false
  }
}

async function addPost(post: BlogPostListItem): Promise<void> {
  const dialog = addDialog.value
  if (dialog === null) return
  const entry = series.value.find((item) => item.slug === dialog.slug)
  if (entry === undefined) return
  const nextOrder = Math.max(0, ...(entry.chapters ?? []).map((chapter) => chapter.order)) + 1

  addingId.value = post.id
  actionError.value = null
  try {
    await updateBlogPost(post.id, { seriesSlug: entry.slug, seriesOrder: nextOrder })
    showNotice(`「${post.title}」已加入系列（#${nextOrder}）`)
    addDialog.value = null
    expandedSlug.value = entry.slug
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '添加失败'
  } finally {
    addingId.value = null
  }
}

/* ---------------- 创建下一章 ---------------- */

const creatingNext = ref(false)

async function createNextChapter(entry: BlogSeriesItem): Promise<void> {
  const nextOrder = Math.max(0, ...(entry.chapters ?? []).map((chapter) => chapter.order)) + 1
  creatingNext.value = true
  actionError.value = null
  try {
    const created = await createBlogPost({
      title: `无标题草稿（${entry.title} #${nextOrder}）`,
      kind: 'ARTICLE' satisfies BlogPostKind,
      seriesSlug: entry.slug,
      seriesOrder: nextOrder,
      content: renderTemplate('series-entry', {
        seriesTitle: entry.title,
        seriesOrder: nextOrder,
      }),
    })
    void router.push(`/blog/posts/${created.id}`)
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creatingNext.value = false
  }
}

const STATUS_DOT: Record<string, string> = {
  DRAFT: 'au-dot--draft',
  PUBLISHED: 'au-dot--published',
  SCHEDULED: 'au-dot--scheduled',
  ARCHIVED: 'au-dot--archived',
}

const STATUS_TEXT: Record<string, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  SCHEDULED: '定时',
  ARCHIVED: '归档',
}
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 系列</template>

    <div class="authoring">
      <div class="au-page">
        <div class="au-head">
          <div>
            <h2 class="au-head__title">系列工作台</h2>
            <p class="au-head__sub">章节拖拽排序 · 添加现有文章 · 创建下一章（自动预填骨架）</p>
          </div>
        </div>

        <p v-if="actionError !== null" class="pe-error" role="alert">{{ actionError }}</p>
        <div v-if="notice !== null" class="pe-banner pe-banner--draft" role="status">
          <span class="pe-banner__text pe-banner__text--draft">{{ notice }}</span>
        </div>
        <div v-if="loading" class="au-cw-empty">加载中…</div>
        <div v-else-if="series.length === 0" class="au-cw-empty">
          <span>还没有系列 —— 系列让长内容有了骨架。</span>
        </div>

        <section v-else class="au-section">
          <p class="au-section-label">series workspace</p>
          <div class="sw-list">
            <article v-for="entry in series" :key="entry.id" class="sw-card">
              <button type="button" class="sw-card__head" @click="toggleExpand(entry.slug)">
                <span class="sw-card__title">{{ entry.title }}</span>
                <code class="sw-card__slug">{{ entry.slug }}</code>
                <span class="au-meta">
                  {{ entry.publishedCount }}/{{
                    entry.total > 0 ? entry.total : (entry.chapters?.length ?? 0)
                  }}
                  · 更新于 {{ formatRelativeTime(entry.updatedAt) }}
                </span>
                <span style="flex: 1"></span>
                <span class="au-meta">{{ expandedSlug === entry.slug ? '收起 ▲' : '展开 ▼' }}</span>
              </button>

              <div class="sw-card__bar">
                <div class="sw-card__fill" :style="{ width: `${seriesPercent(entry)}%` }"></div>
              </div>

              <div v-if="expandedSlug === entry.slug" class="sw-card__body">
                <p v-if="reordering" class="ins-hint">排序保存中…</p>
                <p v-if="(entry.chapters ?? []).length === 0" class="ins-hint">
                  还没有章节 —— 添加现有文章或创建下一章。
                </p>
                <ul v-else class="sw-chapters" @dragover="onChapterDragOver">
                  <li
                    v-for="chapter in entry.chapters ?? []"
                    :key="chapter.postId"
                    class="sw-chapter"
                    draggable="true"
                    @dragstart="onChapterDragStart(entry.slug, chapter.postId, $event)"
                    @drop="onChapterDrop(entry, chapter.postId, $event)"
                    @dragover="onChapterDragOver"
                  >
                    <span class="sw-chapter__handle" title="拖拽排序">⋮⋮</span>
                    <span class="au-meta sw-chapter__order">#{{ chapter.order }}</span>
                    <span
                      class="au-dot"
                      :class="STATUS_DOT[chapter.status] ?? 'au-dot--draft'"
                    ></span>
                    <RouterLink :to="`/blog/posts/${chapter.postId}`" class="sw-chapter__title">
                      {{ chapter.title }}
                    </RouterLink>
                    <span class="au-meta">{{ STATUS_TEXT[chapter.status] ?? chapter.status }}</span>
                  </li>
                </ul>

                <div class="sw-card__actions">
                  <button
                    type="button"
                    class="au-mini-btn"
                    :disabled="addLoading"
                    @click="openAddDialog(entry)"
                  >
                    添加现有文章
                  </button>
                  <button
                    type="button"
                    class="au-mini-btn au-mini-btn--primary"
                    :disabled="creatingNext"
                    @click="createNextChapter(entry)"
                  >
                    {{ creatingNext ? '创建中…' : '创建下一章' }}
                  </button>
                </div>
              </div>
            </article>
          </div>
        </section>

        <!-- 创建系列 -->
        <section class="au-section">
          <p class="au-section-label">new series</p>
          <div class="sw-create">
            <DsInput v-model="creatingForm.title" label="新系列标题" :maxlength="200" />
            <DsInput
              v-model="creatingForm.slug"
              label="slug（留空则由标题推导）"
              :maxlength="200"
            />
            <DsInput v-model="creatingForm.total" label="计划总集数（可选）" :maxlength="3" />
            <DsButton :disabled="creating" @click="create">
              {{ creating ? '创建中…' : '创建系列' }}
            </DsButton>
          </div>
        </section>
      </div>
    </div>

    <!-- 添加现有文章选择器 -->
    <div
      v-if="addDialog !== null"
      class="imp-picker-mask"
      @click="addDialog = null"
      @keydown.esc="addDialog = null"
    ></div>
    <div v-if="addDialog !== null" class="imp-picker" role="dialog" aria-modal="true">
      <header class="imp-picker__head">
        <span class="au-section-label">add post to「{{ addDialog.title }}」</span>
        <button type="button" class="au-mini-btn" @click="addDialog = null">取消</button>
      </header>
      <input
        v-model="addSearch"
        class="mpk__search"
        type="search"
        placeholder="搜索标题 / slug…"
        maxlength="80"
      />
      <p v-if="addLoading" class="ins-hint">加载文章列表中…</p>
      <p v-else-if="filteredCandidates.length === 0" class="ins-hint">
        没有可添加的文章（其余文章均已入系列）。
      </p>
      <ul v-else class="sw-candidates">
        <li v-for="post in filteredCandidates" :key="post.id" class="sw-candidate">
          <span class="au-dot" :class="STATUS_DOT[post.status] ?? 'au-dot--draft'"></span>
          <span class="sw-candidate__title">{{ post.title }}</span>
          <code class="au-meta">{{ post.slug }}</code>
          <button
            type="button"
            class="au-mini-btn"
            :disabled="addingId !== null"
            @click="addPost(post)"
          >
            {{ addingId === post.id ? '添加中…' : '添加' }}
          </button>
        </li>
      </ul>
    </div>
  </AdminLayout>
</template>
