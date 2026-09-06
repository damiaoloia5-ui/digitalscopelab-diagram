import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostDetail, BlogPostKind } from '@digitalscopelab/types'

import { getBlogPost, publishBlogPost, updateBlogPost } from '@/api/blog'

/**
 * 写作编辑器状态机（Authoring v1 Phase C 手动保存最小版）：
 * idle →（编辑）dirty →（Ctrl+S/保存）saving → saved | error（含 409 冲突）；
 * offline 为断网叠加态。Phase E 将接入 autosave 与 IndexedDB 保险箱。
 */

export type EditorStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'offline'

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

export function usePostEditor(postId: string, options: { onSessionExpired?: () => void } = {}) {
  const post = ref<BlogPostDetail | null>(null)
  const form = reactive<PostEditorForm>(emptyForm())

  const status = ref<EditorStatus>('idle')
  const savedAt = ref<Date | null>(null)
  const loadError = ref<string | null>(null)
  const saveError = ref<string | null>(null)
  /** 409 冲突时的服务器版本（来自 error.details.serverPost） */
  const conflict = ref<BlogPostDetail | null>(null)
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)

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

  const isDirty = computed(() => status.value === 'dirty' || status.value === 'offline')

  watch(
    () => ({ ...form }),
    () => {
      if (applying) return
      if (status.value === 'saving') return
      status.value = online.value ? 'dirty' : 'offline'
    },
    { deep: true },
  )

  function syncOnline(): void {
    online.value = typeof navigator === 'undefined' ? true : navigator.onLine
    if (
      !online.value &&
      (status.value === 'dirty' || status.value === 'saved' || status.value === 'idle')
    ) {
      status.value = 'offline'
    } else if (online.value && status.value === 'offline') {
      status.value = 'dirty'
    }
  }

  window.addEventListener('online', syncOnline)
  window.addEventListener('offline', syncOnline)
  onBeforeUnmount(() => {
    window.removeEventListener('online', syncOnline)
    window.removeEventListener('offline', syncOnline)
  })

  /** dirty 时拦截关闭/刷新（防丢稿；Phase E 接 autosave 后弱化） */
  function onBeforeUnload(event: BeforeUnloadEvent): void {
    if (isDirty.value) event.preventDefault()
  }
  window.addEventListener('beforeunload', onBeforeUnload)
  onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

  async function load(): Promise<void> {
    loadError.value = null
    try {
      applyPost(await getBlogPost(postId))
      status.value = 'idle'
    } catch (thrown) {
      if (thrown instanceof ApiClientError && thrown.status === 403) {
        options.onSessionExpired?.()
        return
      }
      loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
    }
  }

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
    status.value = 'saving'
    saveError.value = null
    conflict.value = null
    try {
      applyPost(await updateBlogPost(postId, buildInput(force)))
      status.value = 'saved'
      savedAt.value = new Date()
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
  }

  /** 发布（Publish Dialog Step 2 调用）；成功后刷新本地详情 */
  async function publish(): Promise<BlogPostDetail> {
    const detail = await publishBlogPost(postId)
    applyPost(detail)
    status.value = 'saved'
    savedAt.value = new Date()
    return detail
  }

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
    load,
    save,
    useServerVersion,
    publish,
  }
}

export type PostEditor = ReturnType<typeof usePostEditor>
