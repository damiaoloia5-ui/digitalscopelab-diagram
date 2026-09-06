<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostStatus } from '@digitalscopelab/types'

import { listBlogSeries, listBlogTaxonomy, runBlogPublishPreflight } from '@/api/blog'

import type { OutlineNode } from '../authoring/outline'
import { parseOutline } from '../authoring/outline'
import { computeStats } from '../authoring/stats'
import { formatClock } from '../authoring/time'
import type { PostEditorForm } from '../composables/usePostEditor'
import { usePostEditor } from '../composables/usePostEditor'
import type { ToolbarActionId } from '../authoring/markdown-actions'

import '../styles/authoring.css'

import ConflictBanner from './ConflictBanner.vue'
import EditorPreview from './EditorPreview.vue'
import InspectorPanel from './InspectorPanel.vue'
import OutlinePanel from './OutlinePanel.vue'
import PublishDialog from './PublishDialog.vue'
import MarkdownToolbar from './MarkdownToolbar.vue'

/** CM6 体积较大：编辑器内核经动态 import 独立成 chunk */
const MarkdownEditor = defineAsyncComponent(() => import('./MarkdownEditor.vue'))

/**
 * 写作工作台（Authoring v1 Phase C+D）：
 * Split（默认）/ Focus（⌘⇧F）/ Preview（⌘⇧P）三态布局 + Markdown 源码编辑，
 * Rich Text 模式为 Phase F 预留（modes 列表已留扩展位）。
 */

const props = defineProps<{ postId: string }>()

const router = useRouter()

const editor = usePostEditor(props.postId, {
  onSessionExpired: () => void router.replace('/login'),
})
const { form, post, status, isDirty, savedAt, loadError, saveError, conflict } = editor

type EditorMode = 'split' | 'focus' | 'preview'
const MODES: Array<{ key: EditorMode; label: string }> = [
  { key: 'split', label: 'Split' },
  { key: 'focus', label: 'Focus' },
  { key: 'preview', label: 'Preview' },
]

const mode = ref<EditorMode>('split')
const inspectorOpen = ref(true)
const outlineOpen = ref(false)

const SPLIT_KEY = 'dsl-authoring:split-ratio'
const splitRatio = ref(loadSplitRatio())

function loadSplitRatio(): number {
  const saved = Number(window.localStorage.getItem(SPLIT_KEY))
  return [40, 50, 60].includes(saved) ? saved : 50
}

function persistSplitRatio(): void {
  window.localStorage.setItem(SPLIT_KEY, String(splitRatio.value))
}

/* ---------------- 派生数据 ---------------- */

const stats = computed(() => computeStats(form.content))
const outline = computed(() => parseOutline(form.content))

const STATUS_LABEL: Record<BlogPostStatus, string> = {
  DRAFT: '草稿',
  SCHEDULED: '定时',
  PUBLISHED: '已发布',
  ARCHIVED: '归档',
}

const pill = computed(() => {
  switch (status.value) {
    case 'dirty':
      return { cls: 'pe-pill--dirty', dot: true, text: '未保存' }
    case 'saving':
      return { cls: 'pe-pill--saving', dot: true, text: '保存中…' }
    case 'saved':
      return {
        cls: '',
        dot: true,
        text: `已保存 ${formatClock(savedAt.value ?? new Date())}`,
      }
    case 'error':
      return { cls: 'pe-pill--error', dot: true, text: '保存失败' }
    case 'offline':
      return { cls: 'pe-pill--offline', dot: true, text: '离线未保存' }
    default:
      return { cls: '', dot: false, text: '就绪' }
  }
})

const previewMeta = computed(() => [
  post.value === null ? '' : STATUS_LABEL[post.value.status],
  form.locale,
  `${stats.value.totalChars} 字`,
  `约 ${stats.value.readingMinutes} 分钟`,
])

/* ---------------- 组件引用 ---------------- */

interface EditorHandle {
  runAction: (id: ToolbarActionId) => boolean
  gotoLine: (line: number) => void
  focus: () => void
}

interface PreviewHandle {
  refresh: () => void
  requestHeading: (text: string) => void
}

const markdownEditor = ref<EditorHandle | null>(null)
const previewPane = ref<PreviewHandle | null>(null)
const titleEl = ref<HTMLTextAreaElement | null>(null)
const columnsEl = ref<HTMLElement | null>(null)

function runAction(id: ToolbarActionId): void {
  markdownEditor.value?.runAction(id)
}

function jumpToOutline(node: OutlineNode): void {
  markdownEditor.value?.gotoLine(node.line)
  previewPane.value?.requestHeading(node.text)
}

function refreshPreview(): void {
  previewPane.value?.refresh()
}

/* ---------------- 标题区（enter 不换行，自动增高） ---------------- */

function autosizeTitle(): void {
  const el = titleEl.value
  if (el === null) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

function onTitleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    event.preventDefault()
    markdownEditor.value?.focus()
  }
}

watch(
  () => form.title,
  () => void nextTick(autosizeTitle),
)

/* ---------------- Split 拖拽（40/50/60 记忆） ---------------- */

let dragging = false

function onDragMove(event: MouseEvent): void {
  const bounds = columnsEl.value?.getBoundingClientRect()
  if (bounds === undefined || !dragging) return
  const percent = ((event.clientX - bounds.left) / bounds.width) * 100
  splitRatio.value = Math.min(80, Math.max(20, Math.round(percent)))
}

function snapAndPersist(): void {
  const nearest = [40, 50, 60].reduce((best, candidate) =>
    Math.abs(candidate - splitRatio.value) < Math.abs(best - splitRatio.value) ? candidate : best,
  )
  splitRatio.value = nearest
  persistSplitRatio()
}

function onDragEnd(): void {
  if (!dragging) return
  dragging = false
  document.body.style.cursor = ''
  window.removeEventListener('mousemove', onDragMove)
  window.removeEventListener('mouseup', onDragEnd)
  snapAndPersist()
}

function startDrag(): void {
  dragging = true
  document.body.style.cursor = 'col-resize'
  window.addEventListener('mousemove', onDragMove)
  window.addEventListener('mouseup', onDragEnd)
}

function cycleRatio(): void {
  const order = [40, 50, 60]
  const index = order.indexOf(splitRatio.value)
  splitRatio.value = order[(index + 1) % order.length] ?? 50
  persistSplitRatio()
}

onBeforeUnmount(onDragEnd)

/* ---------------- 模式切换与快捷键 ---------------- */

function toggleMode(next: EditorMode): void {
  mode.value = mode.value === next ? 'split' : next
}

function onKeydown(event: KeyboardEvent): void {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return
  const key = event.key.toLowerCase()
  if (key === 's' && !event.shiftKey) {
    event.preventDefault()
    void editor.save()
  } else if (key === 'p' && event.shiftKey) {
    event.preventDefault()
    toggleMode('preview')
  } else if (key === 'f' && event.shiftKey) {
    event.preventDefault()
    toggleMode('focus')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void editor.load()
  void loadSideData()
  void nextTick(autosizeTitle)
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

/* ---------------- 侧栏数据（系列/分类/标签） ---------------- */

const seriesOptions = ref<Array<{ slug: string; title: string }>>([])
const categoryOptions = ref<string[]>([])
const tagOptions = ref<string[]>([])

async function loadSideData(): Promise<void> {
  try {
    const [seriesData, taxonomyData] = await Promise.all([listBlogSeries(), listBlogTaxonomy()])
    seriesOptions.value = seriesData.items.map((entry) => ({
      slug: entry.slug,
      title: entry.title,
    }))
    categoryOptions.value = taxonomyData.categories.map((entry) => entry.name)
    tagOptions.value = taxonomyData.tags.map((entry) => entry.name)
  } catch {
    // 侧栏选项加载失败不阻断写作（Inspector 手输仍可保存）
  }
}

/* ---------------- slug 实时唯一性 ---------------- */

const slugCheck = ref<{ state: 'unknown' | 'checking' | 'ok' | 'bad'; hint: string | null }>({
  state: 'unknown',
  hint: null,
})

let slugTimer: ReturnType<typeof setTimeout> | null = null
let slugSequence = 0

watch(
  () => form.slug,
  (slug) => {
    if (slugTimer !== null) clearTimeout(slugTimer)
    const trimmed = slug.trim()
    if (trimmed.length === 0 || trimmed === post.value?.slug) {
      slugCheck.value = { state: 'unknown', hint: null }
      return
    }
    slugCheck.value = { state: 'checking', hint: null }
    const current = ++slugSequence
    slugTimer = setTimeout(async () => {
      slugTimer = null
      try {
        const data = await runBlogPublishPreflight(props.postId, trimmed)
        if (current !== slugSequence) return
        const check = data.checks.find((item) => item.id === 'slug')
        slugCheck.value =
          check !== undefined && check.severity === 'ok'
            ? { state: 'ok', hint: check.detail }
            : { state: 'bad', hint: check?.detail ?? 'slug 不可用' }
      } catch (thrown) {
        if (current !== slugSequence) return
        slugCheck.value = {
          state: 'unknown',
          hint: thrown instanceof ApiClientError ? thrown.message : null,
        }
      }
    }, 600)
  },
)

/* ---------------- Inspector 字段回写 ---------------- */

function setField(key: keyof PostEditorForm, value: string | boolean): void {
  ;(form as unknown as Record<string, string | boolean>)[key] = value
}

/* ---------------- 发布 ---------------- */

const publishOpen = ref(false)

async function openPublish(): Promise<void> {
  // 预检读的是已保存版本：先落盘当前修改（失败则展示冲突/错误，不进入发布）
  if (isDirty.value) {
    const saved = await editor.save()
    if (!saved) return
  }
  publishOpen.value = true
}

/* ---------------- 冲突处置 ---------------- */

async function keepLocal(): Promise<void> {
  await editor.save(true)
}

function useServer(): void {
  editor.useServerVersion()
}

function back(): void {
  void router.push('/blog')
}
</script>

<template>
  <div class="authoring pe-root" :class="`pe-root--${mode}`">
    <!-- Topbar h56 -->
    <header class="pe-topbar">
      <button type="button" class="pe-topbar__back" @click="back">← 返回</button>

      <div class="pe-mode" role="group" aria-label="编辑模式">
        <button
          v-for="entry in MODES"
          :key="entry.key"
          type="button"
          class="pe-mode__btn"
          :class="{ 'pe-mode__btn--active': mode === entry.key }"
          :title="`${entry.label} 模式`"
          @click="mode = entry.key"
        >
          {{ entry.label }}
        </button>
      </div>

      <span class="pe-pill" :class="pill.cls" :title="saveError ?? undefined">
        <span v-if="pill.dot" class="pe-pill__dot"></span>
        {{ pill.text }}
      </span>

      <span class="pe-topbar__spacer"></span>

      <span v-if="mode === 'focus'" class="au-meta">
        {{ stats.totalChars.toLocaleString() }} 字 · {{ stats.readingMinutes }} 分钟
      </span>

      <button
        v-if="mode !== 'focus'"
        type="button"
        class="au-mini-btn"
        :disabled="form.content.length === 0"
        @click="refreshPreview"
      >
        刷新预览
      </button>

      <button
        v-if="mode !== 'focus'"
        type="button"
        class="au-mini-btn"
        @click="inspectorOpen = !inspectorOpen"
      >
        Inspector
      </button>

      <button
        type="button"
        class="au-mini-btn au-mini-btn--primary"
        :disabled="post !== null && post.status === 'PUBLISHED'"
        @click="openPublish"
      >
        {{ post !== null && post.status === 'PUBLISHED' ? '已发布' : 'Publish' }}
      </button>
    </header>

    <!-- 409 冲突横幅 -->
    <ConflictBanner
      v-if="conflict !== null"
      :message="saveError ?? '服务器存在更新版本'"
      :local-content="form.content"
      :server-content="conflict.content"
      @use-local="keepLocal"
      @use-server="useServer"
    />

    <!-- 加载/错误态 -->
    <div v-if="post === null" class="pe-state">
      <template v-if="loadError !== null">
        <span class="pe-error">{{ loadError }}</span>
      </template>
      <template v-else>加载中…</template>
    </div>

    <template v-else>
      <!-- 主体 -->
      <div class="pe-body">
        <OutlinePanel
          v-if="mode === 'split' && outlineOpen"
          :outline="outline"
          @select="jumpToOutline"
        />

        <div class="pe-workspace">
          <!-- 可编辑大标题（enter 不换行） -->
          <div v-if="mode !== 'preview'" class="pe-titlewrap">
            <textarea
              ref="titleEl"
              v-model="form.title"
              class="pe-title"
              rows="1"
              maxlength="200"
              placeholder="无标题草稿"
              @keydown="onTitleKeydown"
              @input="autosizeTitle"
            ></textarea>
          </div>

          <MarkdownToolbar v-if="mode === 'split'" @action="runAction" />

          <!-- 三态主体：v-show 保持 CM 实例与预览 iframe 跨模式存活 -->
          <div ref="columnsEl" class="pe-columns" :class="`pe-columns--${mode}`">
            <div
              v-show="mode !== 'preview'"
              class="pe-editorcol"
              :style="mode === 'split' ? { width: `${splitRatio}%` } : undefined"
            >
              <MarkdownEditor ref="markdownEditor" v-model="form.content" />
            </div>

            <div
              v-show="mode === 'split'"
              class="pe-divider"
              title="拖动调整比例（双击循环 40/50/60）"
              @mousedown="startDrag"
              @dblclick="cycleRatio"
            ></div>

            <div v-show="mode !== 'focus'" class="pe-previewcol">
              <EditorPreview
                ref="previewPane"
                :post-id="postId"
                :content="form.content"
                :locale="form.locale"
                :variant="mode === 'preview' ? 'full' : 'split'"
                :title="form.title"
                :meta-items="mode === 'preview' ? previewMeta : undefined"
              />
            </div>
          </div>
        </div>

        <!-- Inspector 320 -->
        <InspectorPanel
          v-if="inspectorOpen && mode !== 'focus'"
          :form="form"
          :status="post.status"
          :updated-at="post.updatedAt"
          :published-at="post.publishedAt"
          :slug-state="slugCheck.state"
          :slug-hint="slugCheck.hint"
          :series-options="seriesOptions"
          :category-options="categoryOptions"
          :tag-options="tagOptions"
          @field="setField"
        />
      </div>

      <!-- 状态栏 h32 -->
      <footer class="pe-statusbar">
        <span class="pe-statusbar__stats">
          <span>{{ stats.totalChars.toLocaleString() }} 字</span>
          <span>{{ stats.readingMinutes }} 分钟</span>
          <span>{{ stats.paragraphs }} 段</span>
          <span>{{ stats.codeBlocks }} 代码块</span>
          <span>{{ stats.headings }} 标题</span>
        </span>
        <span>{{ pill.text }}</span>
        <span class="pe-statusbar__hint">
          <span>Ctrl+S 保存 · Ctrl+Shift+P 预览 · Ctrl+Shift+F 专注 · Ctrl+F 查找</span>
          <button
            v-if="mode === 'split'"
            type="button"
            class="pe-statusbar__toggle"
            :class="{ 'pe-statusbar__toggle--active': outlineOpen }"
            @click="outlineOpen = !outlineOpen"
          >
            大纲
          </button>
        </span>
      </footer>
    </template>

    <!-- 发布对话框 -->
    <PublishDialog
      :open="publishOpen"
      :post-id="postId"
      :slug-candidate="form.slug"
      :post="post"
      @close="publishOpen = false"
      @published="() => void editor.load()"
    />
  </div>
</template>
