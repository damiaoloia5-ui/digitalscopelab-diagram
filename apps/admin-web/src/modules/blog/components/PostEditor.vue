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
import type { BlogPostDetail, BlogPostStatus } from '@digitalscopelab/types'
import { DsDialog } from '@digitalscopelab/ui'

import { listBlogSeries, listBlogTaxonomy, runBlogPublishPreflight } from '@/api/blog'
import type { BlogMediaItem } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'

import type { OutlineNode } from '../authoring/outline'
import { parseOutline } from '../authoring/outline'
import type { RichActionId, RichActionPayload } from '../authoring/rich-actions'
import type { RichSelectionState } from '../authoring/rich-selection'
import type { RichLossyFinding } from '../authoring/richtext'
import { detectRichModeLoss } from '../authoring/richtext'
import { computeStats } from '../authoring/stats'
import { formatClock } from '../authoring/time'
import type { PostEditorForm } from '../composables/usePostEditor'
import { usePostEditor } from '../composables/usePostEditor'
import { useBlogCommands } from '../composables/useBlogCommands'
import type { ToolbarActionId } from '../authoring/markdown-actions'

import '../styles/authoring.css'

import AiPanel, { type AiApplyField } from './AiPanel.vue'
import ConflictBanner from './ConflictBanner.vue'
import DraftRecoveryBanner from './DraftRecoveryBanner.vue'
import EditorPreview from './EditorPreview.vue'
import InspectorPanel from './InspectorPanel.vue'
import MediaPickerDialog from './MediaPickerDialog.vue'
import OutlinePanel from './OutlinePanel.vue'
import PublishDialog from './PublishDialog.vue'
import MarkdownToolbar from './MarkdownToolbar.vue'
import RevisionHistoryPanel from './RevisionHistoryPanel.vue'
import RichToolbar from './RichToolbar.vue'

/** CM6 / Tiptap 体积较大：两个编辑器内核均经动态 import 独立成 chunk */
const MarkdownEditor = defineAsyncComponent(() => import('./MarkdownEditor.vue'))
const RichTextEditor = defineAsyncComponent(() => import('./RichTextEditor.vue'))

/**
 * 写作工作台（Authoring v1 Phase C/D/E/F）：
 * 四档模式 Markdown（源码单栏）/ Rich（富文本单栏）/ Split（Markdown|Preview）/
 * Preview；Markdown 为唯一 Source of Truth，Rich 模式与 Markdown 模式共享
 * usePostEditor.content（两模式可无损互切，切换前做不可无损语法检测）。
 */

const props = defineProps<{ postId: string }>()

const router = useRouter()

type EditorMode = 'markdown' | 'rich' | 'split' | 'preview'
const MODES: Array<{ key: EditorMode; label: string }> = [
  { key: 'markdown', label: 'Markdown' },
  { key: 'rich', label: 'Rich' },
  { key: 'split', label: 'Split' },
  { key: 'preview', label: 'Preview' },
]

const mode = ref<EditorMode>('split')
const inspectorOpen = ref(true)
const outlineOpen = ref(false)

const editor = usePostEditor(props.postId, {
  onSessionExpired: () => void router.replace('/login'),
  getCursorOffset: () =>
    mode.value === 'rich'
      ? (richTextEditor.value?.getCursor() ?? 0)
      : (markdownEditor.value?.getCursor() ?? 0),
})
const { form, post, status, isDirty, savedAt, loadError, saveError, conflict, pendingDraft } =
  editor

/* ---------------- 组件引用 ---------------- */

interface EditorHandle {
  runAction: (id: ToolbarActionId) => boolean
  gotoLine: (line: number) => void
  gotoOffset: (offset: number) => void
  getCursor: () => number
  insertImageMarkdown: (url: string, alt: string) => void
  focus: () => void
}

interface RichEditorHandle {
  runAction: (id: RichActionId, payload?: RichActionPayload) => boolean
  insertImage: (url: string, alt: string) => void
  getCursor: () => number
  focus: () => void
}

interface PreviewHandle {
  refresh: () => void
  requestHeading: (text: string) => void
  scrollToRatio: (ratio: number | null) => void
}

const markdownEditor = ref<EditorHandle | null>(null)
const richTextEditor = ref<RichEditorHandle | null>(null)
const previewPane = ref<PreviewHandle | null>(null)
const titleEl = ref<HTMLTextAreaElement | null>(null)
const columnsEl = ref<HTMLElement | null>(null)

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
    case 'retrying':
      return { cls: 'pe-pill--saving', dot: true, text: '保存失败 · 重试中…' }
    case 'unsynced':
      return { cls: 'pe-pill--error', dot: true, text: '本地未同步' }
    case 'error':
      return { cls: 'pe-pill--error', dot: true, text: '保存失败' }
    case 'offline':
      return { cls: 'pe-pill--offline', dot: true, text: '离线 · 已存本地' }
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

function runAction(id: ToolbarActionId): void {
  if (id === 'image') {
    mediaPickerOpen.value = true
    return
  }
  markdownEditor.value?.runAction(id)
}

const richSelection = ref<RichSelectionState | null>(null)

function runRichAction(id: RichActionId, payload?: RichActionPayload): void {
  if (id === 'image') {
    mediaPickerOpen.value = true
    return
  }
  richTextEditor.value?.runAction(id, payload)
}

/* ---------------- 图片插入（媒体选择器，Phase G） ---------------- */

const mediaPickerOpen = ref(false)

function onMediaSelected(item: BlogMediaItem): void {
  const alt = item.alt ?? item.fileName
  if (mode.value === 'rich') {
    richTextEditor.value?.insertImage(item.url, alt)
  } else {
    markdownEditor.value?.insertImageMarkdown(item.url, alt)
  }
}

/* ---------------- AI 面板（Phase J） ---------------- */

const aiOpen = ref(false)

function applyAiSuggestion(field: AiApplyField, value: string | string[]): void {
  if (field === 'tags') {
    const existing = form.tagNames
      .split(/[,，]/)
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0)
    const incoming = Array.isArray(value) ? value : [value]
    const merged = [...new Set([...existing, ...incoming])]
    form.tagNames = merged.join(', ')
    return
  }
  setField(field, Array.isArray(value) ? value.join(', ') : value)
}

function jumpToOutline(node: OutlineNode): void {
  markdownEditor.value?.gotoLine(node.line)
  previewPane.value?.requestHeading(node.text)
}

function refreshPreview(): void {
  previewPane.value?.refresh()
}

/**
 * Split 滚动同步（v1.1 / Audit #7）：MarkdownEditor 滚动比例（节流 100ms）→
 * 预览 iframe 同比例跟随；仅 Split 模式生效（Focus/Preview 单栏无对侧可同步）。
 */
function onEditorScrollRatio(ratio: number | null): void {
  if (mode.value !== 'split') return
  previewPane.value?.scrollToRatio(ratio)
}

/* ---------------- 标题区（enter 不换行，自动增高） ---------------- */

function autosizeTitle(): void {
  const el = titleEl.value
  if (el === null) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

function focusActiveEditor(): void {
  if (mode.value === 'rich') richTextEditor.value?.focus()
  else markdownEditor.value?.focus()
}

function onTitleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    event.preventDefault()
    focusActiveEditor()
  }
}

watch(
  () => form.title,
  () => void nextTick(autosizeTitle),
)

/* ---------------- Split 拖拽（40/50/60 记忆） ---------------- */

const SPLIT_KEY = 'dsl-authoring:split-ratio'
const splitRatio = ref(loadSplitRatio())

function loadSplitRatio(): number {
  const saved = Number(window.localStorage.getItem(SPLIT_KEY))
  return [40, 50, 60].includes(saved) ? saved : 50
}

function persistSplitRatio(): void {
  window.localStorage.setItem(SPLIT_KEY, String(splitRatio.value))
}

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

/* ---------------- 模式切换（Rich 不可无损检测） ---------------- */

/** Rich 编辑器首次进入时才挂载（异步 chunk 懒加载），此后 v-show 保活 */
const richActivated = ref(false)
/** 会话内已确认过一次「仍要切换」→ 后续切换不再拦截 */
const richConfirmed = ref(false)
const lossyOpen = ref(false)
const lossyFindings = ref<RichLossyFinding[]>([])

function applyMode(next: EditorMode): void {
  mode.value = next
  if (next === 'rich') richActivated.value = true
}

function selectMode(next: EditorMode): void {
  if (next === 'rich' && mode.value !== 'rich' && !richConfirmed.value) {
    const findings = detectRichModeLoss(form.content)
    if (findings.length > 0) {
      lossyFindings.value = findings
      lossyOpen.value = true
      return
    }
  }
  applyMode(next)
}

function confirmRichSwitch(): void {
  richConfirmed.value = true
  lossyOpen.value = false
  applyMode('rich')
}

function toggleMode(next: EditorMode): void {
  applyMode(mode.value === next ? 'split' : next)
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
    toggleMode('markdown')
  }
}

/* ---------------- 导入中心协作（Phase I：sessionStorage 简单机制） ---------------- */

const IMPORT_INSERT_KEY = 'dsl-import-insert'
const LAST_POST_KEY = 'dsl-import-last-post'

/** 记录「当前打开文章」，供导入中心「插入光标处」定位 */
function trackLastOpenPost(): void {
  try {
    window.sessionStorage.setItem(
      LAST_POST_KEY,
      JSON.stringify({ id: props.postId, title: form.title.trim() || '无标题草稿' }),
    )
  } catch {
    // 隐私模式等 sessionStorage 不可用：静默降级（仅失去「插入到本文」入口）
  }
}

/** 消费导入中心投放的 markdown 片段：插入光标处（Rich 模式追加文末） */
function consumeImportInsert(): void {
  let payload: string | null = null
  try {
    payload = window.sessionStorage.getItem(IMPORT_INSERT_KEY)
    if (payload !== null) window.sessionStorage.removeItem(IMPORT_INSERT_KEY)
  } catch {
    return
  }
  if (payload === null || payload.length === 0) return

  const cursor =
    mode.value === 'rich'
      ? form.content.length
      : (markdownEditor.value?.getCursor() ?? form.content.length)
  const at = Math.min(Math.max(0, cursor), form.content.length)
  form.content = `${form.content.slice(0, at)}${at > 0 ? '\n\n' : ''}${payload}\n${form.content.slice(at)}`
  restoredNotice.value = `已插入导入内容（${payload.length.toLocaleString()} 字符），自动保存将随后生效。`
  if (noticeTimer !== null) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    restoredNotice.value = null
  }, 6000)
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  void editor.load().then(() => {
    trackLastOpenPost()
    consumeImportInsert()
  })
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

/* ---------------- 本地草稿恢复 ---------------- */

function onRestoreDraft(): void {
  const cursorOffset = editor.restoreDraft()
  void nextTick(() => {
    if (mode.value === 'rich') richTextEditor.value?.focus()
    else markdownEditor.value?.gotoOffset(cursorOffset)
  })
}

/* ---------------- Revision 历史 ---------------- */

const historyOpen = ref(false)
const restoredNotice = ref<string | null>(null)
let noticeTimer: ReturnType<typeof setTimeout> | null = null

function onRevisionRestored(detail: BlogPostDetail): void {
  editor.applyExternal(detail)
  restoredNotice.value =
    detail.status === 'PUBLISHED'
      ? '已恢复到草稿工作副本，线上内容未变。'
      : '已恢复该版本为工作副本。'
  if (noticeTimer !== null) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    restoredNotice.value = null
  }, 6000)
}

onBeforeUnmount(() => {
  if (noticeTimer !== null) clearTimeout(noticeTimer)
})

function back(): void {
  void router.push('/blog')
}

/* ---------------- 命令面板（Phase J）：编辑器上下文命令 ---------------- */

useBlogCommands()
registerCommands('blog-editor', [
  {
    id: 'editor-save',
    label: '保存草稿',
    group: '编辑',
    keywords: 'save 保存',
    shortcut: '⌘S',
    run: () => void editor.save(),
  },
  {
    id: 'editor-publish',
    label: '发布文章',
    group: '编辑',
    keywords: 'publish 发布',
    run: () => void openPublish(),
  },
  {
    id: 'editor-mode-markdown',
    label: '切换到 Markdown 模式',
    group: '编辑',
    keywords: 'mode markdown focus',
    shortcut: '⇧⌘F',
    run: () => applyMode('markdown'),
  },
  {
    id: 'editor-mode-rich',
    label: '切换到 Rich 模式',
    group: '编辑',
    keywords: 'mode rich 富文本',
    run: () => selectMode('rich'),
  },
  {
    id: 'editor-mode-split',
    label: '切换到 Split 模式',
    group: '编辑',
    keywords: 'mode split 分栏',
    run: () => applyMode('split'),
  },
  {
    id: 'editor-mode-preview',
    label: 'Toggle Preview',
    group: '编辑',
    keywords: 'preview 预览',
    shortcut: '⇧⌘P',
    run: () => toggleMode('preview'),
  },
  {
    id: 'editor-outline',
    label: '打开大纲',
    group: '编辑',
    keywords: 'outline 大纲',
    run: () => {
      if (mode.value === 'markdown') applyMode('split')
      outlineOpen.value = true
    },
  },
  {
    id: 'editor-insert-image',
    label: '插入图片（媒体库）',
    group: '编辑',
    keywords: 'image media 图片',
    run: () => {
      mediaPickerOpen.value = true
    },
  },
  {
    id: 'editor-ai',
    label: '打开 AI 面板（本地建议）',
    group: '编辑',
    keywords: 'ai assist 建议',
    run: () => {
      aiOpen.value = true
    },
  },
  {
    id: 'editor-open-media',
    label: '打开媒体库',
    group: '导航',
    keywords: 'media 媒体',
    run: () => void router.push('/blog/media'),
  },
  {
    id: 'editor-open-import',
    label: '打开导入中心',
    group: '导航',
    keywords: 'import 导入',
    run: () => void router.push('/blog/import'),
  },
])
</script>

<template>
  <div class="authoring pe-root" :class="`pe-root--${mode}`">
    <!-- Topbar h56（Focus/Markdown 单栏模式纯化：仅退出 Focus/保存/字数/Preview/Publish） -->
    <header class="pe-topbar">
      <button type="button" class="pe-topbar__back" @click="back">← 返回</button>

      <button
        v-if="mode === 'markdown'"
        type="button"
        class="au-mini-btn"
        title="退出 Focus 模式（Ctrl+Shift+F）"
        @click="applyMode('split')"
      >
        退出 Focus
      </button>
      <div v-else class="pe-mode" role="group" aria-label="编辑模式">
        <button
          v-for="entry in MODES"
          :key="entry.key"
          type="button"
          class="pe-mode__btn"
          :class="{ 'pe-mode__btn--active': mode === entry.key }"
          :title="`${entry.label} 模式`"
          @click="selectMode(entry.key)"
        >
          {{ entry.label }}
        </button>
      </div>

      <span class="pe-pill" :class="pill.cls" :title="saveError ?? undefined">
        <span v-if="pill.dot" class="pe-pill__dot"></span>
        {{ pill.text }}
      </span>

      <span class="pe-topbar__spacer"></span>

      <span v-if="mode === 'markdown'" class="au-meta">
        {{ stats.totalChars.toLocaleString() }} 字 · {{ stats.readingMinutes }} 分钟
      </span>

      <button
        v-if="mode === 'markdown'"
        type="button"
        class="au-mini-btn"
        :disabled="form.content.length === 0"
        title="切换到 Preview（Ctrl+Shift+P）"
        @click="toggleMode('preview')"
      >
        Preview
      </button>

      <button
        v-if="mode === 'split' || mode === 'preview'"
        type="button"
        class="au-mini-btn"
        :disabled="form.content.length === 0"
        @click="refreshPreview"
      >
        刷新预览
      </button>

      <button
        v-if="mode !== 'markdown'"
        type="button"
        class="au-mini-btn"
        @click="inspectorOpen = !inspectorOpen"
      >
        Inspector
      </button>

      <button
        v-if="mode !== 'markdown'"
        type="button"
        class="au-mini-btn"
        title="插入图片（媒体库 / 上传）"
        @click="mediaPickerOpen = true"
      >
        ▣ 图片
      </button>

      <button v-if="mode !== 'markdown'" type="button" class="au-mini-btn" @click="aiOpen = true">
        AI
      </button>

      <button
        v-if="mode !== 'markdown'"
        type="button"
        class="au-mini-btn"
        @click="historyOpen = true"
      >
        历史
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

    <!-- 本地草稿恢复横幅 -->
    <DraftRecoveryBanner
      v-if="pendingDraft !== null && post !== null"
      :draft="pendingDraft"
      :server-content="post.content"
      @restore="onRestoreDraft"
      @discard="editor.discardDraft"
    />

    <!-- Revision 恢复提示 -->
    <div v-if="restoredNotice !== null" class="pe-banner pe-banner--draft" role="status">
      <span class="pe-banner__text pe-banner__text--draft">{{ restoredNotice }}</span>
    </div>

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
          <RichToolbar v-if="mode === 'rich'" :active="richSelection" @action="runRichAction" />

          <!-- 四态主体：v-if 首挂 + v-show 保持各编辑器实例与预览 iframe 跨模式存活 -->
          <div ref="columnsEl" class="pe-columns" :class="`pe-columns--${mode}`">
            <div
              v-show="mode === 'split' || mode === 'markdown'"
              class="pe-editorcol"
              :style="mode === 'split' ? { width: `${splitRatio}%` } : undefined"
            >
              <MarkdownEditor
                ref="markdownEditor"
                v-model="form.content"
                @scroll-ratio="onEditorScrollRatio"
              />
            </div>

            <div
              v-show="mode === 'split'"
              class="pe-divider"
              title="拖动调整比例（双击循环 40/50/60）"
              @mousedown="startDrag"
              @dblclick="cycleRatio"
            ></div>

            <div v-show="mode === 'split' || mode === 'preview'" class="pe-previewcol">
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

            <!-- Rich 独立全宽单栏（首次进入才挂载 Tiptap chunk） -->
            <div v-if="richActivated" v-show="mode === 'rich'" class="pe-richcol">
              <RichTextEditor
                ref="richTextEditor"
                v-model="form.content"
                @selection="richSelection = $event"
              />
            </div>
          </div>
        </div>

        <!-- Inspector 320 -->
        <InspectorPanel
          v-if="inspectorOpen && mode !== 'markdown'"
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
          <span
            >Ctrl+S 保存 · Ctrl+Shift+P 预览 · Ctrl+Shift+F Markdown · Ctrl+F 查找 · Ctrl+K 命令面板
            · Enter 续行列表/引用 · ``` 补全代码块</span
          >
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

    <!-- Rich 不可无损切换提示 -->
    <DsDialog
      :open="lossyOpen"
      title="切换到 Rich Text 模式？"
      :width="460"
      @close="lossyOpen = false"
    >
      <div class="lossy-dialog">
        <p class="ins-hint">此内容包含 Rich Text 模式可能无法完整保留的语法：</p>
        <ul class="lossy-dialog__list">
          <li v-for="finding in lossyFindings" :key="finding.id">
            <span class="lossy-dialog__label">{{ finding.label }} × {{ finding.count }}</span>
            <code class="lossy-dialog__sample">{{ finding.sample }}</code>
          </li>
        </ul>
        <p class="ins-hint">
          切换后这些语法会以纯文本形式保留（发布渲染不受影响），但在 Rich 模式中不可结构化编辑。
        </p>
        <div class="pub-actions">
          <button type="button" class="au-mini-btn" @click="lossyOpen = false">
            留在 Markdown 模式
          </button>
          <button type="button" class="au-mini-btn au-mini-btn--primary" @click="confirmRichSwitch">
            仍要切换
          </button>
        </div>
      </div>
    </DsDialog>

    <!-- 发布对话框 -->
    <PublishDialog
      :open="publishOpen"
      :post-id="postId"
      :slug-candidate="form.slug"
      :post="post"
      @close="publishOpen = false"
      @published="() => void editor.load()"
    />

    <!-- Revision 历史抽屉 -->
    <RevisionHistoryPanel
      :open="historyOpen"
      :post-id="postId"
      @close="historyOpen = false"
      @restored="onRevisionRestored"
    />

    <!-- 媒体选择器（插入图片） -->
    <MediaPickerDialog
      :open="mediaPickerOpen"
      @close="mediaPickerOpen = false"
      @selected="onMediaSelected"
    />

    <!-- AI 面板（本地建议） -->
    <AiPanel
      :open="aiOpen"
      :title="form.title"
      :content="form.content"
      :locale="form.locale"
      @close="aiOpen = false"
      @apply="applyAiSuggestion"
    />
  </div>
</template>
