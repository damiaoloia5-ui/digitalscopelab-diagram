import type {
  BlogCategoryItem,
  BlogOverviewData,
  BlogPostDetail,
  BlogPostKind,
  BlogPostListItem,
  BlogPostStatus,
  BlogSeriesItem,
  BlogTagItem,
} from '@digitalscopelab/types'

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

export function publishBlogPost(id: string): Promise<BlogPostDetail> {
  return api.post<BlogPostDetail>(`/api/v1/admin/blog/posts/${id}/publish`)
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
  /** 最小未占用 order（从 1 起） */
  nextOrder: number
  writingOrders: SeriesWritingOrder[]
}

export interface DraftHealthData {
  stale: number
  missingSeo: number
  unpublished: number
}

export interface BlogDashboardData {
  continueWriting: ContinueWritingItem[]
  recentPublished: RecentPublishedItem[]
  seriesProgress: SeriesProgressItem[]
  draftHealth: DraftHealthData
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
