<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogCategoryItem, BlogTagItem } from '@digitalscopelab/types'

import { listBlogTaxonomy, updateBlogTaxonomy } from '@/api/blog'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** Blog 分类与标签管理：重命名（slug 同步推导）与描述 */

const categories = ref<BlogCategoryItem[]>([])
const tags = ref<BlogTagItem[]>([])
const loading = ref(true)
const actionError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const data = await listBlogTaxonomy()
    categories.value = data.categories
    tags.value = data.tags
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function save(
  kind: 'category' | 'tag',
  id: string,
  patch: { name?: string; description?: string | null; order?: number },
): Promise<void> {
  actionError.value = null
  try {
    await updateBlogTaxonomy(kind, id, patch)
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '保存失败'
  }
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 分类与标签</template>

    <div class="btax">
      <p v-if="actionError !== null" class="btax__error" role="alert">{{ actionError }}</p>
      <div v-if="loading" class="btax__state">加载中…</div>

      <template v-else>
        <section class="btax__section">
          <h2 class="btax__title">分类（{{ categories.length }}）</h2>
          <table class="btax__table">
            <thead>
              <tr>
                <th>名称</th>
                <th>slug</th>
                <th>文章数</th>
                <th>排序</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="category in categories" :key="category.id">
                <td>
                  <input
                    class="btax__input"
                    :value="category.name"
                    @change="
                      save('category', category.id, {
                        name: ($event.target as HTMLInputElement).value,
                      })
                    "
                  />
                </td>
                <td>
                  <code>{{ category.slug }}</code>
                </td>
                <td>{{ category.postCount }}</td>
                <td>
                  <input
                    class="btax__input btax__input--narrow"
                    type="number"
                    :value="category.order"
                    @change="
                      save('category', category.id, {
                        order: Number(($event.target as HTMLInputElement).value),
                      })
                    "
                  />
                </td>
              </tr>
              <tr v-if="categories.length === 0">
                <td colspan="4" class="btax__empty">暂无分类（保存文章时按名称自动创建）</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="btax__section">
          <h2 class="btax__title">标签（{{ tags.length }}）</h2>
          <div class="btax__tags">
            <span v-for="tag in tags" :key="tag.id" class="btax__tag">
              {{ tag.name }}
              <code>{{ tag.postCount }}</code>
              <input
                class="btax__tag-rename"
                placeholder="重命名"
                @keyup.enter="
                  save('tag', tag.id, { name: ($event.target as HTMLInputElement).value })
                "
              />
            </span>
          </div>
          <p v-if="tags.length === 0" class="btax__empty">暂无标签（保存文章时按名称自动创建）</p>
        </section>
      </template>
    </div>
  </AdminLayout>
</template>

<style scoped>
.btax {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.btax__error {
  font-size: 13px;
  color: #b42318;
}

.btax__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.btax__section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.btax__title {
  font-size: 14px;
}

.btax__table {
  width: 100%;
  border-collapse: collapse;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
  font-size: 13px;
}

.btax__table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--ds-color-text-muted);
  padding: 10px 14px;
  background-color: var(--ds-color-canvas);
  border-bottom: 1px solid var(--ds-color-line);
}

.btax__table td {
  padding: 8px 14px;
  border-bottom: 1px solid var(--ds-color-line);
}

.btax__table tr:last-child td {
  border-bottom: none;
}

.btax__input {
  width: 100%;
  padding: 6px 10px;
  border: 1px solid transparent;
  border-radius: 7px;
  font-size: 13px;
  background-color: transparent;
}

.btax__input:hover,
.btax__input:focus {
  border-color: var(--ds-color-line);
  background-color: var(--ds-color-surface);
}

.btax__input--narrow {
  width: 64px;
}

.btax__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.btax__tag {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
}

.btax__tag code {
  font-family: var(--ds-font-mono);
  font-size: 11px;
  color: var(--ds-color-text-muted);
}

.btax__tag-rename {
  width: 88px;
  padding: 3px 8px;
  border: 1px solid var(--ds-color-line);
  border-radius: 6px;
  font-size: 11.5px;
}

.btax__empty {
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
  padding: 8px 0;
}
</style>
