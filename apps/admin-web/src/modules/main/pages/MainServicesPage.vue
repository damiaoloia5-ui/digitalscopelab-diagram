<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsButton, DsInput, DsTag } from '@digitalscopelab/ui'

import { deleteMainService, listMainServices, saveMainService } from '@/api/main-cms'
import type { MainServiceItem } from '@/api/main-cms'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** Main 产品矩阵：双语编辑（zh-CN / en-US 必填）、状态/分类、URL 域白名单由服务端强制 */

const services = ref<MainServiceItem[]>([])
const loading = ref(true)
const savingId = ref<string | null>(null)
const actionError = ref<string | null>(null)

const CATEGORIES = ['product', 'tool', 'service', 'project']
const STATUSES = ['online', 'beta', 'development', 'maintenance', 'offline']

/** 编辑草稿：可空字符串字段本地收窄为 string，保存时空串归一为 null */
interface ServiceDraft extends Omit<MainServiceItem, 'url'> {
  url: string
}

const draft = reactive<Record<string, ServiceDraft>>({})

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const data = await listMainServices()
    services.value = data.items
    for (const service of data.items) {
      draft[service.id] = {
        ...service,
        url: service.url ?? '',
        tagline: { ...service.tagline },
        description: { ...service.description },
      }
    }
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function save(service: MainServiceItem): Promise<void> {
  savingId.value = service.id
  actionError.value = null
  try {
    const current = draft[service.id]
    if (current !== undefined) {
      await saveMainService({ ...current, url: current.url.trim() || null })
    }
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '保存失败'
  } finally {
    savingId.value = null
  }
}

async function create(): Promise<void> {
  const id = window.prompt('新服务 id（小写字母/数字/连字符，如 tools）：')
  if (id === null || !/^[a-z0-9-]+$/.test(id.trim())) return
  actionError.value = null
  try {
    await saveMainService({
      id: id.trim(),
      name: `New Service ${id}`,
      shortName: null,
      tags: null,
      tagline: { zhCN: '标语（中文）', enUS: 'Tagline (English)' },
      description: { zhCN: '描述（中文）', enUS: 'Description (English)' },
      url: null,
      category: 'tool',
      status: 'development',
      version: null,
      featured: false,
      order: services.value.length + 1,
    })
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  }
}

async function remove(service: MainServiceItem): Promise<void> {
  if (!window.confirm(`确定删除服务「${service.id}」？`)) return
  actionError.value = null
  try {
    await deleteMainService(service.id)
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '删除失败'
  }
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>Main 产品矩阵</template>

    <div class="mservices">
      <div class="mservices__toolbar">
        <DsButton @click="create">新增服务</DsButton>
        <span class="mservices__hint">双语字段均必填；URL 必须是 *.digitalscopelab.com</span>
      </div>
      <p v-if="actionError !== null" class="mservices__error" role="alert">{{ actionError }}</p>
      <div v-if="loading" class="mservices__state">加载中…</div>

      <div v-else class="mservices__list">
        <details v-for="service in services" :key="service.id" class="mservices__card">
          <summary class="mservices__summary">
            <code>{{ service.id }}</code>
            <span>{{ draft[service.id]?.name }}</span>
            <DsTag>{{ service.category }}</DsTag>
            <DsTag :tone="service.status === 'online' ? 'success' : 'neutral'">
              {{ service.status }}
            </DsTag>
            <DsTag v-if="service.featured" tone="warning">featured</DsTag>
          </summary>

          <div v-if="draft[service.id]" class="mservices__form">
            <div class="mservices__row">
              <DsInput v-model="draft[service.id]!.name" label="名称（品牌名，不本地化）" />
            </div>
            <div class="mservices__row">
              <DsInput v-model="draft[service.id]!.tagline.zhCN" label="标语（zh-CN）" />
              <DsInput v-model="draft[service.id]!.tagline.enUS" label="标语（en-US）" />
            </div>
            <div class="mservices__row">
              <DsInput v-model="draft[service.id]!.description.zhCN" label="描述（zh-CN）" />
              <DsInput v-model="draft[service.id]!.description.enUS" label="描述（en-US）" />
            </div>
            <div class="mservices__row">
              <DsInput
                v-model="draft[service.id]!.url"
                label="URL（https://*.digitalscopelab.com，可空）"
              />
              <label class="mservices__field">
                <span class="mservices__label">分类</span>
                <select v-model="draft[service.id]!.category" class="mservices__select">
                  <option v-for="category in CATEGORIES" :key="category" :value="category">
                    {{ category }}
                  </option>
                </select>
              </label>
              <label class="mservices__field">
                <span class="mservices__label">状态</span>
                <select v-model="draft[service.id]!.status" class="mservices__select">
                  <option v-for="status in STATUSES" :key="status" :value="status">
                    {{ status }}
                  </option>
                </select>
              </label>
              <label class="mservices__field">
                <span class="mservices__label">排序</span>
                <input
                  v-model.number="draft[service.id]!.order"
                  type="number"
                  min="0"
                  class="mservices__select"
                />
              </label>
            </div>
            <label class="mservices__check">
              <input v-model="draft[service.id]!.featured" type="checkbox" />
              featured（全站 1–3 个）
            </label>

            <div class="mservices__actions">
              <DsButton :disabled="savingId === service.id" @click="save(service)">
                {{ savingId === service.id ? '保存中…' : '保存' }}
              </DsButton>
              <button type="button" class="mservices__danger" @click="remove(service)">删除</button>
            </div>
          </div>
        </details>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.mservices {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.mservices__toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
}

.mservices__hint {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.mservices__error {
  font-size: 13px;
  color: #b42318;
}

.mservices__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.mservices__card {
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  background-color: var(--ds-color-surface);
  overflow: hidden;
}

.mservices__summary {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 13px 16px;
  cursor: pointer;
  font-size: 13.5px;
}

.mservices__summary code {
  font-family: var(--ds-font-mono);
  font-size: 12px;
  color: var(--ds-color-primary-strong);
}

.mservices__form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 16px 16px;
  border-top: 1px solid var(--ds-color-line);
}

.mservices__row {
  display: flex;
  gap: 10px;
}

.mservices__row > * {
  flex: 1;
  min-width: 0;
}

.mservices__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.mservices__label {
  font-size: 12px;
  color: var(--ds-color-text-secondary);
}

.mservices__select {
  padding: 9px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 13px;
}

.mservices__check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.mservices__actions {
  display: flex;
  gap: 10px;
}

.mservices__danger {
  padding: 8px 14px;
  border: 1px solid #fecdca;
  border-radius: 9px;
  background: none;
  color: #b42318;
  font-size: 12.5px;
  cursor: pointer;
}
</style>
