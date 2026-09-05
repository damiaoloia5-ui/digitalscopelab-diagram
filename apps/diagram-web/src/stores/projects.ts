import { defineStore } from 'pinia'
import { ref } from 'vue'

import type { DiagramSummary, ProjectSummary, ProjectsListData } from '@digitalscopelab/types'

import { api } from '@/api'

/** 云端项目状态（P9）：列表加载与操作，页面级使用 */

export const useProjectsStore = defineStore('projects', () => {
  const projects = ref<ProjectSummary[]>([])
  const total = ref(0)
  const page = ref(1)
  const pageSize = ref(20)
  const search = ref('')
  const loading = ref(false)
  const loaded = ref(false)

  async function load(nextSearch?: string): Promise<void> {
    loading.value = true
    try {
      const params = new URLSearchParams({
        page: String(page.value),
        pageSize: String(pageSize.value),
      })
      const keyword = nextSearch ?? search.value
      if (keyword.length > 0) params.set('search', keyword)
      const data = await api.get<ProjectsListData>(`/api/v1/projects?${params.toString()}`)
      projects.value = data.items
      total.value = data.total
      loaded.value = true
    } finally {
      loading.value = false
    }
  }

  async function create(name: string): Promise<ProjectSummary> {
    const project = await api.post<ProjectSummary>('/api/v1/projects', { name })
    await load()
    return project
  }

  async function rename(projectId: string, name: string): Promise<void> {
    await api.patch(`/api/v1/projects/${projectId}`, { name })
    await load()
  }

  async function remove(projectId: string): Promise<void> {
    await api.delete(`/api/v1/projects/${projectId}`)
    await load()
  }

  async function listDiagrams(projectId: string): Promise<DiagramSummary[]> {
    const data = await api.get<{ items: DiagramSummary[] }>(
      `/api/v1/projects/${projectId}/diagrams`,
    )
    return data.items
  }

  async function removeDiagram(diagramId: string): Promise<void> {
    await api.delete(`/api/v1/diagrams/${diagramId}`)
  }

  return {
    projects,
    total,
    page,
    search,
    loading,
    loaded,
    load,
    create,
    rename,
    remove,
    listDiagrams,
    removeDiagram,
  }
})
