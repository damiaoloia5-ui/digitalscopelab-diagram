<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { AdminOverviewData } from '@digitalscopelab/types'

import { api } from '@/api'
import AdminLayout from '@/layouts/AdminLayout.vue'
import { diagramTypeLabel } from '@/modules/diagram/labels'

/** 生态总览：用户/项目/图表/会话计数（系统状态在 /system/monitoring） */

const router = useRouter()

const overview = ref<AdminOverviewData | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    overview.value = await api.get<AdminOverviewData>('/api/v1/admin/overview')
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

onMounted(() => void load())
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
</style>
