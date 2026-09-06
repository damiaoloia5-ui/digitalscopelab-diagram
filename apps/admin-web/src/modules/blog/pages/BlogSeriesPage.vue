<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogSeriesItem } from '@digitalscopelab/types'
import { DsButton, DsInput } from '@digitalscopelab/ui'

import { createBlogSeries, listBlogSeries, updateBlogSeries } from '@/api/blog'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** Blog 系列管理：创建、调整总集数 */

const series = ref<BlogSeriesItem[]>([])
const loading = ref(true)
const actionError = ref<string | null>(null)
const creating = ref(false)
const creatingForm = ref({ title: '', slug: '', total: '' })

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const data = await listBlogSeries()
    series.value = data.items
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function create(): Promise<void> {
  const title = creatingForm.value.title.trim()
  if (title.length === 0) {
    actionError.value = '系列标题不能为空'
    return
  }
  creating.value = true
  actionError.value = null
  try {
    await createBlogSeries({
      title,
      slug: creatingForm.value.slug.trim().length > 0 ? creatingForm.value.slug.trim() : undefined,
      total: creatingForm.value.total.trim().length > 0 ? Number(creatingForm.value.total) : 0,
    })
    creatingForm.value = { title: '', slug: '', total: '' }
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creating.value = false
  }
}

async function saveTotal(entry: BlogSeriesItem, event: Event): Promise<void> {
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isFinite(value) || value < 0) return
  actionError.value = null
  try {
    await updateBlogSeries(entry.id, { total: value })
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '保存失败'
  }
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 系列</template>

    <div class="bseries">
      <p v-if="actionError !== null" class="bseries__error" role="alert">{{ actionError }}</p>
      <div v-if="loading" class="bseries__state">加载中…</div>
      <div v-else-if="series.length === 0" class="bseries__state">暂无系列</div>

      <table v-else class="bseries__table">
        <thead>
          <tr>
            <th>系列</th>
            <th>slug</th>
            <th>已发布 / 总集数</th>
            <th>更新时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in series" :key="entry.id">
            <td class="bseries__title">{{ entry.title }}</td>
            <td>
              <code>{{ entry.slug }}</code>
            </td>
            <td>
              {{ entry.publishedCount }} /
              <input
                class="bseries__total"
                type="number"
                min="0"
                :value="entry.total"
                @change="saveTotal(entry, $event)"
              />
            </td>
            <td>{{ new Date(entry.updatedAt).toLocaleDateString('zh-CN') }}</td>
          </tr>
        </tbody>
      </table>

      <div class="bseries__create">
        <DsInput v-model="creatingForm.title" label="新系列标题" :maxlength="200" />
        <DsInput
          v-model="creatingForm.slug"
          label="slug（留空则需英文标题推导）"
          :maxlength="200"
        />
        <DsInput v-model="creatingForm.total" label="计划总集数（可选）" :maxlength="3" />
        <DsButton :disabled="creating" @click="create">
          {{ creating ? '创建中…' : '创建系列' }}
        </DsButton>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.bseries {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bseries__error {
  font-size: 13px;
  color: #b42318;
}

.bseries__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.bseries__table {
  width: 100%;
  border-collapse: collapse;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
  font-size: 13px;
}

.bseries__table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--ds-color-text-muted);
  padding: 10px 14px;
  background-color: var(--ds-color-canvas);
  border-bottom: 1px solid var(--ds-color-line);
}

.bseries__table td {
  padding: 11px 14px;
  border-bottom: 1px solid var(--ds-color-line);
}

.bseries__table tr:last-child td {
  border-bottom: none;
}

.bseries__title {
  font-weight: 600;
}

.bseries__total {
  width: 64px;
  padding: 5px 8px;
  border: 1px solid var(--ds-color-line);
  border-radius: 7px;
  font-size: 12.5px;
}

.bseries__create {
  display: flex;
  gap: 10px;
  align-items: flex-end;
  border-top: 1px solid var(--ds-color-line);
  padding-top: 16px;
}

.bseries__create > :first-child {
  flex: 2;
}

.bseries__create > :nth-child(2) {
  flex: 2;
}
</style>
