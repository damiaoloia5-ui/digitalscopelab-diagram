<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsButton, DsInput } from '@digitalscopelab/ui'

import { api } from '@/api'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** 平台设置：站点级 KV（维护模式开关 + 站点公告；维护拦截由 runtimeGuard 生效） */

const config = reactive({ maintenanceMode: 'false', siteNotice: '' })
const loading = ref(true)
const saving = ref(false)
const message = ref<string | null>(null)
const error = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const data = await api.get<Record<string, string>>('/api/v1/admin/config')
    config.maintenanceMode = data.maintenanceMode ?? 'false'
    config.siteNotice = data.siteNotice ?? ''
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  saving.value = true
  error.value = null
  message.value = null
  try {
    await api.put('/api/v1/admin/config', {
      maintenanceMode: config.maintenanceMode,
      siteNotice: config.siteNotice,
    })
    message.value = '已保存 ✓'
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '保存失败'
  } finally {
    saving.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>平台设置</template>

    <div class="config">
      <div v-if="loading" class="config__state">加载中…</div>

      <template v-else>
        <div class="config__card">
          <div class="config__row">
            <div>
              <p class="config__label">维护模式</p>
              <p class="config__desc">开启后非管理请求将返回 503（维护页面）</p>
            </div>
            <label class="config__switch">
              <input
                type="checkbox"
                :checked="config.maintenanceMode === 'true'"
                @change="
                  config.maintenanceMode = ($event.target as HTMLInputElement).checked
                    ? 'true'
                    : 'false'
                "
              />
              <span>{{ config.maintenanceMode === 'true' ? '已开启' : '已关闭' }}</span>
            </label>
          </div>
        </div>

        <div class="config__card">
          <DsInput v-model="config.siteNotice" label="站点公告（可选）" :maxlength="200" />
        </div>

        <p v-if="error !== null" class="config__error" role="alert">{{ error }}</p>
        <p v-if="message !== null" class="config__ok">{{ message }}</p>

        <DsButton :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存配置' }}</DsButton>
      </template>
    </div>
  </AdminLayout>
</template>

<style scoped>
.config {
  display: flex;
  flex-direction: column;
  gap: 14px;
  max-width: 560px;
}

.config__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.config__card {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 16px 18px;
}

.config__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.config__label {
  font-size: 14px;
  font-weight: 600;
}

.config__desc {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

.config__switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
  flex: none;
}

.config__error {
  font-size: 13px;
  color: #b42318;
}

.config__ok {
  font-size: 13px;
  color: var(--ds-color-teal);
}
</style>
