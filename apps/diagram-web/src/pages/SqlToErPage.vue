<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { DsButton, DsTag } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import SaveToCloudDialog from '@/components/SaveToCloudDialog.vue'
import { tracker } from '@digitalscopelab/analytics'

import { exportJson, exportPng, exportSvg } from '@/services/export'

import ErCanvas from '@/components/er/ErCanvas.vue'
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
const draftTime = computed(() => {
  const savedAt = editor.pendingDraft?.savedAt
  return savedAt === undefined ? '' : new Date(savedAt).toLocaleString(locale.value)
})

const route = useRoute()
const issueCount = computed(() => editor.parseIssues.length + editor.modelIssues.length)

/** 解析提示行列位置（词典占位符替换，随语言切换重算） */
function issuePosition(line: number, column: number): string {
  return t.value.pages.sqlToEr.issuePosition
    .replace('{line}', String(line))
    .replace('{column}', String(column))
}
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

function handleExportPng(): void {
  const projection = editor.relationalProjection
  if (editor.document === null || projection === null) return
  exportPng(projection, editor.document.metadata.name, exportSemantics()).catch(showExportError)
  tracker().track({ type: 'export_png', props: { diagramType: 'ER' } })
}

function handleExportSvg(): void {
  const projection = editor.relationalProjection
  if (editor.document === null || projection === null) return
  exportSvg(projection, editor.document.metadata.name, exportSemantics())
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
  void editor.initFromDraft()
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
    <div class="workbench" :class="{ 'workbench--collapsed': panelCollapsed }">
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
          <DsButton
            :disabled="editor.sql.trim().length === 0 || editor.generating"
            @click="generate"
          >
            {{ editor.generating ? t.pages.sqlToEr.generating : t.pages.sqlToEr.generate }}
          </DsButton>
          <DsButton variant="ghost" size="sm" @click="fillSample">{{
            t.pages.sqlToEr.fillSample
          }}</DsButton>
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
          <span class="workbench__exports-label">{{ t.common.export }}</span>
          <button type="button" class="workbench__export" @click="handleExportSvg">SVG</button>
          <button type="button" class="workbench__export" @click="handleExportPng">PNG</button>
          <button type="button" class="workbench__export" @click="handleExportJson">JSON</button>
          <span class="workbench__exports-label">{{ t.common.import }}</span>
          <button type="button" class="workbench__export" @click="triggerImport">
            {{ t.pages.sqlToEr.jsonFile }}
          </button>
          <span v-if="exportError !== null" class="workbench__export-error" role="alert">{{
            exportError
          }}</span>
        </div>

        <!-- 解析反馈 -->
        <div v-if="issueCount > 0" class="workbench__issues" role="alert">
          <p class="workbench__issues-title">{{ issueCount }} {{ t.pages.sqlToEr.issueUnit }}</p>
          <ul class="workbench__issue-list">
            <li
              v-for="(issue, index) in editor.parseIssues.slice(0, 8)"
              :key="`p${index}`"
              class="workbench__issue"
            >
              <code>{{ issuePosition(issue.line, issue.column) }}</code>
              <span>{{ issue.message }}</span>
            </li>
            <li
              v-for="(issue, index) in editor.modelIssues.slice(0, 8)"
              :key="`m${index}`"
              class="workbench__issue workbench__issue--warn"
            >
              <span>{{ issue }}</span>
            </li>
          </ul>
          <p v-if="issueCount > 16" class="workbench__issues-more">
            {{ t.pages.sqlToEr.issuesMore.replace('{count}', String(issueCount - 16)) }}
          </p>
        </div>

        <footer class="workbench__panel-foot">
          <span v-if="editor.hasResult">
            <DsTag tone="success" dot
              >{{ editor.entityCount }} {{ t.pages.sqlToEr.entityUnit }}</DsTag
            >
            <DsTag tone="info" dot
              >{{ editor.relationCount }} {{ t.pages.sqlToEr.relationUnit }}</DsTag
            >
          </span>
          <span class="workbench__hint">{{ t.pages.sqlToEr.guestHint }}</span>
        </footer>
      </aside>

      <!-- 右侧：画布 -->
      <main class="workbench__canvas">
        <ErCanvas />
        <PropertyPanel />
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
  font-size: 16px;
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

.workbench__export {
  padding: 5px 10px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background-color: var(--ds-color-surface);
  font-size: 12px;
  font-family: var(--ds-font-mono);
  color: var(--ds-color-text-secondary);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    color 0.15s ease;
}

.workbench__export:hover {
  border-color: color-mix(in srgb, var(--ds-color-primary) 40%, var(--ds-color-line));
  color: var(--ds-color-primary-strong);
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
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 18px 14px;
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

@media (max-width: 860px) {
  .workbench {
    flex-direction: column;
    height: auto;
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

  .workbench__editor {
    height: 240px;
    flex: none;
  }

  .workbench__canvas {
    height: 60vh;
  }
}
</style>
