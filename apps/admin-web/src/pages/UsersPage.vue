<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { AdminUserItem } from '@digitalscopelab/types'
import { DsTag } from '@digitalscopelab/ui'

import { api } from '@/api'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** 用户管理：搜索、列表（脱敏）、封禁/解封 */

const users = ref<AdminUserItem[]>([])
const total = ref(0)
const page = ref(1)
const search = ref('')
const loading = ref(false)
const actionError = ref<string | null>(null)

const PROVIDER_LABEL: Record<string, string> = { PHONE: '手机', WECHAT: '微信', EMAIL: '邮箱' }

async function load(): Promise<void> {
  loading.value = true
  actionError.value = null
  try {
    const params = new URLSearchParams({ page: String(page.value), pageSize: '20' })
    if (search.value.length > 0) params.set('search', search.value)
    const data = await api.get<{ items: AdminUserItem[]; total: number }>(
      `/api/v1/admin/users?${params.toString()}`,
    )
    users.value = data.items
    total.value = data.total
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

async function toggleStatus(user: AdminUserItem): Promise<void> {
  const next = user.status === 'BANNED' ? 'ACTIVE' : 'BANNED'
  if (
    next === 'BANNED' &&
    !window.confirm(`确定封禁「${user.displayName ?? user.id}」？将吊销其全部会话。`)
  ) {
    return
  }
  try {
    await api.patch(`/api/v1/admin/users/${user.id}/status`, { status: next })
    await load()
  } catch (thrown) {
    actionError.value = thrown instanceof ApiClientError ? thrown.message : '操作失败'
  }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>用户</template>

    <div class="users">
      <div class="users__toolbar">
        <input
          v-model="search"
          class="users__search"
          type="search"
          placeholder="搜索手机号 / 昵称（脱敏显示）"
          @keyup.enter="((page = 1), load())"
        />
        <button type="button" class="users__button" @click="((page = 1), load())">搜索</button>
        <span class="users__total">共 {{ total }} 位用户</span>
      </div>

      <p v-if="actionError !== null" class="users__error" role="alert">{{ actionError }}</p>
      <div v-if="loading" class="users__state">加载中…</div>

      <table v-else class="users__table">
        <thead>
          <tr>
            <th>用户</th>
            <th>身份</th>
            <th>项目</th>
            <th>注册时间</th>
            <th>状态</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in users" :key="user.id">
            <td>
              <div class="users__name">{{ user.displayName ?? '（未命名）' }}</div>
              <div class="users__id">{{ user.id }}</div>
            </td>
            <td>
              <span
                v-for="identity in user.identities"
                :key="identity.provider"
                class="users__identity"
              >
                {{ PROVIDER_LABEL[identity.provider] ?? identity.provider }}
                <code>{{ identity.identifier }}</code>
              </span>
            </td>
            <td>{{ user.projectCount }}</td>
            <td>{{ formatDate(user.createdAt) }}</td>
            <td>
              <DsTag :tone="user.status === 'BANNED' ? 'warning' : 'success'" dot>
                {{ user.status === 'BANNED' ? '已封禁' : '正常' }}
              </DsTag>
              <DsTag v-if="user.role === 'ADMIN'" tone="info">管理员</DsTag>
            </td>
            <td class="users__action">
              <button
                type="button"
                :class="user.status === 'BANNED' ? 'users__unban' : 'users__ban'"
                @click="toggleStatus(user)"
              >
                {{ user.status === 'BANNED' ? '解封' : '封禁' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>

      <div class="users__pager">
        <button
          type="button"
          class="users__button"
          :disabled="page <= 1"
          @click="((page -= 1), load())"
        >
          上一页
        </button>
        <span>第 {{ page }} 页</span>
        <button
          type="button"
          class="users__button"
          :disabled="page * 20 >= total"
          @click="((page += 1), load())"
        >
          下一页
        </button>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.users {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.users__toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
}

.users__search {
  flex: 1;
  max-width: 320px;
  padding: 9px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  font-size: 13px;
}

.users__search:focus {
  outline: none;
  border-color: var(--ds-color-primary);
  box-shadow: 0 0 0 3px var(--ds-color-primary-soft);
}

.users__button {
  padding: 9px 14px;
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  background-color: var(--ds-color-surface);
  font-size: 13px;
  cursor: pointer;
}

.users__button:disabled {
  opacity: 0.5;
  cursor: default;
}

.users__total {
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

.users__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
}

.users__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.users__table {
  width: 100%;
  border-collapse: collapse;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  overflow: hidden;
  font-size: 13px;
}

.users__table th {
  text-align: left;
  font-weight: 600;
  font-size: 12px;
  color: var(--ds-color-text-muted);
  padding: 10px 14px;
  background-color: var(--ds-color-canvas);
  border-bottom: 1px solid var(--ds-color-line);
}

.users__table td {
  padding: 11px 14px;
  border-bottom: 1px solid var(--ds-color-line);
  vertical-align: top;
}

.users__table tr:last-child td {
  border-bottom: none;
}

.users__name {
  font-weight: 600;
}

.users__id {
  font-family: var(--ds-font-mono);
  font-size: 11px;
  color: var(--ds-color-text-muted);
}

.users__identity {
  display: block;
  font-size: 12px;
  color: var(--ds-color-text-secondary);
  margin-bottom: 2px;
}

.users__identity code {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
}

.users__action button {
  border: none;
  background: none;
  font-size: 12.5px;
  cursor: pointer;
}

.users__ban {
  color: #b42318;
}

.users__unban {
  color: var(--ds-color-teal);
}

.users__pager {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}
</style>
