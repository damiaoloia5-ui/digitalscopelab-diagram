<script setup lang="ts">
import { ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { ProjectSummary } from '@digitalscopelab/types'
import { DsButton, DsDialog, DsInput } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import DiagramLayout from '@/layouts/DiagramLayout.vue'
import { useI18n } from '@/locales'
import { useProjectsStore } from '@/stores/projects'
import { useUserStore } from '@/stores/user'

/** 我的项目：列表 / 新建 / 重命名 / 删除 / 打开 */

const { t, locale } = useI18n()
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
  return new Date(iso).toLocaleString(locale.value, { dateStyle: 'short', timeStyle: 'short' })
}

function toErrorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : t.value.common.operationFailed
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
  if (!window.confirm(t.value.pages.projects.deleteConfirm.replace('{name}', project.name))) return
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
          <h1 class="projects__title">{{ t.nav.myProjects }}</h1>
          <p class="projects__subtitle">{{ t.pages.projects.subtitle }}</p>
        </div>
        <DsButton v-if="userStore.isLoggedIn" size="sm" @click="createOpen = true">{{
          t.pages.projects.create
        }}</DsButton>
      </header>

      <div v-if="!userStore.initialized" class="projects__state">{{ t.common.loading }}</div>

      <div v-else-if="!userStore.isLoggedIn" class="projects__state projects__state--empty">
        <p>{{ t.pages.projects.loginHint }}</p>
        <DsButton @click="loginOpen = true">{{ t.auth.loginOrRegister }}</DsButton>
      </div>

      <template v-else>
        <p v-if="actionError" class="projects__error" role="alert">{{ actionError }}</p>

        <div v-if="projectsStore.loading" class="projects__state">{{ t.common.loading }}</div>

        <div
          v-else-if="projectsStore.projects.length === 0"
          class="projects__state projects__state--empty"
        >
          <p>{{ t.pages.projects.empty }}</p>
        </div>

        <ul v-else class="projects__list">
          <li v-for="project in projectsStore.projects" :key="project.id" class="projects__item">
            <RouterLink :to="`/projects/${project.id}`" class="projects__item-main">
              <span class="projects__item-name">{{ project.name }}</span>
              <span class="projects__item-meta">
                {{ project.diagramCount }} {{ t.common.diagramCountUnit }} ·
                {{ t.common.updatedPrefix }} {{ formatDate(project.updatedAt) }}
              </span>
            </RouterLink>
            <div class="projects__item-actions">
              <button type="button" @click="startRename(project)">{{ t.common.rename }}</button>
              <button type="button" class="projects__item-danger" @click="handleDelete(project)">
                {{ t.common.delete }}
              </button>
            </div>
          </li>
        </ul>
      </template>

      <DsDialog
        :open="createOpen"
        :title="t.pages.projects.create"
        :width="360"
        @close="createOpen = false"
      >
        <div class="projects__form">
          <DsInput
            v-model="createName"
            :label="t.pages.projects.nameLabel"
            :placeholder="t.pages.projects.namePlaceholder"
            :maxlength="60"
          />
          <DsButton :disabled="createName.trim().length === 0 || creating" @click="handleCreate">
            {{ creating ? t.common.creating : t.pages.projects.submitCreate }}
          </DsButton>
        </div>
      </DsDialog>

      <DsDialog
        :open="renameTarget !== null"
        :title="t.pages.projects.renameTitle"
        :width="360"
        @close="renameTarget = null"
      >
        <div class="projects__form">
          <DsInput v-model="renameName" :label="t.pages.projects.nameLabel" :maxlength="60" />
          <DsButton :disabled="renameName.trim().length === 0" @click="handleRename">{{
            t.common.save
          }}</DsButton>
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
