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
import TemplateChooser from '@/components/TemplateChooser.vue'
import CoachMarks from '@/components/CoachMarks.vue'
import GraphCanvas from './GraphCanvas.vue'
import ShortcutsHelp from '@/components/common/ShortcutsHelp.vue'
import GraphInspector from './GraphInspector.vue'
import { provideGraphEditor, useGraphEditorContext } from '@/composables/graph-editor-context'
import { GRAPH_TYPE_PREFIX, useGraphTypeLabel } from '@/composables/graph-type-label'
import { graphTypeConfig } from '@/graph/type-config'
import {
  COACH_DONE_KEY,
  hasSeenFirstRun,
  markFirstRunSeen,
  type TemplateEntry,
} from '@/config/templates'
import { useI18n } from '@/locales'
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

export interface ShellExample {
  id: string
  /** 已本地化的展示标签（由页面传入，Shell 不感知词典结构） */
  label: string
  source: string
}

const props = defineProps<{
  diagramType: Exclude<GraphDiagramType, 'UML_SEQUENCE'>
  /** Phase 6.4.3 示例库：可选——传入即在源面板渲染示例下拉 */
  examples?: readonly ShellExample[]
}>()

const editor = useGraphEditorContext()
// 向子组件（画布/检查器）注入同一 store 实例
provideGraphEditor(editor)

const userStore = useUserStore()

/* ---------------- DIAGRAM-ONBOARDING-01：首次运行模板选择器 + 引导 ---------------- */

const showTemplateChooser = ref(false)
const showCoach = ref(false)

function coachPending(): boolean {
  return typeof window !== 'undefined' && window.localStorage.getItem(COACH_DONE_KEY) !== '1'
}

function onTemplateChoose(loader: TemplateEntry['loader']): void {
  markFirstRunSeen(props.diagramType)
  showTemplateChooser.value = false
  if (loader === 'sample') editor.loadSample()
  else editor.startBlank()
  if (coachPending()) showCoach.value = true
}

function onTemplateSkip(): void {
  markFirstRunSeen(props.diagramType)
  showTemplateChooser.value = false
}
const route = useRoute()
const { t, locale } = useI18n()
const gt = useGraphTypeLabel()
const config = computed(() => graphTypeConfig(props.diagramType))
const typePrefix = computed(() => GRAPH_TYPE_PREFIX[props.diagramType])

/** 图种词条（title/sourceLabel 等来自 graphType.*，回退 type-config 原值） */
const configTitle = computed(() => gt.label(`${typePrefix.value}.title`, config.value.title))
const configSourceLabel = computed(() =>
  gt.label(`${typePrefix.value}.sourceLabel`, config.value.sourceLabel),
)
const configSourcePlaceholder = computed(() =>
  gt.label(`${typePrefix.value}.sourcePlaceholder`, config.value.sourcePlaceholder),
)

/** 工作台副标题统一口径：生成型图种引导输入源；手绘型引导调色板/示例 */
const MANUAL_TYPES = new Set([
  'UML_USE_CASE',
  'UML_ACTIVITY',
  'DFD',
  'ARCHITECTURE',
  'FUNCTIONAL_MODULE',
])
const isManual = computed(() => MANUAL_TYPES.has(props.diagramType))
const workbenchSubtitle = computed(() =>
  MANUAL_TYPES.has(props.diagramType)
    ? t.value.editor.subtitleManual
    : t.value.editor.subtitleGenerate.replace('{source}', configSourceLabel.value),
)
const loginOpen = ref(false)
const saveCloudOpen = ref(false)
const cloudSavedTip = ref<string | null>(null)
const importError = ref<string | null>(null)
const exportError = ref<string | null>(null)
let exportErrorTimer = 0
const fileInput = ref<HTMLInputElement | null>(null)
const canvasRef = ref<InstanceType<typeof GraphCanvas> | null>(null)

/** Phase 6.6.2 移动端（≤760px）：更多面板 / 源输入面板开关（桌面端不生效） */
const mobileMoreOpen = ref(false)
const mobilePanelOpen = ref(false)

/** Phase 6.6.3（C2）：palette 工具栏轨道折叠（桌面生效；移动端随「更多」显示） */
const paletteCollapsed = ref(false)

const panelCollapsed = ref(false)
const draftTime = computed(() => {
  const savedAt = editor.pendingDraft?.savedAt
  return savedAt === undefined
    ? ''
    : new Date(savedAt).toLocaleString(locale.value === 'zh-CN' ? 'zh-CN' : 'en-US')
})

const connectionPrompt = computed(() => {
  const pending = editor.pendingConnection
  if (pending === null) return null
  const fallback =
    config.value.connectionKinds.find((entry) => entry.kind === pending.kind)?.label ?? pending.kind
  const label = gt.label(`${typePrefix.value}.connection.${pending.kind}`, fallback)
  return pending.sourceElementId === ''
    ? t.value.editor.connectPromptSource.replace('{label}', label)
    : t.value.editor.connectPromptTarget.replace('{label}', label)
})

/** 调色板/连线种类标签（graphType.* 回退原值） */
function kindLabel(kind: string, fallback: string): string {
  return gt.label(`${typePrefix.value}.palette.${kind}`, fallback)
}

/** 连线按钮短标签：去掉括注（继承（空心三角）→ 继承） */
function shortLabel(label: string): string {
  return label.replace(/\s*[（(].*$/, '')
}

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

/** Phase 6.4.3：载入示例库条目并立即生成（与「填充示例源」一致的一步式体验） */
function loadExample(example: ShellExample): void {
  editor.source = example.source
  generate()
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
    importError.value = t.value.errors.readFileFailed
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

async function handleExportPng(options?: { transparent?: boolean; scale?: number }): Promise<void> {
  const svgText = currentSvgText()
  const document_ = editor.document
  if (svgText === null || document_ === null) return
  try {
    await downloadPng(svgText, exportFilename(document_.metadata.name, 'png'), options)
  } catch (error) {
    showExportError(error instanceof Error ? error.message : t.value.errors.pngExportFailed)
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
  cloudSavedTip.value = t.value.dialog.saveCloud.savedTip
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
    cloudSavedTip.value = ok
      ? t.value.dialog.saveCloud.savedTip
      : (editor.cloudError ?? t.value.common.saveFailed)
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
  void editor.initFromDraft().then(() => {
    // 无草稿且首访（未见标记）→ 模板选择器替代"无解释的空画布"
    if (!editor.hasResult && !hasSeenFirstRun(props.diagramType)) {
      showTemplateChooser.value = true
    }
  })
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
    <TemplateChooser
      v-if="showTemplateChooser"
      :diagram-type="diagramType"
      @choose="onTemplateChoose"
      @skip="onTemplateSkip"
    />
    <CoachMarks v-if="showCoach" @done="showCoach = false" />
    <div
      class="workbench"
      :class="{
        'workbench--collapsed': panelCollapsed,
        'workbench--mobile-panel': mobilePanelOpen,
      }"
    >
      <!-- 左：源文本 -->
      <aside class="workbench__panel">
        <header class="workbench__panel-head">
          <div>
            <h1 class="workbench__title">
              {{ t.editor.workbenchTitle.replace('{title}', configTitle) }}
            </h1>
            <p class="workbench__subtitle">{{ workbenchSubtitle }}</p>
          </div>
          <button
            type="button"
            class="workbench__collapse"
            :title="panelCollapsed ? t.editor.expandPanel : t.editor.collapsePanel"
            @click="panelCollapsed = !panelCollapsed"
          >
            {{ panelCollapsed ? '»' : '«' }}
          </button>
        </header>

        <div v-if="editor.pendingDraft !== null" class="workbench__draft-banner" role="status">
          <span>{{ t.editor.draftFound.replace('{time}', draftTime) }}</span>
          <span class="workbench__draft-actions">
            <button type="button" @click="restoreAndTrack()">{{ t.editor.restore }}</button>
            <button type="button" @click="editor.discardDraft()">{{ t.editor.discard }}</button>
          </span>
        </div>

        <!-- T16/D17：手绘图种不暴露开发式源码面板，也不呈现禁用的生成按钮 -->
        <div v-if="isManual" class="workbench__manual-note">
          <p>{{ t.editor.manualPanelHint }}</p>
        </div>
        <div v-else class="workbench__editor">
          <textarea
            v-model="editor.source"
            class="workbench__textarea"
            spellcheck="false"
            :placeholder="configSourcePlaceholder"
          ></textarea>
        </div>

        <div
          v-if="!isManual && editor.parseError !== null"
          class="workbench__import-error"
          role="alert"
        >
          {{ editor.parseError }}
        </div>
        <div v-if="!isManual && editor.parseWarnings.length > 0" class="workbench__warnings">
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
          <DsButton v-if="!isManual" variant="ghost" size="sm" @click="fillSampleSource">
            {{ t.editor.fillSampleSource }}
          </DsButton>
          <select
            v-if="props.examples !== undefined && props.examples.length > 0"
            class="toolbar__examples"
            :aria-label="t.editor.examplesLabel"
            :title="t.editor.examplesLabel"
            @change="
              (event) => {
                const item = props.examples?.find(
                  (e) => e.id === (event.target as HTMLSelectElement).value,
                )
                if (item !== undefined) loadExample(item)
              }
            "
          >
            <option value="" disabled selected>{{ t.editor.examplesLabel }}</option>
            <option v-for="example in props.examples" :key="example.id" :value="example.id">
              {{ example.label }}
            </option>
          </select>
          <DsButton variant="ghost" size="sm" @click="startBlank">{{
            t.editor.blankCanvas
          }}</DsButton>
          <DsButton variant="ghost" size="sm" @click="loadSampleDocument">
            {{ t.editor.sampleDocument }}
          </DsButton>
        </div>

        <div v-if="editor.hasResult" class="workbench__cloud">
          <DsButton size="sm" :disabled="editor.cloudSaving" @click="handleSaveCloud">
            {{
              editor.cloudSaving
                ? t.common.saving
                : editor.cloudDiagram !== null
                  ? t.common.save
                  : t.editor.saveToCloud
            }}
          </DsButton>
          <DsButton variant="ghost" size="sm" @click="triggerImport">
            {{ t.editor.importJson }}
          </DsButton>
          <span v-if="cloudSavedTip" class="workbench__cloud-tip">{{ cloudSavedTip }}</span>
          <span v-else-if="editor.cloudError" class="workbench__cloud-error">{{
            editor.cloudError
          }}</span>
        </div>
      </aside>

      <!-- 中：工具栏（三级层次）+ 调色板 + 画布 -->
      <main class="workbench__main">
        <header
          class="toolbar"
          :class="{ 'toolbar--more-open': mobileMoreOpen }"
          role="toolbar"
          :aria-label="configTitle"
        >
          <!-- L1 · 唯一强主操作：生成（手绘图种无 parser，不呈现假生成按钮） -->
          <button
            v-if="!isManual"
            type="button"
            class="toolbar__generate"
            :disabled="editor.source.trim().length === 0 || editor.generating"
            @click="generate"
          >
            {{
              editor.generating
                ? t.editor.generating
                : t.editor.generate.replace('{title}', configTitle)
            }}
          </button>
          <span v-if="!isManual" class="toolbar__sep" aria-hidden="true" />

          <!-- 移动端首层（≤760px 可见）：示例 / 输入面板 / 更多 -->
          <div class="toolbar__mobile-actions">
            <select
              v-if="props.examples !== undefined && props.examples.length > 0"
              class="toolbar__examples"
              :aria-label="t.editor.examplesLabel"
              :title="t.editor.examplesLabel"
              @change="
                (event) => {
                  const item = props.examples?.find(
                    (e) => e.id === (event.target as HTMLSelectElement).value,
                  )
                  if (item !== undefined) loadExample(item)
                }
              "
            >
              <option value="" disabled selected>{{ t.editor.examplesLabel }}</option>
              <option v-for="example in props.examples" :key="example.id" :value="example.id">
                {{ example.label }}
              </option>
            </select>
            <button
              type="button"
              class="toolbar__mobile-toggle"
              :class="{ 'is-active': mobilePanelOpen }"
              :aria-expanded="mobilePanelOpen"
              @click="mobilePanelOpen = !mobilePanelOpen"
            >
              {{ t.editor.inputPanelLabel }}
            </button>
            <button
              type="button"
              class="toolbar__mobile-toggle"
              :class="{ 'is-active': mobileMoreOpen }"
              :aria-expanded="mobileMoreOpen"
              @click="mobileMoreOpen = !mobileMoreOpen"
            >
              {{ t.editor.moreLabel }} ▾
            </button>
          </div>

          <!-- L2/L3 与元信息：桌面直接展开；移动端折叠进「更多」 -->
          <div class="toolbar__more">
            <div class="toolbar__group">
              <button type="button" :disabled="!editor.canUndo" @click="editor.undo()">
                {{ t.editor.undo }}
              </button>
              <button type="button" :disabled="!editor.canRedo" @click="editor.redo()">
                {{ t.editor.redo }}
              </button>
            </div>
            <span class="toolbar__sep" aria-hidden="true" />
            <div class="toolbar__group">
              <button
                type="button"
                :disabled="!editor.hasResult || editor.layoutRunning"
                @click="editor.applyAutoLayout()"
              >
                {{ editor.layoutRunning ? t.editor.layoutRunning : t.editor.relayout }}
              </button>
              <button type="button" :disabled="!editor.hasResult" @click="editor.fitView()">
                {{ t.editor.fitCanvas }}
              </button>
              <button type="button" :disabled="!editor.hasResult" @click="editor.resetView()">
                {{ t.editor.resetView }}
              </button>
              <button
                type="button"
                @click="
                  editor.setDirection(editor.document?.settings.direction === 'LR' ? 'TB' : 'LR')
                "
              >
                {{
                  editor.document?.settings.direction === 'LR'
                    ? t.editor.directionHorizontal
                    : t.editor.directionVertical
                }}
              </button>
              <label class="toolbar__check">
                <input
                  type="checkbox"
                  :checked="editor.document?.settings.snapToGrid ?? true"
                  @change="editor.setSnapToGrid(eventChecked($event))"
                />
                {{ t.editor.snapToGrid }}
              </label>
            </div>
            <span class="toolbar__sep" aria-hidden="true" />
            <div v-if="editor.hasResult" class="toolbar__group toolbar__group--quiet">
              <!-- EXPORT-PRIORITY-01：PNG/SVG 为主位；JSON 降权（高级/文档格式） -->
              <button type="button" class="toolbar__quiet" @click="handleExportPng()">
                {{ t.editor.exportPng }}
              </button>
              <button
                type="button"
                class="toolbar__quiet"
                @click="handleExportPng({ transparent: true })"
              >
                {{ t.editor.exportPngTransparent }}
              </button>
              <button type="button" class="toolbar__quiet" @click="handleExportPng({ scale: 3 })">
                {{ t.editor.exportPng3x }}
              </button>
              <button type="button" class="toolbar__quiet" @click="handleExportSvg">
                {{ t.editor.exportSvg }}
              </button>
              <button
                type="button"
                class="toolbar__quiet toolbar__quiet--advanced"
                :title="t.editor.exportJsonTitle"
                @click="handleExportJson"
              >
                {{ t.editor.exportJson }}
              </button>
            </div>
            <div class="toolbar__meta">
              <ShortcutsHelp />
              <span
                v-if="editor.document !== null"
                class="toolbar__name"
                :title="t.editor.renameHint"
              >
                <input
                  class="toolbar__name-input"
                  :value="editor.document.metadata.name"
                  @change="editor.renameDocument(eventValue($event))"
                />
              </span>
              <select
                v-if="diagramType === 'DFD' && editor.document !== null"
                class="toolbar__dfd-level"
                :title="t.editor.dfdLevel"
                :value="editor.document.metadata.dfdLevel ?? 0"
                @change="setDfdLevel($event)"
              >
                <option :value="0">Context / Level 0</option>
                <option :value="1">Level 1</option>
                <option :value="2">Level 2</option>
              </select>
              <span class="toolbar__count">{{
                t.editor.countSummary
                  .replace('{elements}', String(editor.elementCount))
                  .replace('{connections}', String(editor.connectionCount))
              }}</span>
            </div>
          </div>
          <span v-if="exportError !== null" class="toolbar__export-error" role="alert">{{
            exportError
          }}</span>
        </header>

        <div v-if="connectionPrompt !== null" class="connection-prompt" role="status">
          {{ connectionPrompt }}
        </div>

        <!-- Phase 6.6.3（C2）：palette 与全局工具栏分层——
             palette 成为画布左侧的可折叠工具栏轨道，不再与顶部全局控件抢横向层级 -->
        <div class="workbench__stage">
          <div
            class="palette"
            :class="{ 'palette--collapsed': paletteCollapsed }"
            role="toolbar"
            :aria-label="t.editor.paletteAria"
          >
            <button
              type="button"
              class="palette__collapse"
              :aria-expanded="!paletteCollapsed"
              :aria-label="t.editor.paletteAria"
              @click="paletteCollapsed = !paletteCollapsed"
            >
              {{ paletteCollapsed ? '»' : '«' }}
            </button>
            <button
              v-for="item in config.palette"
              :key="item.kind"
              type="button"
              class="palette__item"
              :title="t.editor.addKind.replace('{label}', kindLabel(item.kind, item.label))"
              @click="onPaletteClick(item.kind)"
            >
              <span class="palette__glyph">{{ item.glyph }}</span>
              <span class="palette__label">{{ kindLabel(item.kind, item.label) }}</span>
            </button>
            <span class="palette__divider" aria-hidden="true"></span>
            <button
              v-for="item in config.connectionKinds"
              :key="`c-${item.kind}`"
              type="button"
              class="palette__item"
              :title="gt.label(`${typePrefix}.connection.${item.kind}`, item.label)"
              @click="editor.beginConnection(item.kind)"
            >
              <span class="palette__glyph">→</span>
              <span class="palette__label">{{
                shortLabel(gt.label(`${typePrefix}.connection.${item.kind}`, item.label))
              }}</span>
            </button>
          </div>

          <div class="canvas-host">
            <div v-if="editor.document === null" class="canvas-empty">
              <p>
                {{
                  t.editor.canvasEmptyGenerate
                    .replace('{source}', configSourceLabel)
                    .replace('{title}', configTitle)
                }}
              </p>
            </div>
            <GraphCanvas v-else ref="canvasRef" :diagram-type="diagramType" />
          </div>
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
          <span v-if="editor.validationIssues.length === 0" class="issue issue--ok">{{
            t.editor.validationOk
          }}</span>
          <span v-if="editor.validationIssues.length > 6" class="issue issue--info">
            {{ t.editor.moreIssues.replace('{count}', String(editor.validationIssues.length - 6)) }}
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
.workbench__manual-note {
  margin: 10px 14px;
  padding: 12px 14px;
  border: 1px dashed var(--ds-border, #e2e8f0);
  border-radius: 10px;
  background: var(--ds-bg-subtle, #f8fafc);
  color: var(--ds-color-text-secondary, #475569);
  font-size: 12.5px;
  line-height: 1.6;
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
  gap: 10px;
  align-items: center;
  padding: 8px 14px;
  border-bottom: 1px solid var(--ds-border, #e2e8f0);
  background: var(--ds-bg, #fff);
  font-size: 12.5px;
}
/* Phase 6.6.2 三级操作层次：L1 强主操作（唯一）/ L2 编辑 / L3 工具（弱化）。
   C3：主按钮圆角/字重与 DsButton 主样式对齐（跨工作台一致） */
.toolbar__generate {
  border: none;
  border-radius: 8px;
  padding: 5px 16px;
  background: var(--ds-primary, #2563eb);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.toolbar__generate:hover:not(:disabled) {
  background: var(--ds-primary-strong, #1d4ed8);
}
.toolbar__generate:disabled {
  opacity: 0.45;
  cursor: default;
}
.toolbar__sep {
  width: 1px;
  align-self: stretch;
  margin-block: 3px;
  background: var(--ds-border, #e2e8f0);
}
.toolbar__group {
  display: flex;
  gap: 6px;
}
.toolbar__group--quiet {
  gap: 2px;
  margin-left: 4px;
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
/* L3 · 工具（导出）：无框弱化样式，悬停浮现 */
.toolbar__quiet {
  border: none !important;
  background: transparent !important;
  color: var(--ds-text-muted, #64748b) !important;
  padding: 4px 8px !important;
}
.toolbar__quiet:hover:not(:disabled) {
  color: var(--ds-primary, #2563eb) !important;
  background: color-mix(in srgb, var(--ds-primary, #2563eb) 7%, transparent) !important;
  border-radius: 6px;
}
/* EXPORT-PRIORITY-01：JSON 降权——虚线分隔 + 更弱字色（仍可用，非隐藏） */
.toolbar__quiet--advanced {
  margin-left: 6px;
  padding-left: 10px !important;
  border-left: 1px dashed #cbd5e1 !important;
  font-size: 12px !important;
  opacity: 0.85;
}
/* 桌面端：更多容器透明展开（子项直接参与工具栏 flex） */
.toolbar__more {
  display: contents;
}
.toolbar__mobile-actions {
  display: none;
}
.toolbar__mobile-toggle {
  border: 1px solid var(--ds-border, #cbd5e1) !important;
  background: var(--ds-bg, #fff) !important;
}
.toolbar__mobile-toggle.is-active {
  border-color: var(--ds-primary, #2563eb) !important;
  color: var(--ds-primary, #2563eb) !important;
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

/* Phase 6.6.3（C2）：画布舞台——palette 竖向工具栏轨道 + 画布主体 */
.workbench__stage {
  flex: 1;
  display: flex;
  min-height: 0;
  min-width: 0;
}

.palette {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 4px;
  width: 96px;
  padding: 6px;
  border-right: 1px solid var(--ds-border, #e2e8f0);
  border-bottom: none;
  background: var(--ds-bg, #fff);
  overflow-y: auto;
}
.palette--collapsed {
  width: 46px;
}
.palette--collapsed .palette__label {
  display: none;
}
.palette__collapse {
  align-self: center;
  margin-bottom: 2px;
  width: 30px;
  height: 22px;
  border: 1px solid var(--ds-border, #cbd5e1);
  border-radius: 6px;
  background: var(--ds-bg, #fff);
  color: var(--ds-text-muted, #64748b);
  font-size: 11px;
  cursor: pointer;
}
.palette__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  padding: 6px 2px;
  cursor: pointer;
  font-size: 11px;
  line-height: 1.25;
  text-align: center;
  color: var(--ds-text, #1e293b);
}
.palette__item:hover {
  border-color: var(--ds-primary, #2563eb);
  color: var(--ds-primary, #2563eb);
}
.palette__glyph {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 13px;
  color: var(--ds-text-muted, #64748b);
}
.palette__divider {
  height: 1px;
  width: auto;
  margin: 4px 2px;
  background: var(--ds-border, #e2e8f0);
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

/* Phase 6.4：移动端单列（面板在上可滚动，画布在下铺满）——
   修复 390/430 视口下 300px 面板 + 画布最小内容宽导致的横向溢出。
   Phase 6.6.2：真实移动控制模式——首层仅 生成/示例/输入/更多，
   源面板默认收起（workbench--mobile-panel 展开），画布成为视觉主体。 */
@media (max-width: 760px) {
  .workbench {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(320px, 1fr);
  }
  .workbench__panel {
    display: none;
  }
  .workbench--mobile-panel .workbench__panel {
    display: flex;
    max-height: 48vh;
    overflow-y: auto;
    border-right: none;
    border-bottom: 1px solid var(--ds-border, #e2e8f0);
  }
  .workbench__main {
    min-width: 0;
  }
  .toolbar {
    gap: 8px;
  }
  .toolbar__generate {
    padding: 5px 12px;
    font-size: 12.5px;
  }
  .toolbar__mobile-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }
  .toolbar__mobile-toggle {
    padding: 4px 8px !important;
    font-size: 12px;
  }
  .toolbar__more {
    display: none;
  }
  .toolbar--more-open .toolbar__more {
    display: grid;
    grid-template-columns: 1fr;
    gap: 10px;
    width: 100%;
    padding-top: 10px;
    border-top: 1px dashed var(--ds-border, #e2e8f0);
  }
  .toolbar--more-open .toolbar__sep {
    display: none;
  }
  .toolbar--more-open .toolbar__group {
    flex-wrap: wrap;
  }
  .toolbar--more-open .toolbar__meta {
    margin-left: 0;
    flex-wrap: wrap;
  }
  /* palette 随「更多」显示：移动端不再常驻占位，展开时为横向滚动条 */
  .workbench__stage {
    flex-direction: column;
  }
  .palette {
    display: none;
    width: 100%;
    flex-direction: row;
    align-items: center;
    border-right: none;
    border-bottom: 1px solid var(--ds-border, #e2e8f0);
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    padding: 8px 10px;
  }
  .toolbar--more-open ~ .workbench__stage .palette {
    display: flex;
  }
  .palette__item {
    flex: none;
    flex-direction: row;
    gap: 5px;
    padding: 5px 8px;
    font-size: 12px;
  }
  .palette__collapse {
    display: none;
  }
  .palette__divider {
    height: auto;
    width: 1px;
    margin: 2px 4px;
    align-self: stretch;
  }
}

/* Phase 6.4.3：示例库下拉（与 ghost 按钮同高同风格） */
.toolbar__examples {
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--ds-border, #d5dbe6);
  border-radius: 6px;
  background: transparent;
  font-size: 12.5px;
  color: var(--ds-text-secondary, #5b6879);
}
</style>
