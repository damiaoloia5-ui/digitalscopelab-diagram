import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostDetail, BlogPostKind } from '@digitalscopelab/types'

import { getBlogPost, publishBlogPost, updateBlogPost } from '@/api/blog'

import type { LocalDraft } from '../authoring/local-draft'
import {
  deleteLocalDraft,
  isLocalNewer,
  loadLocalDraft,
  saveLocalDraft,
} from '../authoring/local-draft'

/**
 * 写作编辑器状态机（Authoring v1 Phase C 手动保存 + Phase E autosave）：
 * - 手动：idle →（编辑）dirty →（Ctrl+S）saving → saved | error（含 409 冲突）；
 * - autosave：变化停止 3s 后自动 PATCH（乐观锁）；失败非 409 → retrying
 *   指数退避重试 3 次（1s/2s/4s），耗尽 → unsynced（本地草稿兜底）；
 * - 本地保险箱：内容/标题变化 800ms 防抖写 IndexedDB；保存成功后清除；
 *   loadPost 后 isLocalNewer → pendingDraft（恢复横幅）；
 * - offline 为断网叠加态：只落本地，online 事件自动重试同步。
 */

export type EditorStatus =
  'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'offline' | 'unsynced' | 'retrying'

export interface PostEditorForm {
  title: string
  slug: string
  kind: BlogPostKind
  locale: string
  description: string
  content: string
  categoryName: string
  tagNames: string
  seriesSlug: string
  seriesOrder: string
  featured: boolean
  pinned: boolean
  version: string
  milestone: string
  releaseUrl: string
  seoTitle: string
  seoDescription: string
}

function emptyForm(): PostEditorForm {
  return {
    title: '',
    slug: '',
    kind: 'ARTICLE',
    locale: 'zh-CN',
    description: '',
    content: '',
    categoryName: '',
    tagNames: '',
    seriesSlug: '',
    seriesOrder: '',
    featured: false,
    pinned: false,
    version: '',
    milestone: '',
    releaseUrl: '',
    seoTitle: '',
    seoDescription: '',
  }
}

/** 本地草稿防抖（ms） */
const DRAFT_DEBOUNCE_MS = 800
/** 变化停止后自动 PATCH 延迟（ms） */
const AUTOSAVE_DELAY_MS = 3000
/** autosave 失败重试上限与指数退避基数（1s/2s/4s） */
const AUTOSAVE_RETRY_MAX = 3
const AUTOSAVE_RETRY_DELAYS_MS = [1000, 2000, 4000]

export function usePostEditor(
  postId: string,
  options: { onSessionExpired?: () => void; getCursorOffset?: () => number } = {},
) {
  const post = ref<BlogPostDetail | null>(null)
  const form = reactive<PostEditorForm>(emptyForm())

  const status = ref<EditorStatus>('idle')
  const savedAt = ref<Date | null>(null)
  const loadError = ref<string | null>(null)
  const saveError = ref<string | null>(null)
  /** 409 冲突时的服务器版本（来自 error.details.serverPost） */
  const conflict = ref<BlogPostDetail | null>(null)
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
  /** loadPost 后检测到的未同步本地草稿（恢复横幅） */
  const pendingDraft = ref<LocalDraft | null>(null)

  /** applyPost 期间挂起 dirty 监听，避免服务端数据回填触发「未保存」 */
  let applying = false

  function applyPost(data: BlogPostDetail): void {
    applying = true
    post.value = data
    form.title = data.title
    form.slug = data.slug
    form.kind = data.kind
    form.locale = data.locale
    form.description = data.description ?? ''
    form.content = data.content
    form.categoryName = data.category?.name ?? ''
    form.tagNames = data.tags.join(', ')
    form.seriesSlug = data.seriesSlug ?? ''
    form.seriesOrder = data.seriesOrder === null ? '' : String(data.seriesOrder)
    form.featured = data.featured
    form.pinned = data.pinned
    form.version = data.version ?? ''
    form.milestone = data.milestone ?? ''
    form.releaseUrl = data.releaseUrl ?? ''
    form.seoTitle = data.seoTitle ?? ''
    form.seoDescription = data.seoDescription ?? ''
    void Promise.resolve().then(() => {
      applying = false
    })
  }

  const isDirty = computed(
    () =>
      status.value === 'dirty' ||
      status.value === 'offline' ||
      status.value === 'retrying' ||
      status.value === 'unsynced',
  )

  /* ---------------- 本地草稿（IndexedDB 保险箱） ---------------- */

  let draftTimer: ReturnType<typeof setTimeout> | null = null
  let draftSeq = 0

  function scheduleDraftSave(): void {
    if (draftTimer !== null) clearTimeout(draftTimer)
    draftTimer = setTimeout(() => {
      draftTimer = null
      if (post.value === null) return
      draftSeq += 1
      void saveLocalDraft({
        postId,
        title: form.title,
        content: form.content,
        cursorOffset: options.getCursorOffset?.() ?? 0,
        seq: draftSeq,
      }).catch(() => {
        // IndexedDB 不可用（隐私模式等）：本地保险降级，不影响编辑
      })
    }, DRAFT_DEBOUNCE_MS)
  }

  /* ---------------- autosave（变化停止 3s → PATCH） ---------------- */

  let autosaveTimer: ReturnType<typeof setTimeout> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let autosaveAttempt = 0

  function formSnapshot(): string {
    return JSON.stringify(form)
  }

  function cancelAutosaveTimers(): void {
    if (autosaveTimer !== null) clearTimeout(autosaveTimer)
    if (retryTimer !== null) clearTimeout(retryTimer)
    autosaveTimer = null
    retryTimer = null
  }

  function scheduleAutosave(delay = AUTOSAVE_DELAY_MS): void {
    if (autosaveTimer !== null) clearTimeout(autosaveTimer)
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null
      void runAutosave()
    }, delay)
  }

  async function runAutosave(): Promise<void> {
    if (retryTimer !== null) return // 已在退避等待中
    if (!isDirty.value) return
    if (status.value === 'saving') {
      scheduleAutosave()
      return
    }
    if (!online.value) {
      status.value = 'offline'
      return
    }
    const ok = await save(false)
    // save 内部已处理 409/成功；此处仅善后非冲突失败的重试
    if (!ok && conflict.value === null && status.value === 'error') {
      if (autosaveAttempt < AUTOSAVE_RETRY_MAX) {
        const delay = AUTOSAVE_RETRY_DELAYS_MS[autosaveAttempt] ?? 4000
        autosaveAttempt += 1
        status.value = 'retrying'
        retryTimer = setTimeout(() => {
          retryTimer = null
          void runAutosave()
        }, delay)
        return
      }
      // 重试耗尽：本地草稿仍在，等待手动 ⌘S / 网络恢复
      status.value = 'unsynced'
    }
  }

  watch(
    () => ({ ...form }),
    () => {
      if (applying) return
      if (status.value !== 'saving' && status.value !== 'retrying') {
        status.value = online.value ? 'dirty' : 'offline'
      }
      if (autosaveAttempt > 0) autosaveAttempt = 0
      scheduleDraftSave()
      scheduleAutosave()
    },
    { deep: true },
  )

  /* ---------------- 在线状态 ---------------- */

  function syncOnline(): void {
    online.value = typeof navigator === 'undefined' ? true : navigator.onLine
    if (
      !online.value &&
      (status.value === 'dirty' ||
        status.value === 'saved' ||
        status.value === 'idle' ||
        status.value === 'retrying' ||
        status.value === 'unsynced')
    ) {
      status.value = 'offline'
    } else if (online.value && (status.value === 'offline' || status.value === 'unsynced')) {
      // 恢复在线：有未同步修改（离线编辑/重试耗尽）→ 重置退避并立即安排同步
      status.value = 'dirty'
      autosaveAttempt = 0
      scheduleAutosave(800)
    }
  }

  window.addEventListener('online', syncOnline)
  window.addEventListener('offline', syncOnline)
  onBeforeUnmount(() => {
    window.removeEventListener('online', syncOnline)
    window.removeEventListener('offline', syncOnline)
  })

  /** dirty 时拦截关闭/刷新（autosave 兜底下仍保留最后防线） */
  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (isDirty.value) event.preventDefault()
  }
  window.addEventListener('beforeunload', onBeforeUnload)
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

  /* ---------------- 加载 + 本地草稿恢复检测 ---------------- */

  async function load(): Promise<void> {
    loadError.value = null
    try {
      const detail = await getBlogPost(postId)
      applyPost(detail)
      status.value = 'idle'
      await detectPendingDraft()
    } catch (thrown) {
      if (thrown instanceof ApiClientError && thrown.status === 403) {
        options.onSessionExpired?.()
        return
      }
      loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
    }
  }

  async function detectPendingDraft(): Promise<void> {
    pendingDraft.value = null
    try {
      const draft = await loadLocalDraft(postId)
      if (isLocalNewer(draft, post.value?.updatedAt ?? null)) {
        pendingDraft.value = draft
      }
    } catch {
      // IndexedDB 不可用时跳过恢复检测
    }
  }

  /** 恢复本地草稿：覆盖表单并继续编辑（返回光标位置供编辑器跳转） */
  function restoreDraft(): number {
    const draft = pendingDraft.value
    if (draft === null) return 0
    applying = true
    form.title = draft.title
    form.content = draft.content
    pendingDraft.value = null
    status.value = online.value ? 'dirty' : 'offline'
    void Promise.resolve().then(() => {
      applying = false
    })
    scheduleDraftSave()
    scheduleAutosave()
    return draft.cursorOffset
  }

  /** 放弃本地草稿 */
  function discardDraft(): void {
    pendingDraft.value = null
    void deleteLocalDraft(postId).catch(() => {})
  }

  /* ---------------- 保存（手动 ⌘S 与 autosave 共用） ---------------- */

  function buildInput(force: boolean) {
    const input = {
      title: form.title,
      slug: form.slug,
      kind: form.kind,
      locale: form.locale,
      description: form.description.length > 0 ? form.description : null,
      content: form.content,
      categoryName: form.categoryName.trim().length > 0 ? form.categoryName.trim() : null,
      tagNames:
        form.tagNames.length > 0
          ? form.tagNames
              .split(/[,，]/)
              .map((tag) => tag.trim())
              .filter((tag) => tag.length > 0)
          : [],
      seriesSlug: form.seriesSlug.trim().length > 0 ? form.seriesSlug.trim() : null,
      seriesOrder: form.seriesOrder.trim().length > 0 ? Number(form.seriesOrder) : null,
      featured: form.featured,
      pinned: form.pinned,
      version: form.version.trim().length > 0 ? form.version.trim() : null,
      milestone: form.milestone.trim().length > 0 ? form.milestone.trim() : null,
      releaseUrl: form.releaseUrl.trim().length > 0 ? form.releaseUrl.trim() : null,
      seoTitle: form.seoTitle.trim().length > 0 ? form.seoTitle.trim() : null,
      seoDescription: form.seoDescription.trim().length > 0 ? form.seoDescription.trim() : null,
    }
    // 乐观锁：非强制保存携带客户端持有的 updatedAt；409 时服务端回传 serverPost
    if (!force && post.value !== null) {
      return { ...input, expectedUpdatedAt: post.value.updatedAt }
    }
    return input
  }

  /**
   * 手动保存。force = true 用于冲突后「保留本地」（跳过乐观锁直接覆盖）。
   */
  async function save(force = false): Promise<boolean> {
    if (status.value === 'saving') return false
    cancelAutosaveTimers()
    autosaveAttempt = 0
    const snapshotAtStart = formSnapshot()
    status.value = 'saving'
    saveError.value = null
    conflict.value = null
    try {
      applyPost(await updateBlogPost(postId, buildInput(force)))
      status.value = 'saved'
      savedAt.value = new Date()
      // 服务器已持有最新内容 → 本地保险箱清空
      void deleteLocalDraft(postId).catch(() => {})
      if (formSnapshot() !== snapshotAtStart) {
        // 保存期间用户继续输入：回到 dirty 并续排 autosave
        status.value = 'dirty'
        scheduleDraftSave()
        scheduleAutosave()
      }
      return true
    } catch (thrown) {
      if (thrown instanceof ApiClientError && thrown.status === 409) {
        const details = thrown.details as { serverPost?: BlogPostDetail } | undefined
        conflict.value = details?.serverPost ?? null
        saveError.value = thrown.message
      } else {
        saveError.value = thrown instanceof ApiClientError ? thrown.message : '保存失败'
      }
      status.value = 'error'
      return false
    }
  }

  /** 冲突处置：使用服务器版本（重载表单，丢弃本地修改） */
  function useServerVersion(): void {
    if (conflict.value === null) return
    applyPost(conflict.value)
    conflict.value = null
    saveError.value = null
    status.value = 'idle'
    // 采用服务器版本后本地草稿已无意义
    void deleteLocalDraft(postId).catch(() => {})
  }

  /** 外部内容整表替换（Revision 恢复回填）：不产生 dirty */
  function applyExternal(data: BlogPostDetail): void {
    applyPost(data)
    status.value = 'idle'
    void deleteLocalDraft(postId).catch(() => {})
  }

  /** 发布（Publish Dialog Step 2 调用）；成功后刷新本地详情 */
  async function publish(): Promise<BlogPostDetail> {
    const detail = await publishBlogPost(postId)
    applyPost(detail)
    status.value = 'saved'
    savedAt.value = new Date()
    return detail
  }

  onBeforeUnmount(() => {
    if (draftTimer !== null) clearTimeout(draftTimer)
    cancelAutosaveTimers()
  })

  return {
    post,
    form,
    status,
    isDirty,
    savedAt,
    loadError,
    saveError,
    conflict,
    online,
    pendingDraft,
    load,
    save,
    useServerVersion,
    restoreDraft,
    discardDraft,
    applyExternal,
    publish,
  }
}

export type PostEditor = ReturnType<typeof usePostEditor>
