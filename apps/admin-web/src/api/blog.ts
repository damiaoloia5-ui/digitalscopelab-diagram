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
