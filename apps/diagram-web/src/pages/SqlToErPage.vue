<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { DsButton } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import SaveToCloudDialog from '@/components/SaveToCloudDialog.vue'
import { tracker } from '@digitalscopelab/analytics'

import { exportJson, exportPng, exportSvg } from '@/services/export'
import {
  buildExportSvg,
  downloadPng as downloadGraphPng,
  downloadSvg as downloadGraphSvg,
  exportFilename,
} from '@/services/graph-export'
import { chenBounds } from '@/services/chen-layout'
import { projectChen } from '@digitalscopelab/diagram-core'
import { SQL_EXAMPLES } from '@/config/examples'

import ErCanvas from '@/components/er/ErCanvas.vue'
import SqlIssueSummary from '@/components/SqlIssueSummary.vue'
import ShortcutsHelp from '@/components/common/ShortcutsHelp.vue'
import PropertyPanel from '@/components/er/PropertyPanel.vue'
import DiagramLayout from '@/layouts/DiagramLayout.vue'
import { useI18n } from '@/locales'
import { useEditorStore } from '@/stores/editor'
import { useUserStore } from '@/stores/user'

/**
 * SQL → ER 工作台（游客可直接使用，无需登录）。
 * 左：SQL 输入与解析反馈；右：画布。
 */

const { t, locale } = useI18n()
const editor = useEditorStore()
const userStore = useUserStore()
const loginOpen = ref(false)

const SAMPLE_SQL = `CREATE TABLE teachers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(40) NOT NULL COMMENT '姓名',
  title ENUM('助教', '讲师', '副教授', '教授') DEFAULT '讲师',
  PRIMARY KEY (id)
) COMMENT='教师';

CREATE TABLE courses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  code VARCHAR(20) NOT NULL COMMENT '课程编号',
  name VARCHAR(80) NOT NULL,
  credit DECIMAL(3,1) NOT NULL DEFAULT 2.0,
  teacher_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uk_code (code),
  CONSTRAINT fk_course_teacher FOREIGN KEY (teacher_id) REFERENCES teachers (id)
) COMMENT='课程';

CREATE TABLE students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '学号',
  name VARCHAR(40) NOT NULL,
  grade SMALLINT UNSIGNED NOT NULL DEFAULT 2026,
  PRIMARY KEY (id)
) COMMENT='学生';

CREATE TABLE enrollments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  course_id BIGINT UNSIGNED NOT NULL,
  score DECIMAL(5,2) DEFAULT NULL COMMENT '成绩',
  PRIMARY KEY (id),
  KEY idx_student (student_id),
  CONSTRAINT fk_enroll_student FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT fk_enroll_course FOREIGN KEY (course_id) REFERENCES courses (id) ON DELETE CASCADE
) COMMENT='选课';`

const panelCollapsed = ref(false)

const erCanvas = ref<InstanceType<typeof ErCanvas> | null>(null)
/** Phase 6.6.2 移动端（≤860px）：输入面板 / 更多（导出等）开关（桌面端不生效） */
const mobilePanelOpen = ref(false)
const mobileMoreOpen = ref(false)
const draftTime = computed(() => {
  const savedAt = editor.pendingDraft?.savedAt
  return savedAt === undefined ? '' : new Date(savedAt).toLocaleString(locale.value)
})

const route = useRoute()
const issueCount = computed(() => editor.parseIssues.length + editor.modelIssues.length)

/** SQL-MESSAGE-UX-01：结构统计行（X 表 / Y 列 / Z 关系） */
const parseStats = computed(() => {
  const document = editor.document
  if (document === null) return null
  const entities = document.semantic.entities
  const columns = entities.reduce((sum, entity) => sum + entity.fields.length, 0)
  return {
    tables: entities.length,
    columns,
    relations: document.semantic.relations.length,
  }
})

const saveCloudOpen = ref(false)
const cloudSavedTip = ref<string | null>(null)

const cloudTargetTitle = computed(() => editor.cloudDiagram?.title ?? null)
const importError = ref<string | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

function triggerImport(): void {
  fileInput.value?.click()
}

async function onImportFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file === undefined) return
  importError.value = null
  try {
    const text = await file.text()
    const error = editor.importDocument(text)
    if (error !== null) importError.value = error
  } catch {
    importError.value = t.value.pages.sqlToEr.readFileFailed
  } finally {
    input.value = ''
  }
}

function exportSemantics() {
  const document = editor.document
  if (document === null) return undefined
  return {
    relations: document.semantic.relations.map((relation) => ({
      id: relation.id,
      cardinality: relation.cardinality,
      sourceParticipation: relation.sourceParticipation,
      targetParticipation: relation.targetParticipation,
    })),
  }
}

const exportError = ref<string | null>(null)
let exportErrorTimer = 0

function showExportError(error: unknown): void {
  exportError.value = error instanceof Error ? error.message : t.value.pages.sqlToEr.pngExportFailed
  window.clearTimeout(exportErrorTimer)
  exportErrorTimer = window.setTimeout(() => {
    exportError.value = null
  }, 6000)
}

/** D07：Chen 表示法导出取景（含关系/属性/标签的完整场景 bounds + padding） */
function chenExportBounds(): { minX: number; minY: number; width: number; height: number } | null {
  const document = editor.document
  const svg = erCanvas.value?.chenCanvas?.svg ?? null
  if (document === null || svg === null) return null
  const box = chenBounds(projectChen(document), document.views.chen.positions)
  const padding = 48
  return {
    minX: box.minX - padding,
    minY: box.minY - padding,
    width: box.width + padding * 2,
    height: box.height + padding * 2,
  }
}

/** D07：Chen 表示法导出当前 SVG 文本（克隆画布，含内联表现属性） */
function chenSvgText(): string | null {
  const document = editor.document
  const svg = erCanvas.value?.chenCanvas?.svg ?? null
  const bounds = chenExportBounds()
  if (document === null || svg === null || bounds === null) return null
  return buildExportSvg(svg, bounds, document.metadata.name)
}

function handleExportPng(options?: { transparent?: boolean; scale?: number }): void {
  const document = editor.document
  if (document === null) return
  if (editor.notation === 'chen') {
    const svgText = chenSvgText()
    if (svgText !== null) {
      downloadGraphPng(svgText, exportFilename(document.metadata.name, 'png'), options)
      tracker().track({ type: 'export_png', props: { diagramType: 'ER', notation: 'chen' } })
      return
    }
  }
  const projection = editor.relationalProjection
  if (projection === null) return
  exportPng(projection, document.metadata.name, exportSemantics(), options).catch(showExportError)
  tracker().track({ type: 'export_png', props: { diagramType: 'ER' } })
}

function handleExportSvg(): void {
  const document = editor.document
  if (document === null) return
  if (editor.notation === 'chen') {
    const svgText = chenSvgText()
    if (svgText !== null) {
      downloadGraphSvg(svgText, exportFilename(document.metadata.name, 'svg'))
      tracker().track({ type: 'export_svg', props: { diagramType: 'ER', notation: 'chen' } })
      return
    }
  }
  const projection = editor.relationalProjection
  if (projection === null) return
  exportSvg(projection, document.metadata.name, exportSemantics())
  tracker().track({ type: 'export_svg', props: { diagramType: 'ER' } })
}

function handleExportJson(): void {
  const viewport = editor.view?.viewport
  if (editor.document === null || viewport === undefined) return
  exportJson(editor.document, viewport)
  tracker().track({ type: 'export_json', props: { diagramType: 'ER' } })
}

function onCloudSaved(diagramId: string): void {
  cloudSavedTip.value = t.value.dialog.saveCloud.savedTip
  setTimeout(() => (cloudSavedTip.value = null), 2400)
  void editor.loadCloudDiagram(diagramId)
}

function fillSample(): void {
  editor.sql = SAMPLE_SQL
}

/** 空画布引导 CTA：载入示例并立即生成（Phase 6.4.2） */
function loadSampleAndGenerate(): void {
  fillSample()
  generate()
}

/** Phase 6.4.3 示例库：按 id 载入真实 SQL 示例（ school 即页面默认样例口径） */
const sqlExamples = SQL_EXAMPLES
function loadSqlExample(event: Event): void {
  const id = (event.target as HTMLSelectElement).value
  const example = SQL_EXAMPLES.find((item) => item.id === id)
  if (example !== undefined) editor.sql = example.source
}

function exampleLabel(id: string): string {
  const labels = t.value.pages.sqlToEr.examples as Record<string, string>
  return labels[id] ?? id
}

function generate(): void {
  editor.generateFromSql(editor.sql)
  // 重新生成视为切换文档，脱离云端绑定
  editor.detachCloud()
}

async function handleSaveCloud(): Promise<void> {
  if (!userStore.isLoggedIn) {
    loginOpen.value = true
    return
  }
  if (editor.cloudDiagram !== null) {
    const ok = await editor.saveCloudDiagram()
    cloudSavedTip.value = ok
      ? t.value.dialog.saveCloud.savedTip
      : (editor.cloudError ?? t.value.common.saveFailed)
    setTimeout(() => (cloudSavedTip.value = null), 2400)
    return
  }
  saveCloudOpen.value = true
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  // 有未保存编辑时提示（草稿已自动保存，这里只是防误关）
  if (editor.canUndo) {
    event.preventDefault()
  }
}

onMounted(() => {
  tracker().track({ type: 'page_view', props: { page: 'sql-to-er' } })
  void editor.initFromDraft().then(() => {
    // Phase 6.4.2 首访体验：无草稿且非云端打开时，预填示例并自动生成——
    // 与图形工作台「首访即出图」对齐（核心转化页不再空画布开场）。
    const openFromCloud = typeof route.query.diagram === 'string' && route.query.diagram.length > 0
    if (!openFromCloud && editor.document === null && editor.sql.trim().length === 0) {
      editor.sql = SAMPLE_SQL
      editor.generateFromSql(SAMPLE_SQL)
    }
  })
  window.addEventListener('beforeunload', onBeforeUnload)

  // 从云端打开图表（/sql-to-er-diagram?diagram=xxx）：
  // 登录态异步初始化，等待确认后再加载（避免竞态静默跳过）
  const diagramId = route.query.diagram
  if (typeof diagramId === 'string' && diagramId.length > 0) {
    const stop = watch(
      () => userStore.initialized,
      (ready) => {
        if (!ready) return
        stop()
        if (userStore.isLoggedIn) void editor.loadCloudDiagram(diagramId)
      },
      { immediate: true },
    )
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
})
</script>

<template>
  <DiagramLayout full-bleed>
    <div
      class="workbench"
      :class="{
        'workbench--collapsed': panelCollapsed,
        'workbench--mobile-input': mobilePanelOpen,
        'workbench--mobile-more': mobileMoreOpen,
      }"
    >
      <!-- Phase 6.6.2 移动端首层（≤860px）：生成 / 示例 / 输入 / 更多 -->
      <div class="workbench__mobile-bar">
        <DsButton
          class="workbench__mobile-generate"
          :disabled="editor.sql.trim().length === 0 || editor.generating"
          @click="generate"
        >
          {{ editor.generating ? t.pages.sqlToEr.generating : t.pages.sqlToEr.generate }}
        </DsButton>
        <select
          class="workbench__examples"
          :aria-label="t.pages.sqlToEr.examplesLabel"
          :title="t.pages.sqlToEr.examplesLabel"
          @change="loadSqlExample"
        >
          <option value="" disabled selected>{{ t.pages.sqlToEr.examplesLabel }}</option>
          <option v-for="example in sqlExamples" :key="example.id" :value="example.id">
            {{ exampleLabel(example.id) }}
          </option>
        </select>
        <button
          type="button"
          class="workbench__mobile-toggle"
          :class="{ 'is-active': mobilePanelOpen }"
          :aria-expanded="mobilePanelOpen"
          @click="mobilePanelOpen = !mobilePanelOpen"
        >
          {{ t.editor.inputPanelLabel }}
        </button>
        <button
          type="button"
          class="workbench__mobile-toggle"
          :class="{ 'is-active': mobileMoreOpen }"
          :aria-expanded="mobileMoreOpen"
          @click="mobileMoreOpen = !mobileMoreOpen"
        >
          {{ t.editor.moreLabel }} ▾
        </button>
      </div>

      <!-- 左侧：SQL 输入 -->
      <aside class="workbench__panel">
        <header class="workbench__panel-head">
          <div>
            <h1 class="workbench__title">{{ t.pages.sqlToEr.heading }}</h1>
            <p class="workbench__subtitle">{{ t.pages.sqlToEr.subtitle }}</p>
          </div>
          <button
            type="button"
            class="workbench__collapse"
            :title="panelCollapsed ? t.pages.sqlToEr.expandPanel : t.pages.sqlToEr.collapsePanel"
            @click="panelCollapsed = !panelCollapsed"
          >
            {{ panelCollapsed ? '»' : '«' }}
          </button>
        </header>

        <div v-if="editor.pendingDraft !== null" class="workbench__draft-banner" role="status">
          <span>{{ t.pages.sqlToEr.draftFound.replace('{time}', draftTime) }}</span>
          <span class="workbench__draft-actions">
            <button type="button" @click="editor.restoreDraft()">
              {{ t.pages.sqlToEr.restore }}
            </button>
            <button type="button" @click="editor.discardDraft()">
              {{ t.pages.sqlToEr.discard }}
            </button>
          </span>
        </div>

        <div class="workbench__editor">
          <textarea
            v-model="editor.sql"
            class="workbench__textarea"
            spellcheck="false"
            :placeholder="t.pages.sqlToEr.placeholder"
          ></textarea>
        </div>

        <div v-if="importError !== null" class="workbench__import-error" role="alert">
          {{ importError }}
        </div>

        <div class="workbench__actions">
          <input
            ref="fileInput"
            type="file"
            accept="application/json,.json"
            class="workbench__file-input"
            @change="onImportFile"
          />
          <!-- 生成与示例在移动端由顶部首层栏承担（避免双份强主操作） -->
          <span class="workbench__desktop-only">
            <DsButton
              :disabled="editor.sql.trim().length === 0 || editor.generating"
              @click="generate"
            >
              {{ editor.generating ? t.pages.sqlToEr.generating : t.pages.sqlToEr.generate }}
            </DsButton>
            <select
              class="workbench__examples"
              :aria-label="t.pages.sqlToEr.examplesLabel"
              :title="t.pages.sqlToEr.examplesLabel"
              @change="loadSqlExample"
            >
              <option value="" disabled selected>{{ t.pages.sqlToEr.examplesLabel }}</option>
              <option v-for="example in sqlExamples" :key="example.id" :value="example.id">
                {{ exampleLabel(example.id) }}
              </option>
            </select>
          </span>
          <DsButton variant="ghost" size="sm" @click="((editor.sql = ''), editor.clear())">{{
            t.pages.sqlToEr.clear
          }}</DsButton>
        </div>

        <div v-if="editor.hasResult" class="workbench__cloud">
          <DsButton size="sm" :disabled="editor.cloudSaving" @click="handleSaveCloud">
            {{
              editor.cloudSaving
                ? t.common.saving
                : editor.cloudDiagram !== null
                  ? t.common.save
                  : t.dialog.saveCloud.title
            }}
          </DsButton>
          <span v-if="cloudTargetTitle !== null" class="workbench__cloud-target">
            {{ cloudTargetTitle }}
          </span>
          <span v-if="cloudSavedTip !== null" class="workbench__cloud-tip">{{
            cloudSavedTip
          }}</span>
          <span v-else-if="!userStore.isLoggedIn" class="workbench__cloud-tip">{{
            t.pages.sqlToEr.loginToSave
          }}</span>
        </div>

        <div v-if="editor.hasResult" class="workbench__exports">
          <ShortcutsHelp />
          <span class="workbench__exports-label">{{ t.common.export }}</span>
          <!-- EXPORT-PRIORITY-01：PNG/SVG 主位；JSON 降权为文档格式（高级） -->
          <button type="button" class="workbench__export" @click="handleExportSvg">SVG</button>
          <button
            type="button"
            class="workbench__export"
            :title="t.pages.sqlToEr.exportPngTransparent"
            @click="handleExportPng({ transparent: true })"
          >
            PNG
          </button>
          <button
            type="button"
            class="workbench__export"
            :title="t.pages.sqlToEr.exportPng3x"
            @click="handleExportPng({ scale: 3 })"
          >
            PNG 3x
          </button>
          <button
            type="button"
            class="workbench__export workbench__export--advanced"
            :title="t.editor.exportJsonTitle"
            @click="handleExportJson"
          >
            JSON
          </button>
          <span class="workbench__exports-label">{{ t.common.import }}</span>
          <button type="button" class="workbench__export" @click="triggerImport">
            {{ t.pages.sqlToEr.jsonFile }}
          </button>
          <span v-if="exportError !== null" class="workbench__export-error" role="alert">{{
            exportError
          }}</span>
        </div>

        <!-- 解析反馈（SQL-MESSAGE-UX-01：分组汇总——fatal 红色 / warning 琥珀 / info 折叠） -->
        <div v-if="issueCount > 0 || parseStats !== null" class="workbench__issues">
          <SqlIssueSummary
            :issues="editor.parseIssues"
            :model-issues="editor.modelIssues"
            :stats="parseStats ?? undefined"
          />
        </div>

        <footer class="workbench__panel-foot">
          <!-- 统计改为「数据行」形态：标签小写灰 + 数字大号深 + 竖分隔线（非按钮、非徽章） -->
          <dl v-if="editor.hasResult" class="workbench__stats">
            <div class="workbench__stat">
              <dt>{{ t.pages.sqlToEr.entityUnit }}</dt>
              <dd>{{ editor.entityCount }}</dd>
            </div>
            <span class="workbench__stat-divider" aria-hidden="true" />
            <div class="workbench__stat">
              <dt>{{ t.pages.sqlToEr.relationUnit }}</dt>
              <dd>{{ editor.relationCount }}</dd>
            </div>
          </dl>
          <span class="workbench__hint">{{ t.pages.sqlToEr.guestHint }}</span>
        </footer>
      </aside>

      <!-- 右侧：画布 -->
      <main class="workbench__canvas">
        <ErCanvas ref="erCanvas" />
        <PropertyPanel />
        <!-- Phase 6.4.2：空画布引导（清空或解析失败后的落点） -->
        <div v-if="editor.document === null" class="empty-canvas" aria-live="polite">
          <p class="empty-canvas__title">{{ t.pages.sqlToEr.emptyCanvasTitle }}</p>
          <p class="empty-canvas__hint">{{ t.pages.sqlToEr.emptyCanvasHint }}</p>
          <DsButton size="sm" @click="loadSampleAndGenerate">
            {{ t.pages.sqlToEr.emptyCanvasAction }}
          </DsButton>
        </div>
      </main>

      <SaveToCloudDialog
        :open="saveCloudOpen"
        @close="saveCloudOpen = false"
        @saved="onCloudSaved"
      />
      <LoginDialog :open="loginOpen" @close="loginOpen = false" @success="loginOpen = false" />
    </div>
  </DiagramLayout>
</template>

<style scoped>
.workbench {
  --panel-width: 400px;
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
}

.workbench__panel {
  flex: none;
  width: var(--panel-width);
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--ds-color-line);
  background-color: var(--ds-color-surface);
  transition:
    width 0.18s ease,
    opacity 0.18s ease;
  overflow: hidden;
}

.workbench--collapsed .workbench__panel {
  width: 0;
  opacity: 0;
}

.workbench__panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 16px 18px 10px;
}

.workbench__title {
  font-size: 17px;
  font-weight: 650;
}

.workbench__subtitle {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

.workbench__collapse {
  flex: none;
  width: 24px;
  height: 24px;
  border: 1px solid var(--ds-color-line);
  border-radius: 6px;
  background: none;
  color: var(--ds-color-text-muted);
  cursor: pointer;
}

.workbench__collapse:hover {
  color: var(--ds-color-text);
}

.workbench__draft-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 18px 10px;
  padding: 8px 12px;
  border: 1px solid var(--ds-color-primary-soft);
  background-color: #f3f7ff;
  border-radius: 10px;
  font-size: 12.5px;
  color: var(--ds-color-primary-strong);
}

.workbench__draft-actions {
  display: flex;
  gap: 10px;
}

.workbench__draft-actions button {
  border: none;
  background: none;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ds-color-primary);
  cursor: pointer;
}

.workbench__draft-actions button:hover {
  text-decoration: underline;
}

.workbench__editor {
  flex: 1;
  min-height: 0;
  padding: 0 18px;
}

.workbench__textarea {
  width: 100%;
  height: 100%;
  resize: none;
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  background-color: #fbfcfe;
  padding: 12px;
  font-family: var(--ds-font-mono);
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--ds-color-text);
  outline: none;
}

.workbench__textarea:focus {
  border-color: var(--ds-color-primary);
  box-shadow: 0 0 0 3px var(--ds-color-primary-soft);
}

.workbench__textarea::placeholder {
  color: var(--ds-color-text-muted);
}

.workbench__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
}

.workbench__cloud {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 18px 10px;
}

.workbench__cloud-target {
  font-size: 12px;
  color: var(--ds-color-text-secondary);
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workbench__cloud-tip {
  font-size: 12px;
  color: var(--ds-color-teal);
}

.workbench__file-input {
  display: none;
}

.workbench__import-error {
  margin: 0 18px 8px;
  padding: 8px 12px;
  border: 1px solid #fecdca;
  background-color: #fef3f2;
  border-radius: 8px;
  font-size: 12.5px;
  color: #b42318;
}

.workbench__exports {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 18px 10px;
  flex-wrap: wrap;
}
.workbench__export-error {
  font-size: 12px;
  color: #b91c1c;
}

.workbench__exports-label {
  font-size: 12px;
  color: var(--ds-color-text-muted);
  margin-right: 2px;
}

/* C3 视觉统一：导出等工具按钮改为弱化样式（与图形工作台 L3 一致） */
.workbench__export {
  padding: 5px 8px;
  border: none;
  border-radius: 7px;
  background-color: transparent;
  font-size: 12px;
  font-family: var(--ds-font-mono);
  color: var(--ds-color-text-muted);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.workbench__export:hover {
  color: var(--ds-color-primary-strong);
  background-color: color-mix(in srgb, var(--ds-color-primary) 8%, transparent);
}

/* EXPORT-PRIORITY-01：JSON 降权——虚线分隔 + 弱化（仍可用） */
.workbench__export--advanced {
  margin-left: 6px;
  padding-left: 10px;
  border-left: 1px dashed #cbd5e1;
  font-size: 12px;
  opacity: 0.85;
}

.workbench__issues {
  margin: 0 18px;
  border: 1px solid #fecdca;
  background-color: #fef3f2;
  border-radius: 10px;
  padding: 10px 12px;
}

.workbench__issues-title {
  font-size: 12.5px;
  font-weight: 650;
  color: #b42318;
}

.workbench__issue-list {
  list-style: none;
  padding: 0;
  margin: 6px 0 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.workbench__issue {
  display: flex;
  gap: 8px;
  font-size: 12px;
  color: #912018;
  line-height: 1.5;
}

.workbench__issue code {
  font-size: 11px;
  background-color: rgba(255, 255, 255, 0.7);
  border-radius: 4px;
  padding: 0 4px;
  flex: none;
}

.workbench__issue--warn {
  color: #b2720f;
}

.workbench__issues-more {
  margin-top: 4px;
  font-size: 11.5px;
  color: #b42318;
  opacity: 0.75;
}

.workbench__panel-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 18px 14px;
}

/* 统计「数据行」：dt 小写灰标签 / dd 大号深数字（与工具栏按钮形态刻意区分） */
.workbench__stats {
  display: flex;
  align-items: baseline;
  gap: 14px;
  margin: 0;
}

.workbench__stat {
  display: flex;
  align-items: baseline;
  gap: 7px;
}

.workbench__stat dt {
  font-size: 10.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-color-text-muted);
}

.workbench__stat dd {
  margin: 0;
  font-size: 19px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  color: var(--ds-color-text);
}

.workbench__stat-divider {
  align-self: center;
  width: 1px;
  height: 16px;
  background: var(--ds-color-line);
}

.workbench__hint {
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
}

.workbench__canvas {
  flex: 1;
  min-width: 0;
}

/* 收起状态下的展开按钮 */
.workbench--collapsed {
  position: relative;
}

/* Phase 6.6.2：移动端首层栏（桌面隐藏） */
.workbench__mobile-bar {
  display: none;
}

.workbench__mobile-bar > * {
  flex: none;
}

.workbench__mobile-toggle {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.workbench__mobile-toggle.is-active {
  border-color: var(--ds-color-primary);
  color: var(--ds-color-primary-strong);
}

/* 触屏设备才进入折叠式移动布局：浏览器页面缩放（Ctrl+=）会把 CSS 视口收窄到
   860px 以下，若只按宽度判定，缩放的桌面窗口会被误判成手机、SQL 区全部收起 */
@media (max-width: 860px) and (pointer: coarse) {
  .workbench {
    flex-direction: column;
    height: auto;
  }

  .workbench__mobile-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--ds-color-line);
    background-color: var(--ds-color-surface);
    overflow-x: auto;
  }

  .workbench__desktop-only {
    display: none;
  }

  /* 输入区（编辑器 + 动作 + 云端）默认收起，「输入」展开 */
  .workbench__editor,
  .workbench__actions,
  .workbench__cloud {
    display: none;
  }

  .workbench--mobile-input .workbench__editor {
    display: block;
    height: 240px;
    flex: none;
  }

  .workbench--mobile-input .workbench__actions {
    display: flex;
  }

  .workbench--mobile-input .workbench__cloud {
    display: flex;
  }

  /* 导出等工具默认收起，「更多」展开 */
  .workbench__exports {
    display: none;
  }

  .workbench--mobile-more .workbench__exports {
    display: flex;
  }

  .workbench__panel {
    width: 100%;
    border-right: none;
    border-bottom: 1px solid var(--ds-color-line);
  }

  .workbench__draft-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0 18px 10px;
    padding: 8px 12px;
    border: 1px solid var(--ds-color-primary-soft);
    background-color: #f3f7ff;
    border-radius: 10px;
    font-size: 12.5px;
    color: var(--ds-color-primary-strong);
  }

  .workbench__draft-actions {
    display: flex;
    gap: 10px;
  }

  .workbench__draft-actions button {
    border: none;
    background: none;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--ds-color-primary);
    cursor: pointer;
  }

  .workbench__draft-actions button:hover {
    text-decoration: underline;
  }

  .workbench__canvas {
    height: 64vh;
  }
}

/* Phase 6.4.3：示例库下拉 */
.workbench__examples {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--ds-border, #d5dbe6);
  border-radius: 6px;
  background: transparent;
  font-size: 12.5px;
  color: var(--ds-text-secondary, #5b6879);
}

/* Phase 6.4.2：空画布引导浮层 */
.empty-canvas {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 8px;
  text-align: center;
  pointer-events: none;
}

.empty-canvas > * {
  pointer-events: auto;
}

.empty-canvas__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ds-text-primary, #1c2434);
}

.empty-canvas__hint {
  margin: 0 0 8px;
  max-width: 40ch;
  font-size: 13px;
  color: var(--ds-text-secondary, #5b6879);
}
</style>
