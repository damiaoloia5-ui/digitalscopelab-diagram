<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { ProjectSummary } from '@digitalscopelab/types'
import { DsButton, DsDialog, DsInput } from '@digitalscopelab/ui'

import { api } from '@/api'
import { useEditorStore } from '@/stores/editor'

/**
 * 保存到云端对话框：选择项目（或新建）+ 图表标题 → saveAsCloudDiagram。
 */

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; saved: [diagramId: string] }>()

const editor = useEditorStore()

const projects = ref<ProjectSummary[]>([])
const loading = ref(false)
const selectedProjectId = ref('')
const title = ref('')
const newProjectName = ref('')
const creatingProject = ref(false)
const error = ref<string | null>(null)

const canSave = computed(
  () =>
    selectedProjectId.value.length > 0 &&
    title.value.trim().length > 0 &&
    !editor.cloudSaving &&
    !creatingProject.value,
)

async function loadProjects(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const data = await api.get<{ items: ProjectSummary[] }>('/api/v1/projects?pageSize=50')
    projects.value = data.items
    if (data.items.length > 0) selectedProjectId.value = data.items[0]?.id ?? ''
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '项目列表加载失败'
  } finally {
    loading.value = false
  }
}

async function handleCreateProject(): Promise<void> {
  const name = newProjectName.value.trim()
  if (name.length === 0) return
  creatingProject.value = true
  error.value = null
  try {
    const project = await api.post<ProjectSummary>('/api/v1/projects', { name })
    projects.value = [project, ...projects.value]
    selectedProjectId.value = project.id
    newProjectName.value = ''
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '创建项目失败'
  } finally {
    creatingProject.value = false
  }
}

async function handleSave(): Promise<void> {
  const documentTitle = title.value.trim() || editor.document?.metadata.name || '未命名 ER 图'
  const ok = await editor.saveAsCloudDiagram(selectedProjectId.value, documentTitle)
  if (ok) {
    const diagramId = editor.cloudDiagram?.id
    title.value = ''
    emit('close')
    if (diagramId !== undefined) emit('saved', diagramId)
  } else {
    error.value = editor.cloudError ?? '保存失败'
  }
}

onMounted(() => {
  if (props.open) void loadProjects()
})
</script>

<template>
  <DsDialog :open="open" title="保存到云端" :width="420" @close="emit('close')">
    <div class="save-cloud">
      <div v-if="loading" class="save-cloud__hint">加载项目中…</div>

      <template v-else>
        <div class="save-cloud__section">
          <span class="save-cloud__label">选择项目</span>
          <div v-if="projects.length === 0" class="save-cloud__empty">还没有项目，先创建一个：</div>
          <div v-else class="save-cloud__projects">
            <button
              v-for="project in projects"
              :key="project.id"
              type="button"
              class="save-cloud__project"
              :class="{ 'save-cloud__project--active': project.id === selectedProjectId }"
              @click="selectedProjectId = project.id"
            >
              {{ project.name }}
            </button>
          </div>
          <div class="save-cloud__new">
            <DsInput v-model="newProjectName" placeholder="新项目名称" :maxlength="60" />
            <DsButton
              variant="secondary"
              size="sm"
              :disabled="newProjectName.trim().length === 0 || creatingProject"
              @click="handleCreateProject"
            >
              {{ creatingProject ? '创建中…' : '新建' }}
            </DsButton>
          </div>
        </div>

        <DsInput
          v-model="title"
          label="图表标题"
          placeholder="如：选课系统 ER 图"
          :maxlength="60"
        />

        <p v-if="error" class="save-cloud__error" role="alert">{{ error }}</p>

        <DsButton :disabled="!canSave" @click="handleSave">
          {{ editor.cloudSaving ? '保存中…' : '保存' }}
        </DsButton>
      </template>
    </div>
  </DsDialog>
</template>

<style scoped>
.save-cloud {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.save-cloud__hint {
  font-size: 13px;
  color: var(--ds-color-text-muted);
  text-align: center;
  padding: 16px 0;
}

.save-cloud__label {
  font-size: 13px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
}

.save-cloud__section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.save-cloud__empty {
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

.save-cloud__projects {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-height: 132px;
  overflow-y: auto;
}

.save-cloud__project {
  padding: 6px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background-color: var(--ds-color-surface);
  font-size: 13px;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.save-cloud__project--active {
  border-color: var(--ds-color-primary);
  color: var(--ds-color-primary-strong);
  background-color: var(--ds-color-primary-soft);
}

.save-cloud__new {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}

.save-cloud__new > :first-child {
  flex: 1;
}

.save-cloud__error {
  font-size: 12.5px;
  color: #b42318;
}
</style>
