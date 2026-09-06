import type {
  AdminActionLogItem,
  AdminOverviewData,
  AdminSystemData,
  AdminUserItem,
} from '@digitalscopelab/types'

import { api } from '.'

/**
 * 平台公共能力数据访问层（用户/审计/配置/系统/总览）。
 * 页面禁止绕过本层直接拼 admin API 路径（ADR-022 Phase 2 契约）。
 */

export function getOverview(): Promise<AdminOverviewData> {
  return api.get<AdminOverviewData>('/api/v1/admin/overview')
}

export interface UserListQuery {
  page: number
  pageSize: number
  search?: string
}

export function listUsers(
  query: UserListQuery,
): Promise<{ items: AdminUserItem[]; total: number }> {
  const params = new URLSearchParams({ page: String(query.page), pageSize: String(query.pageSize) })
  if (query.search !== undefined && query.search.length > 0) {
    params.set('search', query.search)
  }
  return api.get<{ items: AdminUserItem[]; total: number }>(
    `/api/v1/admin/users?${params.toString()}`,
  )
}

export function setUserStatus(userId: string, status: 'ACTIVE' | 'BANNED'): Promise<AdminUserItem> {
  return api.patch<AdminUserItem>(`/api/v1/admin/users/${userId}/status`, { status })
}

export function listAuditLogs(): Promise<{ items: AdminActionLogItem[] }> {
  return api.get<{ items: AdminActionLogItem[] }>('/api/v1/admin/logs')
}

export function getSystemStatus(): Promise<AdminSystemData> {
  return api.get<AdminSystemData>('/api/v1/admin/system')
}

export function getSiteConfig(): Promise<Record<string, string>> {
  return api.get<Record<string, string>>('/api/v1/admin/config')
}

export function putSiteConfig(entries: Record<string, string>): Promise<Record<string, string>> {
  return api.put<Record<string, string>>('/api/v1/admin/config', entries)
}
