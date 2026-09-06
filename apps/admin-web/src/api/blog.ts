import { ApiClientError } from '@digitalscopelab/api-client'
import type {
  BlogCategoryItem,
  BlogOverviewData,
  BlogPostDetail,
  BlogPostKind,
  BlogPostListItem,
  BlogPostStatus,
  BlogSeriesChapterItem,
  BlogSeriesItem,
  BlogTagItem,
} from '@digitalscopelab/types'

import { publicConfig } from '@/config'

import { api } from '.'

/** Blog CMS 产品模块数据访问层（/api/v1/admin/blog/*） */

export function getBlogOverview(): Promise<BlogOverviewData> {
  return api.get<BlogOverviewData>('/api/v1/admin/blog/overview')
}

export interface BlogPostListQuery {
  page: number
  pageSize: number
  status?: BlogPostStatus
  kind?: BlogPostKind
  locale?: string
  q?: string
}

export function listBlogPosts(query: BlogPostListQuery): Promise<{
  items: BlogPostListItem[]
  total: number
}> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  })
  if (query.status !== undefined) params.set('status', query.status)
  if (query.kind !== undefined) params.set('kind', query.kind)
  if (query.locale !== undefined && query.locale.length > 0) params.set('locale', query.locale)
  if (query.q !== undefined && query.q.length > 0) params.set('q', query.q)
  return api.get<{ items: BlogPostListItem[]; total: number }>(
    `/api/v1/admin/blog/posts?${params.toString()}`,
  )
}

export function getBlogPost(id: string): Promise<BlogPostDetail> {
  return api.get<BlogPostDetail>(`/api/v1/admin/blog/posts/${id}`)
}

export interface BlogPostSaveInput {
  title?: string
  slug?: string
  kind?: BlogPostKind
  locale?: string
  description?: string | null
  content?: string
  categoryName?: string | null
  tagNames?: string[]
  seriesSlug?: string | null
  seriesOrder?: number | null
  featured?: boolean
  pinned?: boolean
  version?: string | null
  milestone?: string | null
  releaseUrl?: string | null
  seoTitle?: string | null
  seoDescription?: string | null
  /** 乐观锁：客户端持有的 updatedAt（ISO）；不一致时服务端 409 并回传 serverPost */
  expectedUpdatedAt?: string
}

export function createBlogPost(input: BlogPostSaveInput): Promise<BlogPostDetail> {
  return api.post<BlogPostDetail>('/api/v1/admin/blog/posts', input)
}

export function updateBlogPost(id: string, input: BlogPostSaveInput): Promise<BlogPostDetail> {
  return api.patch<BlogPostDetail>(`/api/v1/admin/blog/posts/${id}`, input)
}

/** 发布响应：文章详情 + webhook 状态（'webhook 200' / 'skipped' / 'webhook error…'） */
export type BlogPostPublishResult = BlogPostDetail & { webhook: string }

export function publishBlogPost(id: string): Promise<BlogPostPublishResult> {
  return api.post<BlogPostPublishResult>(`/api/v1/admin/blog/posts/${id}/publish`)
}

export function unpublishBlogPost(id: string): Promise<BlogPostDetail> {
  return api.post<BlogPostDetail>(`/api/v1/admin/blog/posts/${id}/unpublish`)
}

/** Phase 8F：真实管线预览（经 Blog remark/rehype 渲染，api-server 代理） */
export interface BlogPreviewData {
  html: string
  toc: unknown
  readingMinutes: number
  hasMath: boolean
  hasMermaid: boolean
}

export function previewBlogPost(id: string): Promise<BlogPreviewData> {
  return api.get<BlogPreviewData>(`/api/v1/admin/blog/posts/${id}/preview`)
}

export function listBlogSeries(): Promise<{ items: BlogSeriesItem[] }> {
  return api.get<{ items: BlogSeriesItem[] }>('/api/v1/admin/blog/series')
}

export function createBlogSeries(input: {
  title: string
  slug?: string
  description?: string | null
  total?: number
}): Promise<{ items: BlogSeriesItem[] }> {
  return api.post<{ items: BlogSeriesItem[] }>('/api/v1/admin/blog/series', input)
}

export function updateBlogSeries(
  id: string,
  input: { title?: string; description?: string | null; total?: number },
): Promise<{ items: BlogSeriesItem[] }> {
  return api.patch<{ items: BlogSeriesItem[] }>(`/api/v1/admin/blog/series/${id}`, input)
}

export function listBlogTaxonomy(): Promise<{
  categories: BlogCategoryItem[]
  tags: BlogTagItem[]
}> {
  return api.get<{ categories: BlogCategoryItem[]; tags: BlogTagItem[] }>(
    '/api/v1/admin/blog/taxonomy',
  )
}

export function updateBlogTaxonomy(
  kind: 'category' | 'tag',
  id: string,
  input: { name?: string; description?: string | null; order?: number },
): Promise<{ categories: BlogCategoryItem[]; tags: BlogTagItem[] }> {
  return api.patch<{ categories: BlogCategoryItem[]; tags: BlogTagItem[] }>(
    `/api/v1/admin/blog/taxonomy/${kind}/${id}`,
    input,
  )
}

/* ---------------- Blog Authoring v1（写作工作台 Phase B+） ---------------- */

/** Dashboard 聚合：继续写作（最近 Draft） */
export interface ContinueWritingItem {
  id: string
  title: string
  kind: BlogPostKind
  locale: string
  updatedAt: string
  /** 内容字符数（服务端按 content.length 估算） */
  wordCount: number
  editAt: string | null
  status: string
}

export interface RecentPublishedItem {
  id: string
  title: string
  slug: string
  publishedAt: string | null
  updatedAt: string
}

export interface SeriesWritingOrder {
  order: number
  title: string
  id: string
}

export interface SeriesProgressItem {
  slug: string
  title: string
  total: number
  publishedCount: number
  publishedOrders: number[]
  /** 下一篇 = max(已占用 order)+1（「接着写」入口用；v1.1 语义修正） */
  nextSequentialOrder: number
  /** 1..max 中未占用的 order（缺失章节，补缺入口用） */
  missingOrders: number[]
  writingOrders: SeriesWritingOrder[]
}

export interface DraftHealthData {
  stale: number
  missingSeo: number
  unpublished: number
}

/** 本周写作统计（周一 00:00 起算） */
export interface WeeklyStatsData {
  postsStarted: number
  postsPublished: number
  wordsWritten: number
}

export interface BlogDashboardData {
  continueWriting: ContinueWritingItem[]
  recentPublished: RecentPublishedItem[]
  seriesProgress: SeriesProgressItem[]
  draftHealth: DraftHealthData
  weeklyStats: WeeklyStatsData
}

/** GET /dashboard：写作工作台首页聚合 */
export function getBlogDashboard(): Promise<BlogDashboardData> {
  return api.get<BlogDashboardData>('/api/v1/admin/blog/dashboard')
}

/** 服务端 slug 建议（与本地 suggestSlugs 同口径，含可用性标记） */
export interface ServerSlugSuggestion {
  slug: string
  available: boolean
  source: 'pinyin' | 'en' | 'fallback'
}

export function suggestServerSlugs(
  title: string,
  locale: string,
): Promise<{
  suggestions: ServerSlugSuggestion[]
}> {
  const params = new URLSearchParams({ title, locale })
  return api.get<{ suggestions: ServerSlugSuggestion[] }>(
    `/api/v1/admin/blog/slug-suggest?${params.toString()}`,
  )
}

/** 未保存内容真实管线预览（POST body 走 Blog remark/rehype 渲染） */
export function previewBlogPostBody(id: string, content: string): Promise<BlogPreviewData> {
  return api.post<BlogPreviewData>(`/api/v1/admin/blog/posts/${id}/preview/body`, { content })
}

export interface PreflightCheck {
  id: string
  label: string
  severity: 'error' | 'warning' | 'ok'
  detail: string
}

/** 发布预检（只读）；candidateSlug 用于改 slug 时先行查重 */
export function runBlogPublishPreflight(
  id: string,
  slug?: string,
): Promise<{ checks: PreflightCheck[] }> {
  return api.post<{ checks: PreflightCheck[] }>(`/api/v1/admin/blog/posts/${id}/preflight`, {
    slug,
  })
}

/* ---------------- Revision 历史（Phase E 预留客户端方法） ---------------- */

export interface RevisionListItem {
  id: string
  note: string
  createdAt: string
  contentLength: number
  contentHead: string
}

export interface RevisionDetail {
  id: string
  note: string
  createdAt: string
  content: string
}

export interface RevisionDiffEnd {
  id: string
  note: string
  createdAt: string
  contentLength: number
}

export interface RevisionDiffLine {
  type: 'add' | 'del' | 'ctx'
  fromLine: number | null
  toLine: number | null
  text: string
}

export interface RevisionDiffData {
  from: RevisionDiffEnd
  to: RevisionDiffEnd
  diff: RevisionDiffLine[]
}

export function listBlogPostRevisions(id: string): Promise<{ items: RevisionListItem[] }> {
  return api.get<{ items: RevisionListItem[] }>(`/api/v1/admin/blog/posts/${id}/revisions`)
}

export function getBlogPostRevision(id: string, revisionId: string): Promise<RevisionDetail> {
  return api.get<RevisionDetail>(`/api/v1/admin/blog/posts/${id}/revisions/${revisionId}`)
}

/** 恢复 Revision 为草稿工作副本（不改线上发布状态），返回最新文章详情 */
export function restoreBlogPostRevision(id: string, revisionId: string): Promise<BlogPostDetail> {
  return api.post<BlogPostDetail>(`/api/v1/admin/blog/posts/${id}/revisions/${revisionId}/restore`)
}

export function diffBlogPostRevisions(
  id: string,
  from: string,
  to: string,
): Promise<RevisionDiffData> {
  const params = new URLSearchParams({ from, to })
  return api.get<RevisionDiffData>(
    `/api/v1/admin/blog/posts/${id}/revisions/diff?${params.toString()}`,
  )
}

/* ---------------- Media 媒体库（Phase G） ---------------- */

export interface BlogMediaItem {
  id: string
  fileName: string
  url: string
  mimeType: string
  width: number | null
  height: number | null
  size: number
  alt: string | null
  caption: string | null
  refCount: number
  createdAt: string
}

export interface BlogMediaUploadResult extends BlogMediaItem {
  duplicate: boolean
  hash: string
}

export interface BlogMediaListQuery {
  q?: string
  type?: 'image' | 'gif'
  page: number
  pageSize: number
}

export function listBlogMedia(query: BlogMediaListQuery): Promise<{
  items: BlogMediaItem[]
  total: number
  page: number
  pageSize: number
}> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  })
  if (query.q !== undefined && query.q.length > 0) params.set('q', query.q)
  if (query.type !== undefined) params.set('type', query.type)
  return api.get(`/api/v1/admin/blog/media?${params.toString()}`)
}

export function updateBlogMedia(
  id: string,
  input: { alt?: string | null; caption?: string | null },
): Promise<BlogMediaItem> {
  return api.patch<BlogMediaItem>(`/api/v1/admin/blog/media/${id}`, input)
}

export function deleteBlogMedia(id: string): Promise<{ deleted: boolean }> {
  return api.delete<{ deleted: boolean }>(`/api/v1/admin/blog/media/${id}`)
}

/**
 * 上传媒体（multipart）：api 客户端仅支持 JSON body，此处用原生 XHR 直调
 * （credentials: include；错误统一归一为 ApiClientError，与 api 客户端同口径）。
 * onProgress 收到 0-1 的上传进度（服务端处理阶段无粒度，最终恒为 1）。
 */
export function uploadBlogMedia(
  file: File | Blob,
  options: { fileName?: string; onProgress?: (fraction: number) => void } = {},
): Promise<BlogMediaUploadResult> {
  const fileName =
    options.fileName ?? (file instanceof File ? file.name : `paste-${Date.now()}.png`)

  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file, fileName)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${publicConfig.apiBaseUrl}/api/v1/admin/blog/media`)
    xhr.withCredentials = true
    xhr.responseType = 'text'

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options.onProgress !== undefined) {
        options.onProgress(event.loaded / event.total)
      }
    }
    xhr.onerror = () => {
      reject(new ApiClientError('NETWORK_ERROR', '网络异常，请稍后重试', 0))
    }
    xhr.onload = () => {
      let payload: unknown = null
      try {
        payload = xhr.responseText.length > 0 ? JSON.parse(xhr.responseText) : null
      } catch {
        payload = null
      }
      const failure = payload as {
        success?: boolean
        error?: { code?: string; message?: string; details?: unknown }
      } | null
      if (xhr.status < 200 || xhr.status >= 300 || failure?.success === false) {
        reject(
          new ApiClientError(
            failure?.error?.code ?? 'HTTP_ERROR',
            failure?.error?.message ?? `上传失败（HTTP ${xhr.status}）`,
            xhr.status,
            failure?.error?.details,
          ),
        )
        return
      }
      resolve((payload as { data: BlogMediaUploadResult }).data)
    }
    xhr.send(form)
  })
}

/* ---------------- URL 导入 + AI 状态（Phase G/H） ---------------- */

export interface BlogUrlImportResult {
  title: string
  html: string
  warnings: string[]
}

export function importBlogPostFromUrl(url: string): Promise<BlogUrlImportResult> {
  return api.post<BlogUrlImportResult>('/api/v1/admin/blog/import/url', { url })
}

export interface BlogAiStatus {
  enabled: false
  note: string
  capabilities: string[]
}

export function getBlogAiStatus(): Promise<BlogAiStatus> {
  return api.get<BlogAiStatus>('/api/v1/admin/blog/ai/status')
}

/* ---------------- Taxonomy 扩展（Phase H） ---------------- */

export function createBlogTag(input: {
  name: string
  description?: string | null
}): Promise<{ categories: BlogCategoryItem[]; tags: BlogTagItem[] }> {
  return api.post<{ categories: BlogCategoryItem[]; tags: BlogTagItem[] }>(
    '/api/v1/admin/blog/taxonomy/tags',
    input,
  )
}

export function mergeBlogTags(input: { fromId: string; toId: string }): Promise<{
  movedPosts: number
  taxonomy: { categories: BlogCategoryItem[]; tags: BlogTagItem[] }
}> {
  return api.post('/api/v1/admin/blog/taxonomy/tags/merge', input)
}

/** 系列章节（列表接口已内联返回 chapters；此别名便于页面引用） */
export type BlogChapter = BlogSeriesChapterItem
