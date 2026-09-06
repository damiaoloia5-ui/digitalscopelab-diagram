<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { AdminActionLogItem } from '@digitalscopelab/types'
import { listAuditLogs } from '@/api/platform'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** 管理员操作审计（最近 50 条，含 product 维度） */

const logs = ref<AdminActionLogItem[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const data = await listAuditLogs()
    logs.value = data.items
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
}

const ACTION_LABEL: Record<string, string> = {
  'user.ban': '封禁用户',
  'user.unban': '解封用户',
  'config.update': '更新配置',
}

const PRODUCT_LABEL: Record<string, string> = {
  platform: '平台',
  diagram: 'Diagram',
  blog: 'Blog',
  main: 'Main',
}

function productLabel(product: string): string {
  return PRODUCT_LABEL[product] ?? product
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>审计日志</template>

    <div class="logs">
      <p v-if="loadError !== null" class="logs__error">{{ loadError }}</p>
      <div v-if="loading" class="logs__state">加载中…</div>
      <div v-else-if="logs.length === 0" class="logs__state">暂无管理操作记录</div>

      <ol v-else class="logs__list">
        <li v-for="log in logs" :key="log.id" class="logs__item">
          <span class="logs__time">{{ formatDate(log.createdAt) }}</span>
          <span class="logs__product" :data-product="log.product">{{
            productLabel(log.product)
          }}</span>
          <span class="logs__action">{{ ACTION_LABEL[log.action] ?? log.action }}</span>
          <span class="logs__operator">{{ log.adminName ?? log.adminId }}</span>
          <code v-if="log.targetId !== null" class="logs__target">{{ log.targetId }}</code>
        </li>
      </ol>
    </div>
  </AdminLayout>
</template>

<style scoped>
.logs {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.logs__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
}

.logs__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.logs__list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.logs__item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 4px;
  border-bottom: 1px solid var(--ds-color-line);
  font-size: 13px;
}

.logs__item:last-child {
  border-bottom: none;
}

.logs__time {
  font-size: 12px;
  color: var(--ds-color-text-muted);
  min-width: 150px;
}

.logs__product {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 5px;
  border: 1px solid var(--ds-color-line);
  color: var(--ds-color-text-secondary);
  white-space: nowrap;
}

.logs__product[data-product='diagram'] {
  color: var(--ds-color-primary-strong);
  border-color: color-mix(in srgb, var(--ds-color-primary) 36%, var(--ds-color-line));
}

.logs__action {
  font-weight: 600;
  min-width: 80px;
}

.logs__operator {
  color: var(--ds-color-text-secondary);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.logs__target {
  font-family: var(--ds-font-mono);
  font-size: 11px;
  color: var(--ds-color-text-muted);
}
</style>
