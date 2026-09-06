<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsButton, DsInput } from '@digitalscopelab/ui'

import { deleteMainUpdate, listMainServices, listMainUpdates, saveMainUpdate } from '@/api/main-cms'
import type { MainUpdateItem } from '@/api/main-cms'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** Main 更新日志：双语 timeline 条目（date/type/serviceId 外键/version/url） */

const updates = ref<MainUpdateItem[]>([])
const serviceIds = ref<string[]>([])
const loading = ref(true)
const saving = ref(false)
const actionError = ref<string | null>(null)

const TYPES = ['release', 'milestone', 'post', 'announcement']

/** 编辑草稿：可空字符串字段本地收窄为 string，保存时空串归一为 null */
interface UpdateDraft extends Omit<MainUpdateItem, 'url' | 'version'> {
  url: string
  version: string
}

const draft = reactive<Record<string, UpdateDraft>>({})

function blankUpdate(id: string): UpdateDraft {
  return {
    id,
    date: new Date().toISOString().slice(0, 10),
    type: 'release',
    title: { zhCN: '', enUS: '' },
    summary: { zhCN: '', enUS: '' },
    serviceId: null,
    version: '',
    url: '',
  }
}

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const [updateData, serviceData] = await Promise.all([listMainUpdates(), listMainServices()])
    updates.value = updateData.items
    serviceIds.value = serviceData.items.map((service) => service.id)
    for (const update of updateData.items) {
      draft[update.id] = {
        ...update,
        url: update.url ?? '',
        version: update.version ?? '',
        title: { ...update.title },
        summary: { ...update.summary },
      }
    }
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function save(update: MainUpdateItem): Promise<void> {
  saving.value = true
  actionError.value = null
  try {
    const current = draft[update.id]
    if (current !== undefined) {
      await saveMainUpdate({
        ...current,
        version: current.version.trim() || null,
        url: current.url.trim() || null,
      })
    }
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '保存失败'
  } finally {
    saving.value = false
  }
}

async function create(): Promise<void> {
  const id = window.prompt('新条目 id（如 2026-09-diagram-v012）：')
  if (id === null || !/^[a-z0-9-]+$/.test(id.trim())) return
  actionError.value = null
  try {
    await saveMainUpdate(blankUpdate(id.trim()))
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  }
}

async function remove(update: MainUpdateItem): Promise<void> {
  if (!window.confirm(`确定删除更新「${update.id}」？`)) return
  actionError.value = null
  try {
    await deleteMainUpdate(update.id)
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '删除失败'
  }
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>Main 更新日志</template>

    <div class="mupdates">
      <div class="mupdates__toolbar">
        <DsButton @click="create">新增条目</DsButton>
        <span class="mupdates__hint">date 为 YYYY-MM-DD；serviceId 需已存在于产品矩阵</span>
      </div>
      <p v-if="actionError !== null" class="mupdates__error" role="alert">{{ actionError }}</p>
      <div v-if="loading" class="mupdates__state">加载中…</div>
      <div v-else-if="updates.length === 0" class="mupdates__state">暂无更新日志</div>

      <details v-for="update in updates" :key="update.id" class="mupdates__card">
        <summary class="mupdates__summary">
          <code>{{ update.date }}</code>
          <span>{{ draft[update.id]?.title.zhCN || update.id }}</span>
          <span class="mupdates__type">{{ update.type }}</span>
          <span v-if="update.serviceId !== null" class="mupdates__service">{{
            update.serviceId
          }}</span>
        </summary>

        <div v-if="draft[update.id]" class="mupdates__form">
          <div class="mupdates__row">
            <DsInput v-model="draft[update.id]!.date" label="日期（YYYY-MM-DD）" :maxlength="10" />
            <label class="mupdates__field">
              <span class="mupdates__label">类型</span>
              <select v-model="draft[update.id]!.type" class="mupdates__select">
                <option v-for="type in TYPES" :key="type" :value="type">{{ type }}</option>
              </select>
            </label>
            <label class="mupdates__field">
              <span class="mupdates__label">关联服务</span>
              <select v-model="draft[update.id]!.serviceId" class="mupdates__select">
                <option :value="null">（无）</option>
                <option v-for="serviceId in serviceIds" :key="serviceId" :value="serviceId">
                  {{ serviceId }}
                </option>
              </select>
            </label>
            <DsInput v-model="draft[update.id]!.version" label="版本（可选）" :maxlength="40" />
          </div>
          <div class="mupdates__row">
            <DsInput v-model="draft[update.id]!.title.zhCN" label="标题（zh-CN）" />
            <DsInput v-model="draft[update.id]!.title.enUS" label="标题（en-US）" />
          </div>
          <div class="mupdates__row">
            <DsInput v-model="draft[update.id]!.summary.zhCN" label="摘要（zh-CN）" />
            <DsInput v-model="draft[update.id]!.summary.enUS" label="摘要（en-US）" />
          </div>
          <DsInput
            v-model="draft[update.id]!.url"
            label="链接（https://*.digitalscopelab.com，可选）"
          />

          <div class="mupdates__actions">
            <DsButton :disabled="saving" @click="save(update)">
              {{ saving ? '保存中…' : '保存' }}
            </DsButton>
            <button type="button" class="mupdates__danger" @click="remove(update)">删除</button>
          </div>
        </div>
      </details>
    </div>
  </AdminLayout>
</template>

<style scoped>
.mupdates {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mupdates__toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
}

.mupdates__hint {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.mupdates__error {
  font-size: 13px;
  color: #b42318;
}

.mupdates__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.mupdates__card {
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  background-color: var(--ds-color-surface);
  overflow: hidden;
}

.mupdates__summary {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  cursor: pointer;
  font-size: 13.5px;
}

.mupdates__summary code {
  font-family: var(--ds-font-mono);
  font-size: 12px;
}

.mupdates__type {
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
  border: 1px solid var(--ds-color-line);
  border-radius: 5px;
  padding: 1px 7px;
}

.mupdates__service {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
  color: var(--ds-color-primary-strong);
}

.mupdates__form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 16px 16px;
  border-top: 1px solid var(--ds-color-line);
}

.mupdates__row {
  display: flex;
  gap: 10px;
}

.mupdates__row > * {
  flex: 1;
  min-width: 0;
}

.mupdates__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.mupdates__label {
  font-size: 12px;
  color: var(--ds-color-text-secondary);
}

.mupdates__select {
  padding: 9px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 13px;
}

.mupdates__actions {
  display: flex;
  gap: 10px;
}

.mupdates__danger {
  padding: 8px 14px;
  border: 1px solid #fecdca;
  border-radius: 9px;
  background: none;
  color: #b42318;
  font-size: 12.5px;
  cursor: pointer;
}
</style>
