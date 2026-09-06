import { api } from '.'

/** Main CMS 产品模块数据访问层（/api/v1/admin/main/*；构建期快照经 X-CMS-Token） */

export interface MainLocalizedText {
  zhCN: string
  enUS: string
}

export type MainVisibility = 'PUBLIC' | 'HIDDEN' | 'INTERNAL'

export interface MainServiceItem {
  id: string
  /** 品牌名——刻意不本地化（与 main 站类型一致） */
  name: string
  shortName: string | null
  tagline: MainLocalizedText
  description: MainLocalizedText
  url: string | null
  category: string
  status: string
  version: string | null
  tags: string[] | null
  featured: boolean
  order: number
  visibility: MainVisibility
}

export interface MainToolGroupItem {
  id: string
  label: MainLocalizedText
  order: number
}

export interface MainToolItem {
  id: string
  groupId: string
  name: string
  status: string
  order: number
  visibility: MainVisibility
}

export interface MainUpdateItem {
  id: string
  date: string
  type: string
  title: MainLocalizedText
  summary: MainLocalizedText
  serviceId: string | null
  version: string | null
  url: string | null
}

export interface MainPublishRecord {
  id: string
  status: 'PUBLISHING' | 'PUBLISHED' | 'FAILED'
  trigger: string
  detail: string | null
  createdAt: string
  completedAt: string | null
}

export interface MainOverview {
  counts: { services: number; toolGroups: number; tools: number; updates: number }
  lastPublish: MainPublishRecord | null
  hasPublishedSnapshot: boolean
  publishedAt: string | null
}

export function getMainOverview(): Promise<MainOverview> {
  return api.get<MainOverview>('/api/v1/admin/main/overview')
}

export function listMainServices(): Promise<{ items: MainServiceItem[] }> {
  return api.get<{ items: MainServiceItem[] }>('/api/v1/admin/main/services')
}

export function saveMainService(input: MainServiceItem): Promise<{ items: MainServiceItem[] }> {
  return api.put<{ items: MainServiceItem[] }>('/api/v1/admin/main/services', input)
}

export function deleteMainService(id: string): Promise<{ items: MainServiceItem[] }> {
  return api.delete<{ items: MainServiceItem[] }>(`/api/v1/admin/main/services/${id}`)
}

export function listMainTools(): Promise<{
  groups: MainToolGroupItem[]
  tools: MainToolItem[]
}> {
  return api.get<{ groups: MainToolGroupItem[]; tools: MainToolItem[] }>('/api/v1/admin/main/tools')
}

export function saveMainTool(input: MainToolItem): Promise<{
  groups: MainToolGroupItem[]
  tools: MainToolItem[]
}> {
  return api.put<{ groups: MainToolGroupItem[]; tools: MainToolItem[] }>(
    '/api/v1/admin/main/tools',
    input,
  )
}

export function listMainUpdates(): Promise<{ items: MainUpdateItem[] }> {
  return api.get<{ items: MainUpdateItem[] }>('/api/v1/admin/main/updates')
}

export function saveMainUpdate(input: MainUpdateItem): Promise<{ items: MainUpdateItem[] }> {
  return api.put<{ items: MainUpdateItem[] }>('/api/v1/admin/main/updates', input)
}

export function deleteMainUpdate(id: string): Promise<{ items: MainUpdateItem[] }> {
  return api.delete<{ items: MainUpdateItem[] }>(`/api/v1/admin/main/updates/${id}`)
}

export function publishMain(): Promise<{
  recordId: string
  status: string
  webhook: string
}> {
  return api.post('/api/v1/admin/main/publish')
}

export function listMainPublishRecords(): Promise<{ items: MainPublishRecord[] }> {
  return api.get<{ items: MainPublishRecord[] }>('/api/v1/admin/main/publish-records')
}
