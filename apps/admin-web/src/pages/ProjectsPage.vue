<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { AdminProjectItem } from '@digitalscopelab/types'
import { api } from '@/api'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** 项目列表（只读运营视图） */

const projects = ref<AdminProjectItem[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const data = await api.get<{ items: AdminProjectItem[]; total: number }>(
      `/api/v1/admin/projects?page=${page.value}&pageSize=20`,
    )
    projects.value = data.items
    total.value = data.total
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>项目</template>

    <div class="projects">
      <p v-if="loadError !== null" class="projects__error">{{ loadError }}</p>
      <div v-if="loading" class="projects__state">加载中…</div>
      <div v-else-if="projects.length === 0" class="projects__state">暂无项目</div>

      <table v-else class="projects__table">
        <thead>
          <tr>
            <th>项目</th>
            <th>所有者</th>
            <th>图表</th>
            <th>更新时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="project in projects" :key="project.id">
            <td class="projects__name">{{ project.name }}</td>
            <td>{{ project.ownerLabel }}</td>
            <td>{{ project.diagramCount }}</td>
            <td>{{ formatDate(project.updatedAt) }}</td>
          </tr>
        </tbody>
      </table>

      <div class="projects__pager">
        <button type="button" :disabled="page <= 1" @click="((page -= 1), load())">上一页</button>
        <span>第 {{ page }} 页 · 共 {{ total }} 个项目</span>
        <button type="button" :disabled="page * 20 >= total" @click="((page += 1), load())">
          下一页
        </button>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.projects {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.projects__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
}

.projects__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.projects__table {
  width: 100%;
  border-collapse: collapse;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
  font-size: 13px;
}

.projects__table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--ds-color-text-muted);
  padding: 10px 14px;
  background-color: var(--ds-color-canvas);
  border-bottom: 1px solid var(--ds-color-line);
}

.projects__table td {
  padding: 11px 14px;
  border-bottom: 1px solid var(--ds-color-line);
}

.projects__table tr:last-child td {
  border-bottom: none;
}

.projects__name {
  font-weight: 600;
}

.projects__pager {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.projects__pager button {
  padding: 8px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
  cursor: pointer;
}

.projects__pager button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
