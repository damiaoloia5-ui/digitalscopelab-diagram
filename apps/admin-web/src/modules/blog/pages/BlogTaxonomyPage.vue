<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogCategoryItem, BlogTagItem } from '@digitalscopelab/types'

import { createBlogTag, listBlogTaxonomy, mergeBlogTags, updateBlogTaxonomy } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'
import AdminLayout from '@/layouts/AdminLayout.vue'

import { useBlogCommands } from '../composables/useBlogCommands'
import '../styles/authoring.css'

/**
 * Blog 分类与标签（Authoring v1 Phase H 升级）：
 * - 分类：重命名 / 描述 / 排序（原有能力保留）；
 * - 标签：搜索过滤 + 显式创建 + 重命名 + 合并（POST /taxonomy/tags/merge，
 *   服务端事务迁移引用并删除源标签）。
 */

useBlogCommands()

const categories = ref<BlogCategoryItem[]>([])
const tags = ref<BlogTagItem[]>([])
const loading = ref(true)
const actionError = ref<string | null>(null)
const notice = ref<string | null>(null)

const tagSearch = ref('')
const newTagName = ref('')
const creatingTag = ref(false)

const mergeDialog = ref<null | { from: BlogTagItem; toId: string }>(null)
const merging = ref(false)

let noticeTimer: ReturnType<typeof setTimeout> | null = null

function showNotice(text: string): void {
  notice.value = text
  if (noticeTimer !== null) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    notice.value = null
  }, 5000)
}

const filteredTags = computed(() => {
  const q = tagSearch.value.trim().toLowerCase()
  if (q.length === 0) return tags.value
  return tags.value.filter(
    (tag) => tag.name.toLowerCase().includes(q) || tag.slug.toLowerCase().includes(q),
  )
})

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

async function createTag(): Promise<void> {
  const name = newTagName.value.trim()
  if (name.length === 0) {
    actionError.value = '标签名不能为空'
    return
  }
  creatingTag.value = true
  actionError.value = null
  try {
    await createBlogTag({ name })
    newTagName.value = ''
    showNotice(`标签「${name}」已创建`)
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creatingTag.value = false
  }
}

function openMerge(from: BlogTagItem): void {
  const target = tags.value.find((tag) => tag.id !== from.id)
  mergeDialog.value = { from, toId: target?.id ?? '' }
}

async function confirmMerge(): Promise<void> {
  const dialog = mergeDialog.value
  if (dialog === null || dialog.toId.length === 0) return
  merging.value = true
  actionError.value = null
  try {
    const result = await mergeBlogTags({ fromId: dialog.from.id, toId: dialog.toId })
    showNotice(
      `已合并「${dialog.from.name}」→「${tags.value.find((tag) => tag.id === dialog.toId)?.name ?? dialog.toId}」（迁移 ${result.movedPosts} 篇文章）`,
    )
    mergeDialog.value = null
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '合并失败'
  } finally {
    merging.value = false
  }
}

onMounted(() => {
  void load()
  registerCommands('blog-taxonomy-page', [
    {
      id: 'taxonomy-reload',
      label: '刷新分类与标签',
      group: '分类标签',
      keywords: 'taxonomy reload refresh',
      run: () => void load(),
    },
  ])
})
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 分类与标签</template>

    <div class="authoring">
      <div class="au-page">
        <p v-if="actionError !== null" class="pe-error" role="alert">{{ actionError }}</p>
        <div v-if="notice !== null" class="pe-banner pe-banner--draft" role="status">
          <span class="pe-banner__text pe-banner__text--draft">{{ notice }}</span>
        </div>
        <div v-if="loading" class="btax__state">加载中…</div>

        <template v-else>
          <section class="au-section">
            <p class="au-section-label">categories（{{ categories.length }}）</p>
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

          <section class="au-section">
            <p class="au-section-label">tags（{{ filteredTags.length }}/{{ tags.length }}）</p>

            <div class="btax__bar">
              <input
                v-model="tagSearch"
                class="btax__search"
                type="search"
                placeholder="搜索标签名 / slug…"
                maxlength="60"
              />
              <input
                v-model="newTagName"
                class="btax__search"
                type="text"
                placeholder="新标签名…"
                maxlength="60"
                @keydown.enter="createTag"
              />
              <button
                type="button"
                class="au-mini-btn au-mini-btn--primary"
                :disabled="creatingTag || newTagName.trim().length === 0"
                @click="createTag"
              >
                {{ creatingTag ? '创建中…' : '创建标签' }}
              </button>
            </div>

            <div class="btax__tags">
              <span v-for="tag in filteredTags" :key="tag.id" class="btax__tag">
                {{ tag.name }}
                <code>{{ tag.postCount }}</code>
                <input
                  class="btax__tag-rename"
                  placeholder="重命名"
                  @keyup.enter="
                    save('tag', tag.id, { name: ($event.target as HTMLInputElement).value })
                  "
                />
                <button
                  type="button"
                  class="btax__tag-merge"
                  :disabled="tags.length < 2"
                  title="合并到其他标签（迁移引用并删除本标签）"
                  @click="openMerge(tag)"
                >
                  合并
                </button>
              </span>
            </div>
            <p v-if="tags.length === 0" class="btax__empty">暂无标签（保存文章时按名称自动创建）</p>
            <p v-else-if="filteredTags.length === 0" class="btax__empty">无匹配标签</p>
          </section>
        </template>
      </div>
    </div>

    <!-- 合并对话框 -->
    <div
      v-if="mergeDialog !== null"
      class="imp-picker-mask"
      @click="mergeDialog = null"
      @keydown.esc="mergeDialog = null"
    ></div>
    <div v-if="mergeDialog !== null" class="imp-picker" role="dialog" aria-modal="true">
      <header class="imp-picker__head">
        <span class="au-section-label">merge tag</span>
        <button type="button" class="au-mini-btn" @click="mergeDialog = null">取消</button>
      </header>
      <p class="ins-hint">
        将「{{ mergeDialog.from.name }}」（{{ mergeDialog.from.postCount }} 篇引用）合并到目标标签：
        引用会迁移到目标标签，重复引用去重，随后删除源标签（服务端事务完成）。
      </p>
      <select v-model="mergeDialog.toId" class="btax__merge-select">
        <option value="" disabled>选择目标标签…</option>
        <option
          v-for="tag in tags.filter((t) => t.id !== mergeDialog?.from.id)"
          :key="tag.id"
          :value="tag.id"
        >
          {{ tag.name }}（{{ tag.postCount }} 篇）
        </option>
      </select>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px">
        <button type="button" class="au-mini-btn" @click="mergeDialog = null">取消</button>
        <button
          type="button"
          class="au-mini-btn au-mini-btn--primary"
          :disabled="merging || mergeDialog.toId.length === 0"
          @click="confirmMerge"
        >
          {{ merging ? '合并中…' : '确认合并' }}
        </button>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.btax__state {
  padding: 48px 0;
  text-align: center;
  color: var(--au-text-muted);
}

.btax__table {
  width: 100%;
  border-collapse: collapse;
  background-color: var(--au-surface);
  border: 1px solid var(--au-line);
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
  font-size: 13px;
}

.btax__table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--au-text-muted);
  padding: 10px 14px;
  background-color: var(--au-canvas);
  border-bottom: 1px solid var(--au-line);
}

.btax__table td {
  padding: 8px 14px;
  border-bottom: 1px solid var(--au-line);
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
  color: inherit;
}

.btax__input:hover,
.btax__input:focus {
  border-color: var(--au-line);
  background-color: var(--au-surface);
}

.btax__input--narrow {
  width: 64px;
}

.btax__bar {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.btax__search {
  flex: 1;
  min-width: 200px;
  padding: 7px 12px;
  border: 1px solid var(--au-line);
  border-radius: 8px;
  font-size: 13px;
  background-color: var(--au-surface);
  color: var(--au-text);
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
  border: 1px solid var(--au-line);
  border-radius: 9px;
  background-color: var(--au-surface);
  font-size: 12.5px;
  color: var(--au-text);
}

.btax__tag code {
  font-family: var(--ds-font-mono);
  font-size: 11px;
  color: var(--au-text-muted);
}

.btax__tag-rename {
  width: 88px;
  padding: 3px 8px;
  border: 1px solid var(--au-line);
  border-radius: 6px;
  font-size: 11.5px;
  background-color: var(--au-surface-2);
  color: inherit;
}

.btax__tag-merge {
  padding: 3px 8px;
  border: 1px solid var(--au-line);
  border-radius: 6px;
  font-size: 11.5px;
  background-color: transparent;
  color: var(--au-text-secondary);
  cursor: pointer;
}

.btax__tag-merge:hover:not(:disabled) {
  border-color: var(--au-accent);
  color: var(--au-accent);
}

.btax__tag-merge:disabled {
  opacity: 0.4;
  cursor: default;
}

.btax__empty {
  font-size: 12.5px;
  color: var(--au-text-muted);
  padding: 8px 0;
}

.btax__merge-select {
  width: 100%;
  margin-top: 12px;
  padding: 8px 12px;
  border: 1px solid var(--au-line);
  border-radius: 8px;
  font-size: 13px;
  background-color: var(--au-surface);
  color: var(--au-text);
}
</style>
