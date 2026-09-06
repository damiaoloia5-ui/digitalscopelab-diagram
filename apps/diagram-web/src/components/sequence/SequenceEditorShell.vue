<script setup lang="ts">
/**
 * 时序图编辑器壳（C3）：专用语义工作台。
 * 复用：草稿/云端/导出（克隆 SVG）/统一埋点；专用：SequenceCanvas/Inspector/store。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { tracker } from '@digitalscopelab/analytics'
import { DsButton } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import SaveToCloudDialog from '@/components/SaveToCloudDialog.vue'
import SequenceCanvas from './SequenceCanvas.vue'
import SequenceInspector from './SequenceInspector.vue'
import {
  buildExportSvg,
  computeGraphBounds,
  downloadJson,
  downloadPng,
  downloadSvg,
  exportFilename,
} from '@/services/graph-export'
import { useSequenceEditorStore } from '@/stores/sequence-editor'
import { useUserStore } from '@/stores/user'
import DiagramLayout from '@/layouts/DiagramLayout.vue'

const editor = useSequenceEditorStore()
const userStore = useUserStore()
const route = useRoute()

const loginOpen = ref(false)
const saveCloudOpen = ref(false)
const cloudSavedTip = ref<string | null>(null)
const importError = ref<string | null>(null)
const exportError = ref<string | null>(null)
let exportErrorTimer = 0
const fileInput = ref<HTMLInputElement | null>(null)
const canvasRef = ref<InstanceType<typeof SequenceCanvas> | null>(null)
const panelCollapsed = ref(false)

const SAMPLE_SOURCE = `participant 用户
participant 登录页
participant 认证服务
participant 用户库

activate 认证服务
用户 -> 登录页: 输入账号密码
登录页 -> 认证服务: 校验凭据
opt 开启验证码校验
  认证服务 -> 用户库: 查询风险记录
end
认证服务 -> 用户库: 查询用户
认证服务 --> 登录页: 签发会话
deactivate 认证服务`

const draftTime = computed(() => {
  const savedAt = editor.pendingDraft?.savedAt
  return savedAt === undefined ? '' : new Date(savedAt).toLocaleString('zh-CN')
})

/* ---------------- 生成与模板 ---------------- */

function generate(): void {
  const ok = editor.generateFromSource(editor.source)
  if (ok) {
    editor.detachCloud()
    tracker().track({
      type: 'diagram_generated',
      props: {
        diagramType: 'UML_SEQUENCE',
        elementCount: editor.participants.length,
        connectionCount: editor.messages.length,
      },
    })
  }
}

function fillSample(): void {
  editor.source = SAMPLE_SOURCE
}

function startBlank(): void {
  editor.startBlank()
  editor.detachCloud()
  tracker().track({ type: 'diagram_created', props: { diagramType: 'UML_SEQUENCE' } })
}

function loadSample(): void {
  editor.loadSample()
  editor.detachCloud()
  tracker().track({ type: 'diagram_created', props: { diagramType: 'UML_SEQUENCE' } })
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

function currentSvgText(): string | null {
  const svg = canvasRef.value?.root ?? null
  const document = editor.document
  if (svg === null || document === null) return null
  const bounds = computeGraphBounds('UML_SEQUENCE', [], editor.positions, {
    maxY: 150 + (editor.maxOrder + 1) * 64 + 60,
  })
  return buildExportSvg(svg, bounds, document.metadata.name)
}

function handleExportSvg(): void {
  const svgText = currentSvgText()
  const document = editor.document
  if (svgText === null || document === null) return
  downloadSvg(svgText, exportFilename(document.metadata.name, 'svg'))
  tracker().track({ type: 'export_svg', props: { diagramType: 'UML_SEQUENCE' } })
  tracker().track({
    type: 'diagram_exported',
    props: {
      diagramType: 'UML_SEQUENCE',
      exportType: 'svg',
      elementCount: editor.participants.length,
      connectionCount: editor.messages.length,
    },
  })
}

async function handleExportPng(): Promise<void> {
  const svgText = currentSvgText()
  const document = editor.document
  if (svgText === null || document === null) return
  try {
    await downloadPng(svgText, exportFilename(document.metadata.name, 'png'))
  } catch (error) {
    exportError.value = error instanceof Error ? error.message : 'PNG 导出失败'
    window.clearTimeout(exportErrorTimer)
    exportErrorTimer = window.setTimeout(() => {
      exportError.value = null
    }, 6000)
    return
  }
  tracker().track({ type: 'export_png', props: { diagramType: 'UML_SEQUENCE' } })
  tracker().track({
    type: 'diagram_exported',
    props: {
      diagramType: 'UML_SEQUENCE',
      exportType: 'png',
      elementCount: editor.participants.length,
      connectionCount: editor.messages.length,
    },
  })
}

function handleExportJson(): void {
  const document = editor.document
  if (document === null) return
  downloadJson(JSON.stringify(document, null, 2), exportFilename(document.metadata.name, 'json'))
  tracker().track({ type: 'export_json', props: { diagramType: 'UML_SEQUENCE' } })
  tracker().track({
    type: 'diagram_exported',
    props: {
      diagramType: 'UML_SEQUENCE',
      exportType: 'json',
      elementCount: editor.participants.length,
      connectionCount: editor.messages.length,
    },
  })
}

/* ---------------- 云端 ---------------- */

function onCloudSaved(diagramId: string): void {
  tracker().track({ type: 'save_cloud', props: { mode: 'create', diagramType: 'UML_SEQUENCE' } })
  tracker().track({
    type: 'diagram_saved',
    props: {
      diagramType: 'UML_SEQUENCE',
      mode: 'create',
      elementCount: editor.participants.length,
      connectionCount: editor.messages.length,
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
    tracker().track({ type: 'save_cloud', props: { mode: 'update', diagramType: 'UML_SEQUENCE' } })
    if (ok) {
      tracker().track({
        type: 'diagram_saved',
        props: {
          diagramType: 'UML_SEQUENCE',
          mode: 'update',
          elementCount: editor.participants.length,
          connectionCount: editor.messages.length,
        },
      })
    }
    cloudSavedTip.value = ok ? '已保存到云端 ✓' : (editor.cloudError ?? '保存失败')
    setTimeout(() => (cloudSavedTip.value = null), 2400)
    return
  }
  saveCloudOpen.value = true
}

function nameOf(event: Event): string {
  return (event.target as HTMLInputElement).value
}

function restoreAndTrack(): void {
  editor.restoreDraft()
  trackDraftOpened()
}

function trackDraftOpened(): void {
  tracker().track({
    type: 'diagram_opened',
    props: { diagramType: 'UML_SEQUENCE', source: 'draft' },
  })
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (editor.canUndo) event.preventDefault()
}

onMounted(() => {
  tracker().track({ type: 'page_view', props: { page: 'graph-uml_sequence' } })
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
                props: { diagramType: 'UML_SEQUENCE', source: 'cloud' },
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
      <!-- 左：交互脚本 -->
      <aside class="workbench__panel">
        <header class="workbench__panel-head">
          <div>
            <h1 class="workbench__title">UML 时序图工作台</h1>
            <p class="workbench__subtitle">书写交互脚本生成，或从空白画布开始</p>
          </div>
          <button
            type="button"
            class="workbench__collapse"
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
            placeholder="participant 用户&#10;用户 -> 页面: 提交订单&#10;opt 需要风控&#10;  页面 -> 风控: 校验&#10;end"
          ></textarea>
        </div>

        <div v-if="editor.parseError !== null" class="workbench__error" role="alert">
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
            {{ editor.generating ? '生成中…' : '生成时序图' }}
          </DsButton>
          <DsButton variant="ghost" size="sm" @click="fillSample">填充示例脚本</DsButton>
          <DsButton variant="ghost" size="sm" @click="startBlank">空白画布</DsButton>
          <DsButton variant="ghost" size="sm" @click="loadSample">示例文档</DsButton>
        </div>

        <div v-if="editor.hasResult" class="workbench__cloud">
          <DsButton size="sm" :disabled="editor.cloudSaving" @click="handleSaveCloud">
            {{
              editor.cloudSaving ? '保存中…' : editor.cloudDiagram !== null ? '保存' : '保存到云端'
            }}
          </DsButton>
          <DsButton variant="ghost" size="sm" @click="triggerImport">导入 JSON</DsButton>
          <span v-if="cloudSavedTip" class="workbench__cloud-tip">{{ cloudSavedTip }}</span>
          <span v-else-if="importError" class="workbench__cloud-error">{{ importError }}</span>
          <span v-else-if="editor.cloudError" class="workbench__cloud-error">{{
            editor.cloudError
          }}</span>
        </div>
      </aside>

      <!-- 中：工具栏 + 画布 -->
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
          </div>
          <div class="toolbar__group">
            <button
              type="button"
              :disabled="!editor.hasResult"
              @click="editor.addParticipant('participant')"
            >
              + 参与者
            </button>
            <button
              type="button"
              :disabled="!editor.hasResult"
              @click="editor.addParticipant('actor')"
            >
              + 角色
            </button>
            <button
              type="button"
              :disabled="!editor.hasResult"
              @click="canvasRef?.beginAddMessage()"
            >
              + 消息
            </button>
            <button type="button" :disabled="!editor.hasResult" @click="editor.addFragment('alt')">
              + alt
            </button>
            <button type="button" :disabled="!editor.hasResult" @click="editor.addFragment('opt')">
              + opt
            </button>
            <button type="button" :disabled="!editor.hasResult" @click="editor.addFragment('loop')">
              + loop
            </button>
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
            <input
              v-if="editor.document !== null"
              class="toolbar__name-input"
              :value="editor.document.metadata.name"
              @change="editor.renameDocument(nameOf($event))"
            />
            <span class="toolbar__count">
              参与者 {{ editor.participants.length }} · 消息 {{ editor.messages.length }} · 片段
              {{ editor.fragments.length }}
            </span>
          </div>
        </header>

        <div class="canvas-host">
          <div v-if="editor.document === null" class="canvas-empty">
            <p>从左侧书写交互脚本生成时序图，或点击工具栏「+ 参与者」从空白开始</p>
          </div>
          <SequenceCanvas v-else ref="canvasRef" />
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
        </footer>
      </main>

      <SequenceInspector />
    </div>

    <LoginDialog :open="loginOpen" @close="loginOpen = false" />
    <SaveToCloudDialog :open="saveCloudOpen" @close="saveCloudOpen = false" @saved="onCloudSaved" />
  </DiagramLayout>
</template>

<style scoped>
.workbench {
  display: grid;
  grid-template-columns: 360px 1fr 300px;
  gap: 0;
  flex: 1;
  min-height: 0;
  width: 100%;
}
.workbench--collapsed {
  grid-template-columns: 0 1fr 300px;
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
.workbench__error,
.workbench__warnings {
  margin: 8px 16px 0;
  font-size: 12px;
  padding: 6px 10px;
  border-radius: 6px;
}
.workbench__error {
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
  flex-wrap: wrap;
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
  flex-wrap: wrap;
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
.toolbar__meta {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}
.toolbar__name-input {
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 3px 6px;
  font-size: 13px;
  width: 160px;
  color: var(--ds-text, #0f172a);
  background: transparent;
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
.toolbar__count {
  color: var(--ds-text-muted, #64748b);
  font-size: 12px;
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
