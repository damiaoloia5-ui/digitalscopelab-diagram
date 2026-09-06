<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { DiagramSummary, ProjectSummary } from '@digitalscopelab/types'
import { DsButton, DsTag } from '@digitalscopelab/ui'

import { useProjectsStore } from '@/stores/projects'
import DiagramLayout from '@/layouts/DiagramLayout.vue'

/** 项目详情：图表列表 / 打开（进入工作台）/ 删除 */

const route = useRoute()
const projectsStore = useProjectsStore()

const project = ref<ProjectSummary | null>(null)
const diagrams = ref<DiagramSummary[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const projectId = String(route.params.id)
    const list = await projectsStore.listDiagrams(projectId)
    diagrams.value = list
    // 项目名来自列表（避免额外端点）；直接拉取失败时退化为通用标题
    const fromList = projectsStore.projects.find((item) => item.id === projectId)
    if (fromList !== undefined) {
      project.value = fromList
    } else {
      await projectsStore.load()
      project.value = projectsStore.projects.find((item) => item.id === projectId) ?? null
    }
  } catch (error) {
    loadError.value =
      error instanceof ApiClientError && error.status === 404
        ? '项目不存在或无权访问'
        : '加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

async function handleDelete(diagram: DiagramSummary): Promise<void> {
  if (!window.confirm(`确定删除图表「${diagram.title}」？`)) return
  actionError.value = null
  try {
    await projectsStore.removeDiagram(diagram.id)
    await load()
  } catch (error) {
    actionError.value = error instanceof ApiClientError ? error.message : '删除失败'
  }
}

onMounted(() => void load())

const DIAGRAM_TYPE_LABELS: Record<string, string> = {
  ER: 'ER 图',
  UML_CLASS: '类图',
  UML_USE_CASE: '用例图',
  UML_SEQUENCE: '时序图',
  UML_ACTIVITY: '活动图',
  FLOWCHART: '流程图',
  DFD: 'DFD',
  ARCHITECTURE: '架构图',
  FUNCTIONAL_MODULE: '功能结构图',
}

const DIAGRAM_EDITOR_PATHS: Record<string, string> = {
  ER: '/sql-to-er-diagram',
  UML_CLASS: '/diagram/uml-class',
  UML_USE_CASE: '/diagram/uml-use-case',
  UML_SEQUENCE: '/diagram/uml-sequence',
  UML_ACTIVITY: '/diagram/uml-activity',
  FLOWCHART: '/diagram/flowchart',
  DFD: '/diagram/dfd',
  ARCHITECTURE: '/diagram/architecture',
  FUNCTIONAL_MODULE: '/diagram/functional-module',
}

function diagramTypeLabel(type: string): string {
  return DIAGRAM_TYPE_LABELS[type] ?? type
}

function diagramEditorPath(diagram: DiagramSummary): string {
  const base = DIAGRAM_EDITOR_PATHS[diagram.type] ?? '/sql-to-er-diagram'
  return `${base}?diagram=${diagram.id}`
}
</script>

<template>
  <DiagramLayout>
    <div class="detail">
      <nav class="detail__crumb" aria-label="面包屑">
        <RouterLink to="/projects">我的项目</RouterLink>
        <span aria-hidden="true">/</span>
        <span>{{ project?.name ?? '…' }}</span>
      </nav>

      <header class="detail__head">
        <div>
          <h1 class="detail__title">{{ project?.name ?? '项目' }}</h1>
          <p v-if="project" class="detail__subtitle">
            {{ diagrams.length }} 张图表 · 创建于 {{ formatDate(project.createdAt) }}
          </p>
        </div>
        <DsButton variant="secondary" size="sm" href="/sql-to-er-diagram" external
          >去工作台新建</DsButton
        >
      </header>

      <div v-if="loading" class="detail__state">加载中…</div>
      <div v-else-if="loadError !== null" class="detail__state detail__state--error">
        {{ loadError }}
        <RouterLink to="/projects" class="detail__back">返回项目列表</RouterLink>
      </div>

      <template v-else>
        <p v-if="actionError" class="detail__error" role="alert">{{ actionError }}</p>

        <div v-if="diagrams.length === 0" class="detail__state">
          项目内还没有图表。在工作台生成后选择「保存到云端」即可归入本项目。
        </div>

        <ul v-else class="detail__list">
          <li v-for="diagram in diagrams" :key="diagram.id" class="detail__item">
            <RouterLink :to="diagramEditorPath(diagram)" class="detail__item-main">
              <span class="detail__item-title">{{ diagram.title }}</span>
              <span class="detail__item-meta">更新于 {{ formatDate(diagram.updatedAt) }}</span>
            </RouterLink>
            <div class="detail__item-side">
              <DsTag>{{ diagramTypeLabel(diagram.type) }}</DsTag>
              <button type="button" class="detail__item-danger" @click="handleDelete(diagram)">
                删除
              </button>
            </div>
          </li>
        </ul>
      </template>
    </div>
  </DiagramLayout>
</template>

<style scoped>
.detail {
  max-width: 760px;
  margin: 0 auto;
  padding: 32px 0 72px;
}

.detail__crumb {
  display: flex;
  gap: 8px;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
  margin-bottom: 18px;
}

.detail__crumb a:hover {
  color: var(--ds-color-primary);
}

.detail__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 22px;
}

.detail__title {
  font-size: 21px;
}

.detail__subtitle {
  margin-top: 5px;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

.detail__state {
  padding: 44px 0;
  text-align: center;
  color: var(--ds-color-text-secondary);
  font-size: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.detail__state--error {
  color: #b42318;
}

.detail__back {
  font-size: 13px;
  color: var(--ds-color-primary);
}

.detail__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
  margin-bottom: 14px;
}

.detail__list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.detail__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-md);
  background-color: var(--ds-color-surface);
  padding: 13px 16px;
}

.detail__item-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.detail__item-title {
  font-size: 14px;
  font-weight: 600;
}

.detail__item-meta {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.detail__item-side {
  display: flex;
  align-items: center;
  gap: 12px;
}

.detail__item-danger {
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
  cursor: pointer;
}

.detail__item-danger:hover {
  color: #b42318;
}
</style>
