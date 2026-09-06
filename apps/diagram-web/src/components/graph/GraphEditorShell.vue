<script setup lang="ts">
/**
 * 图形编辑器壳（F2 / ADR-013）：类图/时序图/流程图三页共享的工作台骨架。
 * 页面负责 createGraphEditorStore + provide；本组件消费 context 完成全部交互。
 *
 * 布局：左侧源文本面板（可折叠）｜中央工具栏+调色板+画布｜右侧属性检查器。
 * 云端：登录后可保存/更新（SaveToCloudDialog 复用）。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { tracker } from '@digitalscopelab/analytics'
import type { GraphDiagramType } from '@digitalscopelab/diagram-core'
import { DsButton } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import SaveToCloudDialog from '@/components/SaveToCloudDialog.vue'
import GraphCanvas from './GraphCanvas.vue'
import GraphInspector from './GraphInspector.vue'
import { provideGraphEditor, useGraphEditorContext } from '@/composables/graph-editor-context'
import { graphTypeConfig } from '@/graph/type-config'
import {
  buildExportSvg,
  computeGraphBounds,
  downloadJson,
  downloadPng,
  downloadSvg,
  exportFilename,
} from '@/services/graph-export'
import { useUserStore } from '@/stores/user'
import DiagramLayout from '@/layouts/DiagramLayout.vue'

const props = defineProps<{ diagramType: Exclude<GraphDiagramType, 'UML_SEQUENCE'> }>()

const editor = useGraphEditorContext()
// 向子组件（画布/检查器）注入同一 store 实例
provideGraphEditor(editor)

const userStore = useUserStore()
const route = useRoute()
const config = computed(() => graphTypeConfig(props.diagramType))

/** 工作台副标题统一口径：生成型图种引导输入源；手绘型引导调色板/示例 */
const MANUAL_TYPES = new Set([
  'UML_USE_CASE',
  'UML_ACTIVITY',
  'DFD',
  'ARCHITECTURE',
  'FUNCTIONAL_MODULE',
])
const workbenchSubtitle = computed(() =>
  MANUAL_TYPES.has(props.diagramType)
    ? '从调色板添加元素并连线，或打开示例模板开始'
    : `粘贴${config.value.sourceLabel}生成，或从空白画布开始`,
)
const loginOpen = ref(false)
const saveCloudOpen = ref(false)
const cloudSavedTip = ref<string | null>(null)
const importError = ref<string | null>(null)
const exportError = ref<string | null>(null)
let exportErrorTimer = 0
const fileInput = ref<HTMLInputElement | null>(null)
const canvasRef = ref<InstanceType<typeof GraphCanvas> | null>(null)

const panelCollapsed = ref(false)
const draftTime = computed(() => {
  const savedAt = editor.pendingDraft?.savedAt
  return savedAt === undefined ? '' : new Date(savedAt).toLocaleString('zh-CN')
})

const connectionPrompt = computed(() => {
  const pending = editor.pendingConnection
  if (pending === null) return null
  const label =
    config.value.connectionKinds.find((entry) => entry.kind === pending.kind)?.label ?? pending.kind
  return pending.sourceElementId === ''
    ? `添加${label}：点击源元素`
    : `添加${label}：点击目标元素（点空白取消）`
})

/* ---------------- 生成与模板 ---------------- */

function generate(): void {
  const ok = editor.generateFromSource(editor.source)
  if (ok) {
    editor.detachCloud()
    void editor.applyAutoLayout()
    tracker().track({
      type: 'diagram_generated',
      props: {
        diagramType: props.diagramType,
        entities: editor.elementCount,
        connections: editor.connectionCount,
      },
    })
  }
}

function fillSampleSource(): void {
  editor.source = config.value.sampleSource
}

function startBlank(): void {
  editor.startBlank()
  editor.detachCloud()
  tracker().track({ type: 'diagram_created', props: { diagramType: props.diagramType } })
}

function loadSampleDocument(): void {
  editor.loadSample()
  void editor.applyAutoLayout()
  editor.detachCloud()
  tracker().track({ type: 'diagram_created', props: { diagramType: props.diagramType } })
}

/* ---------------- 调色板 ---------------- */

function onPaletteClick(kind: string): void {
  if (editor.document === null) editor.startBlank()
  editor.addElement(
    kind,
    config.value.elementKinds.find((entry) => entry.kind === kind)?.initialData() ?? {
      name: '新元素',
    },
  )
}

/* ---------------- 导入导出 ---------------- */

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
    importError.value = '读取文件失败'
  } finally {
    input.value = ''
  }
}

function eventValue(event: Event): string {
  return (event.target as HTMLInputElement).value
}

function eventChecked(event: Event): boolean {
  return (event.target as HTMLInputElement).checked
}

function showExportError(message: string): void {
  exportError.value = message
  window.clearTimeout(exportErrorTimer)
  exportErrorTimer = window.setTimeout(() => {
    exportError.value = null
  }, 6000)
}

function currentSvgText(): string | null {
  const svg = canvasRef.value?.root ?? null
  const document_ = editor.document
  if (svg === null || document_ === null) return null
  const bounds = computeGraphBounds(props.diagramType, editor.elements, editor.positions, {
    maxY: undefined,
    connections: editor.connections,
  })
  return buildExportSvg(svg, bounds, document_.metadata.name)
}

function handleExportSvg(): void {
  const svgText = currentSvgText()
  const document_ = editor.document
  if (svgText === null || document_ === null) return
  downloadSvg(svgText, exportFilename(document_.metadata.name, 'svg'))
  tracker().track({ type: 'export_svg', props: { diagramType: props.diagramType } })
  tracker().track({
    type: 'diagram_exported',
    props: {
      diagramType: props.diagramType,
      exportType: 'svg',
      elementCount: editor.elementCount,
      connectionCount: editor.connectionCount,
    },
  })
}

async function handleExportPng(): Promise<void> {
  const svgText = currentSvgText()
  const document_ = editor.document
  if (svgText === null || document_ === null) return
  try {
    await downloadPng(svgText, exportFilename(document_.metadata.name, 'png'))
  } catch (error) {
    showExportError(error instanceof Error ? error.message : 'PNG 导出失败')
    return
  }
  tracker().track({ type: 'export_png', props: { diagramType: props.diagramType } })
  tracker().track({
    type: 'diagram_exported',
    props: {
      diagramType: props.diagramType,
      exportType: 'png',
      elementCount: editor.elementCount,
      connectionCount: editor.connectionCount,
    },
  })
}

function handleExportJson(): void {
  const document_ = editor.document
  if (document_ === null) return
  downloadJson(JSON.stringify(document_, null, 2), exportFilename(document_.metadata.name, 'json'))
  tracker().track({ type: 'export_json', props: { diagramType: props.diagramType } })
  tracker().track({
    type: 'diagram_exported',
    props: {
      diagramType: props.diagramType,
      exportType: 'json',
      elementCount: editor.elementCount,
      connectionCount: editor.connectionCount,
    },
  })
}

/* ---------------- 云端 ---------------- */

function restoreAndTrack(): void {
  editor.restoreDraft()
  trackDraftOpened()
}

function setDfdLevel(event: Event): void {
  const level = Number((event.target as HTMLSelectElement).value)
  const current = editor.document
  if (current === null) return
  editor.applyCommand({
    label: '设置 DFD 层级',
    apply: (doc) => ({ ...doc, metadata: { ...doc.metadata, dfdLevel: level } }),
    revert: (doc) => ({
      ...doc,
      metadata: { ...doc.metadata, dfdLevel: current.metadata.dfdLevel },
    }),
  })
}

function trackDraftOpened(): void {
  tracker().track({
    type: 'diagram_opened',
    props: { diagramType: props.diagramType, source: 'draft' },
  })
}

function onCloudSaved(diagramId: string): void {
  tracker().track({ type: 'save_cloud', props: { mode: 'create', diagramType: props.diagramType } })
  tracker().track({
    type: 'diagram_saved',
    props: {
      diagramType: props.diagramType,
      mode: 'create',
      elementCount: editor.elementCount,
      connectionCount: editor.connectionCount,
    },
  })
  cloudSavedTip.value = '已保存到云端 ✓'
  setTimeout(() => (cloudSavedTip.value = null), 2400)
  void editor.loadCloudDiagram(diagramId)
}

async function handleSaveCloud(): Promise<void> {
  if (!userStore.isLoggedIn) {
    loginOpen.value = true
    return
  }
  if (editor.cloudDiagram !== null) {
    const ok = await editor.saveCloudDiagram()
    tracker().track({
      type: 'save_cloud',
      props: { mode: 'update', diagramType: props.diagramType },
    })
    cloudSavedTip.value = ok ? '已保存到云端 ✓' : (editor.cloudError ?? '保存失败')
    setTimeout(() => (cloudSavedTip.value = null), 2400)
    return
  }
  saveCloudOpen.value = true
}
// 新建保存的埋点在 SaveToCloudDialog saved 回调统一处理

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (editor.canUndo) event.preventDefault()
}

onMounted(() => {
  tracker().track({
    type: 'page_view',
    props: { page: `graph-${props.diagramType.toLowerCase()}` },
  })
  void editor.initFromDraft()
  window.addEventListener('beforeunload', onBeforeUnload)

  const diagramId = route.query.diagram
  if (typeof diagramId === 'string' && diagramId.length > 0) {
    const stop = watch(
      () => userStore.initialized,
      (ready) => {
        if (!ready) return
        stop()
        if (userStore.isLoggedIn) {
          void editor.loadCloudDiagram(diagramId).then((ok) => {
            if (ok) {
              tracker().track({
                type: 'diagram_opened',
                props: { diagramType: props.diagramType, source: 'cloud' },
              })
            }
          })
        }
      },
      { immediate: true },
    )
  }
})

onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
</script>

<template>
  <DiagramLayout full-bleed>
    <div class="workbench" :class="{ 'workbench--collapsed': panelCollapsed }">
      <!-- 左：源文本 -->
      <aside class="workbench__panel">
        <header class="workbench__panel-head">
          <div>
            <h1 class="workbench__title">{{ config.title }}工作台</h1>
            <p class="workbench__subtitle">{{ workbenchSubtitle }}</p>
          </div>
          <button
            type="button"
            class="workbench__collapse"
            :title="panelCollapsed ? '展开面板' : '收起面板'"
            @click="panelCollapsed = !panelCollapsed"
          >
            {{ panelCollapsed ? '»' : '«' }}
          </button>
        </header>

        <div v-if="editor.pendingDraft !== null" class="workbench__draft-banner" role="status">
          <span>检测到 {{ draftTime }} 的未完成草稿</span>
          <span class="workbench__draft-actions">
            <button type="button" @click="restoreAndTrack()">恢复</button>
            <button type="button" @click="editor.discardDraft()">忽略</button>
          </span>
        </div>

        <div class="workbench__editor">
          <textarea
            v-model="editor.source"
            class="workbench__textarea"
            spellcheck="false"
            :placeholder="config.sourcePlaceholder"
          ></textarea>
        </div>

        <div v-if="editor.parseError !== null" class="workbench__import-error" role="alert">
          {{ editor.parseError }}
        </div>
        <div v-if="editor.parseWarnings.length > 0" class="workbench__warnings">
          <p v-for="warning in editor.parseWarnings" :key="warning">{{ warning }}</p>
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
            :disabled="editor.source.trim().length === 0 || editor.generating"
            @click="generate"
          >
            {{ editor.generating ? '生成中…' : `生成${config.title}` }}
          </DsButton>
          <DsButton variant="ghost" size="sm" @click="fillSampleSource">填充示例源</DsButton>
          <DsButton variant="ghost" size="sm" @click="startBlank">空白画布</DsButton>
          <DsButton variant="ghost" size="sm" @click="loadSampleDocument">示例文档</DsButton>
        </div>

        <div v-if="editor.hasResult" class="workbench__cloud">
          <DsButton size="sm" :disabled="editor.cloudSaving" @click="handleSaveCloud">
            {{
              editor.cloudSaving ? '保存中…' : editor.cloudDiagram !== null ? '保存' : '保存到云端'
            }}
          </DsButton>
          <DsButton variant="ghost" size="sm" @click="triggerImport">导入 JSON</DsButton>
          <span v-if="cloudSavedTip" class="workbench__cloud-tip">{{ cloudSavedTip }}</span>
          <span v-else-if="editor.cloudError" class="workbench__cloud-error">{{
            editor.cloudError
          }}</span>
        </div>
      </aside>

      <!-- 中：工具栏 + 调色板 + 画布 -->
      <main class="workbench__main">
        <header class="toolbar">
          <div class="toolbar__group">
            <button type="button" :disabled="!editor.canUndo" @click="editor.undo()">撤销</button>
            <button type="button" :disabled="!editor.canRedo" @click="editor.redo()">重做</button>
          </div>
          <div class="toolbar__group">
            <button
              type="button"
              :disabled="!editor.hasResult || editor.layoutRunning"
              @click="editor.applyAutoLayout()"
            >
              {{ editor.layoutRunning ? '布局中…' : '自动布局' }}
            </button>
            <button type="button" :disabled="!editor.hasResult" @click="editor.fitView()">
              适应画布
            </button>
            <button type="button" :disabled="!editor.hasResult" @click="editor.resetView()">
              重置视图
            </button>
            <button
              type="button"
              @click="
                editor.setDirection(editor.document?.settings.direction === 'LR' ? 'TB' : 'LR')
              "
            >
              方向：{{ editor.document?.settings.direction === 'LR' ? '横向' : '纵向' }}
            </button>
            <label class="toolbar__check">
              <input
                type="checkbox"
                :checked="editor.document?.settings.snapToGrid ?? true"
                @change="editor.setSnapToGrid(eventChecked($event))"
              />
              吸附网格
            </label>
          </div>
          <div v-if="editor.hasResult" class="toolbar__group">
            <button type="button" @click="handleExportPng">导出 PNG</button>
            <button type="button" @click="handleExportSvg">导出 SVG</button>
            <button type="button" @click="handleExportJson">导出 JSON</button>
            <span v-if="exportError !== null" class="toolbar__export-error" role="alert">{{
              exportError
            }}</span>
          </div>
          <div class="toolbar__meta">
            <span v-if="editor.document !== null" class="toolbar__name" title="点击重命名">
              <input
                class="toolbar__name-input"
                :value="editor.document.metadata.name"
                @change="editor.renameDocument(eventValue($event))"
              />
            </span>
            <select
              v-if="diagramType === 'DFD' && editor.document !== null"
              class="toolbar__dfd-level"
              title="DFD 层级"
              :value="editor.document.metadata.dfdLevel ?? 0"
              @change="setDfdLevel($event)"
            >
              <option :value="0">Context / Level 0</option>
              <option :value="1">Level 1</option>
              <option :value="2">Level 2</option>
            </select>
            <span class="toolbar__count"
              >元素 {{ editor.elementCount }} · 连线 {{ editor.connectionCount }}</span
            >
          </div>
        </header>

        <div v-if="connectionPrompt !== null" class="connection-prompt" role="status">
          {{ connectionPrompt }}
        </div>

        <div class="palette" role="toolbar" aria-label="元素调色板">
          <button
            v-for="item in config.palette"
            :key="item.kind"
            type="button"
            class="palette__item"
            :title="`添加${item.label}`"
            @click="onPaletteClick(item.kind)"
          >
            <span class="palette__glyph">{{ item.glyph }}</span>
            <span class="palette__label">{{ item.label }}</span>
          </button>
          <span class="palette__divider" aria-hidden="true"></span>
          <button
            v-for="item in config.connectionKinds"
            :key="`c-${item.kind}`"
            type="button"
            class="palette__item"
            :title="item.label"
            @click="editor.beginConnection(item.kind)"
          >
            <span class="palette__glyph">→</span>
            <span class="palette__label">{{ item.label.split('（')[0] }}</span>
          </button>
        </div>

        <div class="canvas-host">
          <div v-if="editor.document === null" class="canvas-empty">
            <p>从左侧粘贴{{ config.sourceLabel }}生成{{ config.title }}，或点击调色板从空白开始</p>
          </div>
          <GraphCanvas v-else ref="canvasRef" :diagram-type="diagramType" />
        </div>

        <footer v-if="editor.hasResult" class="issues-bar">
          <span
            v-for="issue in editor.validationIssues.slice(0, 6)"
            :key="issue.message"
            class="issue"
            :class="`issue--${issue.severity}`"
          >
            {{ issue.message }}
          </span>
          <span v-if="editor.validationIssues.length === 0" class="issue issue--ok"
            >校验通过 ✓</span
          >
          <span v-if="editor.validationIssues.length > 6" class="issue issue--info">
            另有 {{ editor.validationIssues.length - 6 }} 条提示
          </span>
        </footer>
      </main>

      <!-- 右：属性检查器 -->
      <GraphInspector />
    </div>

    <LoginDialog :open="loginOpen" @close="loginOpen = false" />
    <SaveToCloudDialog :open="saveCloudOpen" @close="saveCloudOpen = false" @saved="onCloudSaved" />
  </DiagramLayout>
</template>

<style scoped>
.workbench {
  display: grid;
  grid-template-columns: 360px 1fr 280px;
  gap: 0;
  flex: 1;
  min-height: 0;
  width: 100%;
}
.workbench--collapsed {
  grid-template-columns: 0 1fr 280px;
}
.workbench__panel {
  border-right: 1px solid var(--ds-border, #e2e8f0);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--ds-bg, #fff);
}
.workbench--collapsed .workbench__panel {
  display: none;
}
.workbench__panel-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 14px 16px 10px;
}
.workbench__title {
  margin: 0;
  font-size: 17px;
  font-weight: 650;
  color: var(--ds-text, #0f172a);
}
.workbench__subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--ds-text-muted, #64748b);
}
.workbench__collapse {
  border: 1px solid var(--ds-border, #cbd5e1);
  background: var(--ds-bg, #fff);
  border-radius: 6px;
  cursor: pointer;
  padding: 2px 8px;
  color: var(--ds-text-muted, #64748b);
}
.workbench__draft-banner {
  margin: 0 16px 8px;
  padding: 8px 10px;
  border: 1px solid #fde68a;
  background: #fffbeb;
  border-radius: 8px;
  font-size: 12px;
  color: #92400e;
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.workbench__draft-actions button {
  border: none;
  background: none;
  color: #b45309;
  cursor: pointer;
  font-size: 12px;
  text-decoration: underline;
}
.workbench__editor {
  flex: 1;
  padding: 0 16px;
  min-height: 0;
}
.workbench__textarea {
  width: 100%;
  height: 100%;
  resize: none;
  border: 1px solid var(--ds-border, #cbd5e1);
  border-radius: 8px;
  padding: 10px;
  font:
    12.5px/1.6 ui-monospace,
    'Cascadia Mono',
    Consolas,
    monospace;
  color: var(--ds-text, #1e293b);
  background: var(--ds-bg-subtle, #f8fafc);
}
.workbench__textarea:focus {
  outline: 2px solid var(--ds-primary, #2563eb);
  outline-offset: -1px;
}
.workbench__import-error,
.workbench__warnings {
  margin: 8px 16px 0;
  font-size: 12px;
  padding: 6px 10px;
  border-radius: 6px;
}
.workbench__import-error {
  color: #b91c1c;
  background: #fef2f2;
  border: 1px solid #fecaca;
}
.workbench__warnings {
  color: #92400e;
  background: #fffbeb;
  border: 1px solid #fde68a;
}
.workbench__warnings p {
  margin: 2px 0;
}
.workbench__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 16px;
}
.workbench__file-input {
  display: none;
}
.workbench__cloud {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px 14px;
  font-size: 12px;
}
.workbench__cloud-tip {
  color: #15803d;
}
.workbench__cloud-error {
  color: #b91c1c;
}

.workbench__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 8px 14px;
  border-bottom: 1px solid var(--ds-border, #e2e8f0);
  background: var(--ds-bg, #fff);
  font-size: 12.5px;
}
.toolbar__group {
  display: flex;
  gap: 6px;
}
.toolbar button {
  border: 1px solid var(--ds-border, #cbd5e1);
  background: var(--ds-bg, #fff);
  color: var(--ds-text, #1e293b);
  border-radius: 6px;
  padding: 4px 10px;
  cursor: pointer;
  font-size: 12.5px;
}
.toolbar button:disabled {
  opacity: 0.45;
  cursor: default;
}
.toolbar__check {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ds-text-muted, #64748b);
}
.toolbar__meta {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--ds-text-muted, #64748b);
}
.toolbar__name-input {
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 3px 6px;
  font-size: 13px;
  color: var(--ds-text, #0f172a);
  background: transparent;
  width: 160px;
}
.toolbar__name-input:hover,
.toolbar__name-input:focus {
  border-color: var(--ds-border, #cbd5e1);
  background: var(--ds-bg, #fff);
  outline: none;
}
.toolbar__export-error {
  font-size: 12px;
  color: #b91c1c;
  max-width: 260px;
}

.connection-prompt {
  padding: 6px 14px;
  background: #eff6ff;
  color: #1d4ed8;
  border-bottom: 1px solid #bfdbfe;
  font-size: 12.5px;
}

.palette {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--ds-border, #e2e8f0);
  background: var(--ds-bg, #fff);
}
.palette__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--ds-border, #cbd5e1);
  border-radius: 6px;
  background: var(--ds-bg, #fff);
  padding: 4px 8px;
  cursor: pointer;
  font-size: 12px;
  color: var(--ds-text, #1e293b);
}
.palette__item:hover {
  border-color: var(--ds-primary, #2563eb);
  color: var(--ds-primary, #2563eb);
}
.palette__glyph {
  font-family: ui-monospace, Consolas, monospace;
  color: var(--ds-text-muted, #64748b);
}
.palette__divider {
  width: 1px;
  background: var(--ds-border, #e2e8f0);
  margin: 2px 4px;
}

.canvas-host {
  flex: 1;
  min-height: 0;
  position: relative;
}
.canvas-empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ds-text-muted, #94a3b8);
  font-size: 14px;
  padding: 24px;
  text-align: center;
}

.issues-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 14px;
  border-top: 1px solid var(--ds-border, #e2e8f0);
  background: var(--ds-bg, #fff);
  font-size: 12px;
}
.issue {
  border-radius: 6px;
  padding: 2px 8px;
}
.issue--error {
  background: #fef2f2;
  color: #b91c1c;
}
.issue--warning {
  background: #fffbeb;
  color: #92400e;
}
.issue--info {
  background: #eff6ff;
  color: #1d4ed8;
}
.issue--ok {
  background: #f0fdf4;
  color: #15803d;
}

@media (max-width: 1100px) {
  .workbench {
    grid-template-columns: 300px 1fr;
  }
  .workbench :deep(.inspector) {
    display: none;
  }
}
</style>
