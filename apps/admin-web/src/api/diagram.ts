import type { AdminProjectItem } from '@digitalscopelab/types'

import { api } from '.'

/**
 * Diagram 产品模块数据访问层（Phase 2 起走产品命名空间
 * /api/v1/admin/diagram/*；与旧路径同构，由服务端 alias 保证兼容）。
 */

export function listProjects(query: { page: number; pageSize: number }): Promise<{
  items: AdminProjectItem[]
  total: number
}> {
  return api.get<{ items: AdminProjectItem[]; total: number }>(
    `/api/v1/admin/diagram/projects?page=${query.page}&pageSize=${query.pageSize}`,
  )
}

export interface DiagramAnalyticsData {
  days: Array<{ date: string; counts: Record<string, number> }>
  totals: Record<string, number>
}

export function getAnalytics(days = 14): Promise<DiagramAnalyticsData> {
  return api.get<DiagramAnalyticsData>(`/api/v1/admin/diagram/analytics?days=${days}`)
}
