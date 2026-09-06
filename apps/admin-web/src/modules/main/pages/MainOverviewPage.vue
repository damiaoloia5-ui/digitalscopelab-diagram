<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsButton, DsTag } from '@digitalscopelab/ui'

import { getMainOverview, listMainPublishRecords, publishMain } from '@/api/main-cms'
import type { MainOverview, MainPublishRecord } from '@/api/main-cms'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** Main CMS 总览：内容计数、发布状态（Publishing/Published/Failed）、发布操作 */

const overview = ref<MainOverview | null>(null)
const records = ref<MainPublishRecord[]>([])
const loading = ref(true)
const publishing = ref(false)
const actionError = ref<string | null>(null)
const message = ref<string | null>(null)

const STATUS_TONE: Record<string, 'success' | 'warning' | 'neutral'> = {
  PUBLISHED: 'success',
  PUBLISHING: 'warning',
  FAILED: 'warning',
}

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const [overviewData, recordsData] = await Promise.all([
      getMainOverview(),
      listMainPublishRecords(),
    ])
    overview.value = overviewData
    records.value = recordsData.items
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function handlePublish(): Promise<void> {
  if (!window.confirm('发布将校验全部内容、更新快照并触发站点重建。继续？')) return
  publishing.value = true
  actionError.value = null
  message.value = null
  try {
    const result = await publishMain()
    message.value = `已发布 ✓（${result.webhook}）`
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '发布失败'
    await load()
  } finally {
    publishing.value = false
  }
}

function formatDate(iso: string | null): string {
  if (iso === null) return '—'
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'medium' })
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>Main 总览</template>

    <div class="moverview">
      <div v-if="loading" class="moverview__state">加载中…</div>
      <p v-else-if="actionError !== null && overview === null" class="moverview__error">
        {{ actionError }}
      </p>

      <template v-else-if="overview !== null">
        <div class="moverview__grid">
          <div class="moverview__stat">
            <span class="moverview__stat-label">产品矩阵</span>
            <span class="moverview__stat-value">{{ overview.counts.services }}</span>
          </div>
          <div class="moverview__stat">
            <span class="moverview__stat-label">工具</span>
            <span class="moverview__stat-value">{{ overview.counts.tools }}</span>
            <span class="moverview__stat-sub">{{ overview.counts.toolGroups }} 个分组</span>
          </div>
          <div class="moverview__stat">
            <span class="moverview__stat-label">更新日志</span>
            <span class="moverview__stat-value">{{ overview.counts.updates }}</span>
          </div>
          <div class="moverview__stat">
            <span class="moverview__stat-label">已发布快照</span>
            <span class="moverview__stat-value">
              {{ overview.hasPublishedSnapshot ? '✓' : '—' }}
            </span>
            <span class="moverview__stat-sub">{{ formatDate(overview.publishedAt) }}</span>
          </div>
        </div>

        <div class="moverview__actions">
          <DsButton variant="primary" :disabled="publishing" @click="handlePublish">
            {{ publishing ? '发布中…' : '发布（Publish）' }}
          </DsButton>
          <span v-if="message !== null" class="moverview__ok">{{ message }}</span>
          <p v-if="actionError !== null" class="moverview__error">{{ actionError }}</p>
        </div>

        <div class="moverview__records">
          <h2 class="moverview__section">发布记录</h2>
          <table class="moverview__table">
            <thead>
              <tr>
                <th>时间</th>
                <th>状态</th>
                <th>触发</th>
                <th>详情</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="record in records" :key="record.id">
                <td>{{ formatDate(record.createdAt) }}</td>
                <td>
                  <DsTag :tone="STATUS_TONE[record.status] ?? 'neutral'">{{ record.status }}</DsTag>
                </td>
                <td>{{ record.trigger }}</td>
                <td class="moverview__detail">{{ record.detail ?? '—' }}</td>
              </tr>
              <tr v-if="records.length === 0">
                <td colspan="4" class="moverview__empty">暂无发布记录</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
  </AdminLayout>
</template>

<style scoped>
.moverview {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.moverview__state {
  padding: 60px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.moverview__error {
  font-size: 13px;
  color: #b42318;
  white-space: pre-line;
}

.moverview__ok {
  font-size: 13px;
  color: var(--ds-color-teal);
}

.moverview__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 14px;
}

.moverview__stat {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.moverview__stat-label {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.moverview__stat-value {
  font-size: 24px;
  font-weight: 700;
}

.moverview__stat-sub {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.moverview__actions {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.moverview__section {
  font-size: 14px;
  margin-bottom: 10px;
}

.moverview__table {
  width: 100%;
  border-collapse: collapse;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
  font-size: 13px;
}

.moverview__table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--ds-color-text-muted);
  padding: 10px 14px;
  background-color: var(--ds-color-canvas);
  border-bottom: 1px solid var(--ds-color-line);
}

.moverview__table td {
  padding: 10px 14px;
  border-bottom: 1px solid var(--ds-color-line);
}

.moverview__table tr:last-child td {
  border-bottom: none;
}

.moverview__detail {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
}

.moverview__empty {
  text-align: center;
  color: var(--ds-color-text-muted);
  padding: 24px 0;
}
</style>
