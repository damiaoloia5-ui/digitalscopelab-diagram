<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { AdminOverviewData, AdminSystemData } from '@digitalscopelab/types'
import { APP_VERSION } from '@digitalscopelab/config'
import { DsTag } from '@digitalscopelab/ui'

import { api } from '@/api'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** 概览：运营总览 + 系统状态（全部真实数据） */

const router = useRouter()

const overview = ref<AdminOverviewData | null>(null)
const system = ref<AdminSystemData | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const [overviewData, systemData] = await Promise.all([
      api.get<AdminOverviewData>('/api/v1/admin/overview'),
      api.get<AdminSystemData>('/api/v1/admin/system'),
    ])
    overview.value = overviewData
    system.value = systemData
  } catch (thrown) {
    if (thrown instanceof ApiClientError && thrown.status === 403) {
      void router.replace('/login')
      return
    }
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  return `${minutes} 分`
}

function formatSize(bytes: number | null): string {
  if (bytes === null) return '—'
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

onMounted(() => void load())

const DIAGRAM_TYPE_LABELS: Record<string, string> = {
  ER: 'ER 图',
  UML_CLASS: '类图',
  UML_USE_CASE: '用例图',
  UML_SEQUENCE: '时序图',
  UML_ACTIVITY: '活动图',
  FLOWCHART: '流程图',
  DFD: 'DFD',
  ARCHITECTURE: '架构图',
  FUNCTIONAL_MODULE: '功能结构图',
}

function diagramTypeLabel(type: string): string {
  return DIAGRAM_TYPE_LABELS[type] ?? type
}
</script>

<template>
  <AdminLayout>
    <template #heading>概览</template>

    <div v-if="loading" class="loading">加载中…</div>
    <p v-else-if="loadError !== null" class="error">{{ loadError }}</p>

    <div v-else class="overview">
      <div class="overview__grid">
        <div class="overview__stat">
          <span class="overview__stat-label">用户</span>
          <span class="overview__stat-value">{{ overview?.users.total }}</span>
          <span class="overview__stat-sub">
            今日 +{{ overview?.users.createdToday }} · 封禁 {{ overview?.users.banned }}
          </span>
        </div>
        <div class="overview__stat">
          <span class="overview__stat-label">项目</span>
          <span class="overview__stat-value">{{ overview?.projects.total }}</span>
          <span class="overview__stat-sub">今日 +{{ overview?.projects.createdToday }}</span>
        </div>
        <div class="overview__stat">
          <span class="overview__stat-label">图表</span>
          <span class="overview__stat-value">{{ overview?.diagrams.total }}</span>
          <span class="overview__stat-sub">今日 +{{ overview?.diagrams.createdToday }}</span>
          <span
            v-if="(overview?.diagrams.byType ?? []).length > 0"
            class="overview__stat-sub overview__stat-types"
          >
            <span v-for="entry in overview?.diagrams.byType" :key="entry.type">
              {{ diagramTypeLabel(entry.type) }} {{ entry.count }}
            </span>
          </span>
        </div>
        <div class="overview__stat">
          <span class="overview__stat-label">活跃会话</span>
          <span class="overview__stat-value">{{ overview?.sessions.active }}</span>
          <span class="overview__stat-sub">当前有效登录</span>
        </div>
      </div>

      <div v-if="system !== null" class="overview__system">
        <h2 class="overview__section-title">系统状态</h2>
        <dl class="overview__rows">
          <div class="overview__row">
            <dt>服务版本</dt>
            <dd>
              <code>v{{ system.version || APP_VERSION }}</code>
            </dd>
          </div>
          <div class="overview__row">
            <dt>运行环境</dt>
            <dd>
              <DsTag>{{ system.environment }}</DsTag>
            </dd>
          </div>
          <div class="overview__row">
            <dt>数据库</dt>
            <dd>
              <DsTag :tone="system.database.status === 'up' ? 'success' : 'warning'" dot>
                {{ system.database.status === 'up' ? '正常' : '不可用' }}
              </DsTag>
              <span class="overview__row-extra">{{ formatSize(system.database.sizeBytes) }}</span>
            </dd>
          </div>
          <div class="overview__row">
            <dt>内存</dt>
            <dd>RSS {{ system.memory.rssMb }} MB · 堆 {{ system.memory.heapUsedMb }} MB</dd>
          </div>
          <div class="overview__row">
            <dt>运行时长</dt>
            <dd>{{ formatUptime(system.uptimeSeconds) }}</dd>
          </div>
          <div class="overview__row">
            <dt>Node</dt>
            <dd>
              <code>{{ system.nodeVersion }}</code>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.loading {
  padding: 60px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.error {
  padding: 14px;
  border: 1px solid #fecdca;
  background-color: #fef3f2;
  color: #b42318;
  border-radius: var(--ds-radius-sm);
  font-size: 13px;
}

.overview__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 14px;
  margin-bottom: 22px;
}

.overview__stat {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.overview__stat-label {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.overview__stat-value {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.overview__stat-sub {
  font-size: 12px;
  color: var(--ds-color-teal);
}

.overview__system {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 16px 18px;
}

.overview__section-title {
  font-size: 14px;
  margin-bottom: 12px;
}

.overview__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 0;
  border-bottom: 1px solid var(--ds-color-line);
}

.overview__row:last-child {
  border-bottom: none;
}

.overview__row dt {
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.overview__row dd {
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.overview__row code {
  font-family: var(--ds-font-mono);
  font-size: 12.5px;
}

.overview__row-extra {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}
</style>
