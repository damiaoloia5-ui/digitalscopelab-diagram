<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostKind, BlogPostListItem, BlogPostStatus } from '@digitalscopelab/types'
import { DsButton, DsTag } from '@digitalscopelab/ui'

import { createBlogPost, listBlogPosts, publishBlogPost, unpublishBlogPost } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'
import AdminLayout from '@/layouts/AdminLayout.vue'

import { useBlogCommands } from '../composables/useBlogCommands'

/** Blog 文章管理：筛选、分页、快速发布/下线、新建草稿 */

const route = useRoute()
const router = useRouter()

useBlogCommands()

const posts = ref<BlogPostListItem[]>([])
const total = ref(0)
const page = ref(1)
const status = ref<BlogPostStatus | ''>('')
const kind = ref<BlogPostKind | ''>('')
const q = ref('')
const loading = ref(false)
const actionError = ref<string | null>(null)
const creating = ref(false)

const STATUS_LABEL: Record<BlogPostStatus, string> = {
  DRAFT: '草稿',
  SCHEDULED: '定时',
  PUBLISHED: '已发布',
  ARCHIVED: '归档',
}

const KIND_LABEL: Record<BlogPostKind, string> = {
  ARTICLE: '文章',
  NOTE: '笔记',
  DEVLOG: '开发日志',
}

/** 写作工作台跳转入口（Draft Health）支持 ?status= 预置筛选 */
function applyQueryStatus(): void {
  const queryStatus = route.query.status
  if (typeof queryStatus === 'string' && queryStatus in STATUS_LABEL) {
    status.value = queryStatus as BlogPostStatus
  }
}

function syncQuery(): void {
  void router.replace({
    query: status.value === '' ? {} : { status: status.value },
  })
}

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const data = await listBlogPosts({
      page: page.value,
      pageSize: 20,
      status: status.value === '' ? undefined : status.value,
      kind: kind.value === '' ? undefined : kind.value,
      q: q.value.length > 0 ? q.value : undefined,
    })
    posts.value = data.items
    total.value = data.total
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function search(): void {
  page.value = 1
  syncQuery()
  void load()
}

async function togglePublish(post: BlogPostListItem): Promise<void> {
  actionError.value = null
  try {
    if (post.status === 'PUBLISHED') {
      if (!window.confirm(`确定下线「${post.title}」？公开端将不再展示。`)) return
      await unpublishBlogPost(post.id)
    } else {
      await publishBlogPost(post.id)
    }
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '操作失败'
  }
}

async function createDraft(): Promise<void> {
  creating.value = true
  actionError.value = null
  try {
    const title = window.prompt('新文章标题：')
    if (title === null || title.trim().length === 0) return
    const created = await createBlogPost({ title: title.trim() })
    void router.push(`/blog/posts/${created.id}`)
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creating.value = false
  }
}

function formatDate(iso: string | null): string {
  if (iso === null) return '—'
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
}

onMounted(() => {
  applyQueryStatus()
  void load()
})

/* 命令面板：当前页文章注册为「打开文章」可搜索命令（Phase J） */
watch(posts, (items) => {
  registerCommands(
    'blog-posts-page',
    items.map((post) => ({
      id: `blog-open-${post.id}`,
      label: `打开文章：${post.title}`,
      group: '文章',
      keywords: `open post ${post.kind} ${post.status} ${post.slug}`,
      run: () => void router.push(`/blog/posts/${post.id}`),
    })),
  )
})
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 文章</template>

    <div class="bposts">
      <div class="bposts__toolbar">
        <select v-model="status" class="bposts__select" @change="search">
          <option value="">全部状态</option>
          <option v-for="(label, value) in STATUS_LABEL" :key="value" :value="value">
            {{ label }}
          </option>
        </select>
        <select v-model="kind" class="bposts__select" @change="search">
          <option value="">全部类型</option>
          <option v-for="(label, value) in KIND_LABEL" :key="value" :value="value">
            {{ label }}
          </option>
        </select>
        <input
          v-model="q"
          class="bposts__search"
          type="search"
          placeholder="搜索标题 / slug"
          @keyup.enter="search"
        />
        <DsButton :disabled="creating" @click="createDraft">
          {{ creating ? '创建中…' : '新建草稿' }}
        </DsButton>
      </div>

      <p v-if="actionError !== null" class="bposts__error" role="alert">{{ actionError }}</p>
      <div v-if="loading" class="bposts__state">加载中…</div>
      <div v-else-if="posts.length === 0" class="bposts__state">暂无文章</div>

      <table v-else class="bposts__table">
        <thead>
          <tr>
            <th>标题</th>
            <th>类型</th>
            <th>状态</th>
            <th>分类 / 标签</th>
            <th>发布时间</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="post in posts" :key="post.id">
            <td>
              <RouterLink :to="`/blog/posts/${post.id}`" class="bposts__title">
                {{ post.pinned ? '📌 ' : '' }}{{ post.title }}
              </RouterLink>
              <div class="bposts__slug">{{ post.slug }} · {{ post.locale }}</div>
            </td>
            <td>{{ KIND_LABEL[post.kind] }}</td>
            <td>
              <DsTag :tone="post.status === 'PUBLISHED' ? 'success' : 'neutral'">
                {{ STATUS_LABEL[post.status] }}
              </DsTag>
            </td>
            <td class="bposts__taxonomy">
              {{ post.category?.name ?? '—' }}
              <span v-if="post.tags.length > 0" class="bposts__tags">
                {{ post.tags.join(' · ') }}
              </span>
            </td>
            <td>{{ formatDate(post.publishedAt) }}</td>
            <td>
              <button type="button" class="bposts__action" @click="togglePublish(post)">
                {{ post.status === 'PUBLISHED' ? '下线' : '发布' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="bposts__pager">
        <button type="button" :disabled="page <= 1" @click="((page -= 1), load())">上一页</button>
        <span>第 {{ page }} 页 · 共 {{ total }} 篇</span>
        <button type="button" :disabled="page * 20 >= total" @click="((page += 1), load())">
          下一页
        </button>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.bposts {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.bposts__toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
}

.bposts__select,
.bposts__search {
  padding: 8px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 13px;
}

.bposts__search {
  flex: 1;
}

.bposts__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
}

.bposts__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.bposts__table {
  width: 100%;
  border-collapse: collapse;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
  font-size: 13px;
}

.bposts__table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--ds-color-text-muted);
  padding: 10px 14px;
  background-color: var(--ds-color-canvas);
  border-bottom: 1px solid var(--ds-color-line);
}

.bposts__table td {
  padding: 11px 14px;
  border-bottom: 1px solid var(--ds-color-line);
  vertical-align: top;
}

.bposts__table tr:last-child td {
  border-bottom: none;
}

.bposts__title {
  font-weight: 600;
  color: var(--ds-color-primary-strong);
  text-decoration: none;
}

.bposts__title:hover {
  text-decoration: underline;
}

.bposts__slug {
  font-family: var(--ds-font-mono);
  font-size: 11px;
  color: var(--ds-color-text-muted);
  margin-top: 2px;
}

.bposts__taxonomy {
  font-size: 12.5px;
}

.bposts__tags {
  color: var(--ds-color-text-muted);
  display: block;
  font-size: 11.5px;
}

.bposts__action {
  padding: 6px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
  cursor: pointer;
}

.bposts__action:hover {
  border-color: var(--ds-color-primary);
  color: var(--ds-color-primary-strong);
}

.bposts__pager {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.bposts__pager button {
  padding: 8px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
  cursor: pointer;
}

.bposts__pager button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
