<script setup lang="ts">
import { ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { ProjectSummary } from '@digitalscopelab/types'
import { DsButton, DsDialog, DsInput } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import { useProjectsStore } from '@/stores/projects'
import { useUserStore } from '@/stores/user'
import DiagramLayout from '@/layouts/DiagramLayout.vue'

/** 我的项目：列表 / 新建 / 重命名 / 删除 / 打开 */

const userStore = useUserStore()
const projectsStore = useProjectsStore()

const createOpen = ref(false)
const createName = ref('')
const creating = ref(false)
const actionError = ref<string | null>(null)
const loginOpen = ref(false)
const renameTarget = ref<ProjectSummary | null>(null)
const renameName = ref('')

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
}

function toErrorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : '操作失败，请稍后重试'
}

async function handleCreate(): Promise<void> {
  const name = createName.value.trim()
  if (name.length === 0) return
  creating.value = true
  actionError.value = null
  try {
    await projectsStore.create(name)
    createOpen.value = false
    createName.value = ''
  } catch (error) {
    actionError.value = toErrorMessage(error)
  } finally {
    creating.value = false
  }
}

function startRename(project: ProjectSummary): void {
  renameTarget.value = project
  renameName.value = project.name
}

async function handleRename(): Promise<void> {
  const target = renameTarget.value
  const name = renameName.value.trim()
  if (target === null || name.length === 0) return
  actionError.value = null
  try {
    await projectsStore.rename(target.id, name)
    renameTarget.value = null
  } catch (error) {
    actionError.value = toErrorMessage(error)
  }
}

async function handleDelete(project: ProjectSummary): Promise<void> {
  if (!window.confirm(`确定删除项目「${project.name}」？其中的图表将一并移除。`)) return
  actionError.value = null
  try {
    await projectsStore.remove(project.id)
  } catch (error) {
    actionError.value = toErrorMessage(error)
  }
}

// 登录态异步初始化：监听而非仅看挂载时刻（避免 fetchMe 未完成时的竞态）
watch(
  () => userStore.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) void projectsStore.load()
  },
  { immediate: true },
)
</script>

<template>
  <DiagramLayout>
    <div class="projects">
      <header class="projects__head">
        <div>
          <h1 class="projects__title">我的项目</h1>
          <p class="projects__subtitle">云端保存的图表项目，登录后跨设备可用</p>
        </div>
        <DsButton v-if="userStore.isLoggedIn" size="sm" @click="createOpen = true"
          >新建项目</DsButton
        >
      </header>

      <div v-if="!userStore.initialized" class="projects__state">加载中…</div>

      <div v-else-if="!userStore.isLoggedIn" class="projects__state projects__state--empty">
        <p>登录后即可保存云端项目</p>
        <DsButton @click="loginOpen = true">登录 / 注册</DsButton>
      </div>

      <template v-else>
        <p v-if="actionError" class="projects__error" role="alert">{{ actionError }}</p>

        <div v-if="projectsStore.loading" class="projects__state">加载中…</div>

        <div
          v-else-if="projectsStore.projects.length === 0"
          class="projects__state projects__state--empty"
        >
          <p>还没有项目——在工作台生成 ER 图后点「保存到云端」，或直接新建一个</p>
        </div>

        <ul v-else class="projects__list">
          <li v-for="project in projectsStore.projects" :key="project.id" class="projects__item">
            <RouterLink :to="`/projects/${project.id}`" class="projects__item-main">
              <span class="projects__item-name">{{ project.name }}</span>
              <span class="projects__item-meta">
                {{ project.diagramCount }} 张图表 · 更新于 {{ formatDate(project.updatedAt) }}
              </span>
            </RouterLink>
            <div class="projects__item-actions">
              <button type="button" @click="startRename(project)">重命名</button>
              <button type="button" class="projects__item-danger" @click="handleDelete(project)">
                删除
              </button>
            </div>
          </li>
        </ul>
      </template>

      <DsDialog :open="createOpen" title="新建项目" :width="360" @close="createOpen = false">
        <div class="projects__form">
          <DsInput
            v-model="createName"
            label="项目名称"
            placeholder="如：毕业设计数据库"
            :maxlength="60"
          />
          <DsButton :disabled="createName.trim().length === 0 || creating" @click="handleCreate">
            {{ creating ? '创建中…' : '创建' }}
          </DsButton>
        </div>
      </DsDialog>

      <DsDialog
        :open="renameTarget !== null"
        title="重命名项目"
        :width="360"
        @close="renameTarget = null"
      >
        <div class="projects__form">
          <DsInput v-model="renameName" label="项目名称" :maxlength="60" />
          <DsButton :disabled="renameName.trim().length === 0" @click="handleRename">保存</DsButton>
        </div>
      </DsDialog>

      <LoginDialog :open="loginOpen" @close="loginOpen = false" @success="projectsStore.load()" />
    </div>
  </DiagramLayout>
</template>

<style scoped>
.projects {
  max-width: 760px;
  margin: 0 auto;
  padding: 36px 0 72px;
}

.projects__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 24px;
}

.projects__title {
  font-size: 22px;
}

.projects__subtitle {
  margin-top: 6px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.projects__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-secondary);
  font-size: 14px;
}

.projects__state--empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}

.projects__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
  margin-bottom: 14px;
}

.projects__list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.projects__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-md);
  background-color: var(--ds-color-surface);
  padding: 14px 16px;
  transition: border-color 0.15s ease;
}

.projects__item:hover {
  border-color: color-mix(in srgb, var(--ds-color-primary) 30%, var(--ds-color-line));
}

.projects__item-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.projects__item-name {
  font-size: 14.5px;
  font-weight: 600;
}

.projects__item-meta {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.projects__item-actions {
  display: flex;
  gap: 12px;
  flex: none;
}

.projects__item-actions button {
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
  cursor: pointer;
}

.projects__item-actions button:hover {
  color: var(--ds-color-text);
}

.projects__item-danger:hover {
  color: #b42318 !important;
}

.projects__form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
