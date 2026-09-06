<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { AdminSystemData } from '@digitalscopelab/types'
import { APP_VERSION } from '@digitalscopelab/config'
import { DsTag } from '@digitalscopelab/ui'

import { api } from '@/api'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** 系统监控：服务版本/运行环境/数据库/内存/运行时长（GET /admin/system） */

const router = useRouter()

const system = ref<AdminSystemData | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    system.value = await api.get<AdminSystemData>('/api/v1/admin/system')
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
</script>

<template>
  <AdminLayout>
    <template #heading>系统监控</template>

    <div class="monitoring">
      <div v-if="loading" class="monitoring__state">加载中…</div>
      <p v-else-if="loadError !== null" class="monitoring__error">{{ loadError }}</p>

      <div v-else-if="system !== null" class="monitoring__panel">
        <dl class="monitoring__rows">
          <div class="monitoring__row">
            <dt>服务版本</dt>
            <dd>
              <code>v{{ system.version || APP_VERSION }}</code>
            </dd>
          </div>
          <div class="monitoring__row">
            <dt>运行环境</dt>
            <dd>
              <DsTag>{{ system.environment }}</DsTag>
            </dd>
          </div>
          <div class="monitoring__row">
            <dt>数据库</dt>
            <dd>
              <DsTag :tone="system.database.status === 'up' ? 'success' : 'warning'" dot>
                {{ system.database.status === 'up' ? '正常' : '不可用' }}
              </DsTag>
              <span class="monitoring__row-extra">{{ formatSize(system.database.sizeBytes) }}</span>
            </dd>
          </div>
          <div class="monitoring__row">
            <dt>内存</dt>
            <dd>RSS {{ system.memory.rssMb }} MB · 堆 {{ system.memory.heapUsedMb }} MB</dd>
          </div>
          <div class="monitoring__row">
            <dt>运行时长</dt>
            <dd>{{ formatUptime(system.uptimeSeconds) }}</dd>
          </div>
          <div class="monitoring__row">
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
.monitoring {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.monitoring__state {
  padding: 60px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.monitoring__error {
  padding: 14px;
  border: 1px solid #fecdca;
  background-color: #fef3f2;
  color: #b42318;
  border-radius: var(--ds-radius-sm);
  font-size: 13px;
}

.monitoring__panel {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 16px 18px;
}

.monitoring__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 0;
  border-bottom: 1px solid var(--ds-color-line);
}

.monitoring__row:last-child {
  border-bottom: none;
}

.monitoring__row dt {
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.monitoring__row dd {
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.monitoring__row code {
  font-family: var(--ds-font-mono);
  font-size: 12.5px;
}

.monitoring__row-extra {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}
</style>
