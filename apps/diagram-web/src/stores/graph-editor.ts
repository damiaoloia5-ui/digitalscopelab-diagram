import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import {
  sampleActivitySemantic,
  sampleArchitectureSemantic,
  sampleDfdSemantic,
  sampleFunctionalModuleSemantic,
  sampleUseCaseSemantic,
  addGraphConnectionCommand,
  addGraphElementCommand,
  applyLayoutCommand,
  createCommandStack,
  createGraphDocument,
  deserializeDocument,
  isGraphDocument,
  moveElementCommand,
  newGraphConnection,
  nextGraphId,
  removeGraphConnectionCommand,
  removeGraphElementCascadeCommand,
  renameDocumentCommand,
  sampleClassDocument,
  sampleFlowchartDocument,
  serializeDocument,
  setViewportCommand,
  updateGraphConnectionDataCommand,
  updateGraphElementDataCommand,
  updateGraphSettingsCommand,
  validateGraphDiagram,
  type DiagramCommand,
  type GraphConnection,
  type GraphDiagramType,
  type GraphDocumentV2,
  type GraphElement,
  type GraphIssue,
} from '@digitalscopelab/diagram-core'

import type { DiagramDetail } from '@digitalscopelab/types'

import { api } from '@/api'
import { graphTypeTitle } from '@/composables/graph-type-label'
import { currentDictionary } from '@/locales'
import { measureGraphElement } from '@/services/graph-measure'
import { computeGraphLayout } from '@/services/graph-layout'
import {
  clearDraft,
  graphDraftKey,
  loadDraft,
  saveDraft,
  type GraphWorkbenchDraft,
} from '@/services/draft'

/**
 * 通用图形编辑器 store（F2 / ADR-013，三图种共享）：
 * - 工厂按图种生成独立 Pinia store（草稿/命令栈/云端状态互不串扰）；
 * - 所有编辑经命令栈（撤销/重做）；坐标在 views.relational.positions；
 * - 校验问题实时计算（错误/警告/信息三级）；
 * - 源文本（Java/交互脚本/流程脚本）→ 确定性解析 → 文档（generateFromSource 由页面注入解析器）。
 */

const GRID_SIZE = 8
const AUTOSAVE_DELAY_MS = 1500

/** 源文本解析结果（页面注入的确定性解析器输出） */
export interface ParsedSourceResult {
  elements: GraphElement[]
  connections: GraphConnection[]
  warnings: string[]
  name?: string
}

export interface CreateGraphEditorOptions {
  type: GraphDiagramType
  /** 页面注入的确定性解析器：返回 null 表示无法解析（页面自行提示） */
  parseSource?: (source: string) => ParsedSourceResult | null
}

export function createGraphEditorStore(options: CreateGraphEditorOptions) {
  const { type } = options
  return defineStore(`graph-editor-${type}`, () => {
    const document = ref<GraphDocumentV2 | null>(null)
    const source = ref('')
    const parseWarnings = ref<string[]>([])
    const parseError = ref<string | null>(null)
    const generating = ref(false)
    const selectedElementId = ref<string | null>(null)
    const selectedConnectionId = ref<string | null>(null)
    const canvasSize = ref({ width: 0, height: 0 })
    const fitRequested = ref(0)
    const dragPreview = ref<{ elementId: string; dx: number; dy: number } | null>(null)
    /** 连线创建模式：点击 source → 点击 target */
    const pendingConnection = ref<{ kind: string; sourceElementId: string } | null>(null)

    const commandStack = createCommandStack()
    const canUndo = ref(false)
    const canRedo = ref(false)
    const pendingDraft = ref<GraphWorkbenchDraft | null>(null)
    const draftSavedAt = ref<string | null>(null)
    const initialized = ref(false)

    let saveTimer: ReturnType<typeof setTimeout> | undefined
    let draftRevision = 0
    let suppressAutosave = false

    /* ---------------- 派生状态 ---------------- */

    const positions = computed(() => document.value?.views.relational.positions ?? {})
    /**
     * 有效位置（GRAPH-DRAG-EDGE-01 / P-D2）：committed + 拖动预览。
     * 边路由层消费它——router 不感知拖动的存在；预览不写入文档、不入命令栈
     * （commitDrag 语义不变）。节点渲染沿用 previewOffsetOf 管道，二者共享同一 dragPreview。
     */
    const effectivePositions = computed<Record<string, { x: number; y: number }>>(() => {
      const base = positions.value
      const preview = dragPreview.value
      if (preview === null) return base
      const from = base[preview.elementId]
      if (from === undefined) return base
      return {
        ...base,
        [preview.elementId]: { x: from.x + preview.dx, y: from.y + preview.dy },
      }
    })
    const viewport = computed(
      () => document.value?.views.relational.viewport ?? { x: 0, y: 0, zoom: 1 },
    )
    const elements = computed(() => document.value?.semantic.elements ?? [])
    const connections = computed(() => document.value?.semantic.connections ?? [])
    const elementCount = computed(() => elements.value.length)
    const connectionCount = computed(() => connections.value.length)
    const hasResult = computed(() => document.value !== null && elements.value.length > 0)

    const validationIssues = computed<GraphIssue[]>(() => {
      if (document.value === null) return []
      return validateGraphDiagram({ diagramType: type, semantic: document.value.semantic })
    })
    const errorIssues = computed(() =>
      validationIssues.value.filter((issue) => issue.severity === 'error'),
    )
    const warningIssues = computed(() =>
      validationIssues.value.filter((issue) => issue.severity === 'warning'),
    )

    const selectedElement = computed(
      () => elements.value.find((element) => element.id === selectedElementId.value) ?? null,
    )
    const selectedConnection = computed(
      () =>
        connections.value.find((connection) => connection.id === selectedConnectionId.value) ??
        null,
    )

    function previewOffsetOf(elementId: string): { dx: number; dy: number } {
      if (dragPreview.value?.elementId === elementId) {
        return { dx: dragPreview.value.dx, dy: dragPreview.value.dy }
      }
      return { dx: 0, dy: 0 }
    }

    function syncStackFlags(): void {
      canUndo.value = commandStack.canUndo()
      canRedo.value = commandStack.canRedo()
    }

    function applyCommand(command: DiagramCommand): void {
      const current = document.value
      if (current === null) return
      const next = commandStack.execute(command, current)
      if (!isGraphDocument(next)) return
      document.value = next
      syncStackFlags()
    }

    function undo(): void {
      const current = document.value
      if (current === null) return
      const next = commandStack.undo(current)
      if (!isGraphDocument(next)) return
      document.value = next
      syncStackFlags()
    }

    function redo(): void {
      const current = document.value
      if (current === null) return
      const next = commandStack.redo(current)
      if (!isGraphDocument(next)) return
      document.value = next
      syncStackFlags()
    }

    /* ---------------- 文档生命周期 ---------------- */

    function startBlank(name?: string): void {
      document.value = createGraphDocument(type, { name })
      selectedElementId.value = null
      selectedConnectionId.value = null
      commandStack.clear()
      syncStackFlags()
      fitRequested.value += 1
    }

    function loadSample(): void {
      const extra =
        type === 'UML_USE_CASE'
          ? sampleUseCaseSemantic()
          : type === 'UML_ACTIVITY'
            ? sampleActivitySemantic()
            : type === 'DFD'
              ? sampleDfdSemantic()
              : type === 'ARCHITECTURE'
                ? sampleArchitectureSemantic()
                : type === 'FUNCTIONAL_MODULE'
                  ? sampleFunctionalModuleSemantic()
                  : null
      if (extra !== null) {
        const base = createGraphDocument(type, { name: defaultSampleName(type) })
        document.value = { ...base, type, semantic: extra }
        selectedElementId.value = null
        selectedConnectionId.value = null
        commandStack.clear()
        syncStackFlags()
        void applyAutoLayout()
        return
      }
      const sample = type === 'UML_CLASS' ? sampleClassDocument() : sampleFlowchartDocument()
      document.value = sample
      selectedElementId.value = null
      selectedConnectionId.value = null
      commandStack.clear()
      syncStackFlags()
      fitRequested.value += 1
    }

    /** 由页面解析器生成（Java 源/交互脚本/流程脚本 → 文档） */
    function generateFromSource(text: string): boolean {
      if (options.parseSource === undefined) return false
      generating.value = true
      try {
        const result = options.parseSource(text)
        if (result === null || result.elements.length === 0) {
          const errors = currentDictionary().errors
          parseError.value = result === null ? errors.parseSourceFailed : errors.noElementsParsed
          parseWarnings.value = result?.warnings ?? []
          return false
        }
        parseError.value = null
        parseWarnings.value = result.warnings
        const generated: GraphDocumentV2 = {
          ...createGraphDocument(type, { name: result.name, source: 'import' }),
          semantic: { kind: 'graph', elements: result.elements, connections: result.connections },
        }
        document.value = generated
        selectedElementId.value = null
        selectedConnectionId.value = null
        commandStack.clear()
        syncStackFlags()
        fitRequested.value += 1
        return true
      } finally {
        generating.value = false
      }
    }

    function renameDocument(name: string): void {
      const current = document.value
      if (current === null || name === current.metadata.name) return
      applyCommand(renameDocumentCommand(current.metadata.name, name))
    }

    /* ---------------- 元素/连线操作（命令化） ---------------- */

    function addElement(
      kind: string,
      data: Record<string, unknown>,
      at?: { x: number; y: number },
    ): void {
      const current = document.value
      if (current === null) return
      const id = nextGraphId(
        kind,
        current.semantic.elements.map((element) => element.id),
      )
      const base = at ?? defaultDropPosition()
      const position = current.settings.snapToGrid
        ? {
            x: Math.round(base.x / GRID_SIZE) * GRID_SIZE,
            y: Math.round(base.y / GRID_SIZE) * GRID_SIZE,
          }
        : base
      applyCommand(addGraphElementCommand({ id, kind, data }, position))
      selectedElementId.value = id
      selectedConnectionId.value = null
    }

    function defaultDropPosition(): { x: number; y: number } {
      const current = document.value
      if (current === null) return { x: 80, y: 80 }
      const count = current.semantic.elements.length
      return { x: 80 + (count % 4) * 220, y: 80 + Math.floor(count / 4) * 180 }
    }

    function removeSelected(): void {
      const current = document.value
      if (current === null) return
      if (selectedElementId.value !== null) {
        applyCommand(removeGraphElementCascadeCommand(selectedElementId.value))
        selectedElementId.value = null
        return
      }
      if (selectedConnectionId.value !== null) {
        applyCommand(removeGraphConnectionCommand(selectedConnectionId.value))
        selectedConnectionId.value = null
      }
    }

    function updateElementData(elementId: string, patch: Record<string, unknown>): void {
      applyCommand(updateGraphElementDataCommand(elementId, patch))
    }

    function updateConnectionData(connectionId: string, patch: Record<string, unknown>): void {
      applyCommand(updateGraphConnectionDataCommand(connectionId, patch))
    }

    /** 连线创建：第一次点击选 source，第二次点击选 target */
    function beginConnection(kind: string): void {
      pendingConnection.value = { kind, sourceElementId: '' }
      selectedElementId.value = null
      selectedConnectionId.value = null
    }

    function clickElementForConnection(elementId: string): boolean {
      const pending = pendingConnection.value
      if (pending === null) return false
      if (pending.sourceElementId === '') {
        pendingConnection.value = { ...pending, sourceElementId: elementId }
        return true
      }
      if (pending.sourceElementId === elementId) {
        pendingConnection.value = null
        return true
      }
      const current = document.value
      if (current === null) return false
      const id = nextGraphId(
        'rel',
        current.semantic.connections.map((connection) => connection.id),
      )
      applyCommand(
        addGraphConnectionCommand(
          newGraphConnection(
            pending.kind,
            pending.sourceElementId,
            elementId,
            defaultConnectionData(pending.kind),
            id,
          ),
        ),
      )
      selectedConnectionId.value = id
      pendingConnection.value = null
      return true
    }

    function defaultConnectionData(_kind: string): Record<string, unknown> {
      return {}
    }

    function cancelConnection(): void {
      pendingConnection.value = null
    }

    function removeConnection(connectionId: string): void {
      applyCommand(removeGraphConnectionCommand(connectionId))
      if (selectedConnectionId.value === connectionId) selectedConnectionId.value = null
    }

    function removeElement(elementId: string): void {
      applyCommand(removeGraphElementCascadeCommand(elementId))
      if (selectedElementId.value === elementId) selectedElementId.value = null
    }

    /* ---------------- 选择 ---------------- */

    function selectElement(elementId: string | null): void {
      selectedElementId.value = elementId
      if (elementId !== null) selectedConnectionId.value = null
      if (pendingConnection.value !== null && elementId !== null) {
        clickElementForConnection(elementId)
      }
    }

    function selectConnection(connectionId: string | null): void {
      selectedConnectionId.value = connectionId
      if (connectionId !== null) selectedElementId.value = null
    }

    /* ---------------- 视口 ---------------- */

    function setViewport(viewport: { x: number; y: number; zoom: number }): void {
      const current = document.value
      if (current === null) return
      applyCommand(setViewportCommand('relational', current.views.relational.viewport, viewport))
    }

    function panBy(deltaX: number, deltaY: number): void {
      const current = document.value
      if (current === null) return
      const next = current.views.relational.viewport
      setViewport({ ...next, x: next.x + deltaX, y: next.y + deltaY })
    }

    function zoomAt(screenX: number, screenY: number, factor: number): void {
      const current = document.value
      if (current === null) return
      const nextZoom = Math.min(
        2.5,
        Math.max(0.15, current.views.relational.viewport.zoom * factor),
      )
      const zoom = current.views.relational.viewport.zoom
      if (nextZoom === zoom) return
      const worldX = (screenX - current.views.relational.viewport.x) / zoom
      const worldY = (screenY - current.views.relational.viewport.y) / zoom
      setViewport({
        zoom: nextZoom,
        x: screenX - worldX * nextZoom,
        y: screenY - worldY * nextZoom,
      })
    }

    function fitView(): void {
      const current = document.value
      if (current === null || current.semantic.elements.length === 0) return
      const { width, height } = canvasSize.value
      if (width <= 0 || height <= 0) return

      let minX = Number.POSITIVE_INFINITY
      let minY = Number.POSITIVE_INFINITY
      let maxX = Number.NEGATIVE_INFINITY
      let maxY = Number.NEGATIVE_INFINITY
      for (const element of current.semantic.elements) {
        const size = measureGraphElement(type, element)
        const position = current.views.relational.positions[element.id] ?? { x: 0, y: 0 }
        minX = Math.min(minX, position.x)
        minY = Math.min(minY, position.y)
        maxX = Math.max(maxX, position.x + size.width)
        maxY = Math.max(maxY, position.y + size.height)
      }

      const padding = 60
      const zoom = Math.min(
        1.2,
        Math.max(
          0.15,
          Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY)),
        ),
      )
      setViewport({
        zoom,
        x: width / 2 - ((minX + maxX) / 2) * zoom,
        y: height / 2 - ((minY + maxY) / 2) * zoom,
      })
    }

    function resetView(): void {
      setViewport({ x: 80, y: 60, zoom: 1 })
    }

    function registerCanvasSize(width: number, height: number): void {
      canvasSize.value = { width, height }
    }

    function clear(): void {
      document.value = null
      parseWarnings.value = []
      parseError.value = null
      selectedElementId.value = null
      selectedConnectionId.value = null
      commandStack.clear()
      syncStackFlags()
    }

    /* ---------------- 拖拽 ---------------- */

    function beginDrag(elementId: string): void {
      dragPreview.value = { elementId, dx: 0, dy: 0 }
    }

    function updateDrag(dx: number, dy: number): void {
      if (dragPreview.value === null) return
      dragPreview.value.dx = dx
      dragPreview.value.dy = dy
    }

    function commitDrag(): void {
      const preview = dragPreview.value
      dragPreview.value = null
      const current = document.value
      if (preview === null || current === null) return
      if (Math.abs(preview.dx) < 1 && Math.abs(preview.dy) < 1) return

      const from = current.views.relational.positions[preview.elementId] ?? { x: 0, y: 0 }
      let toX = from.x + preview.dx
      let toY = from.y + preview.dy
      if (current.settings.snapToGrid === true) {
        toX = Math.round(toX / GRID_SIZE) * GRID_SIZE
        toY = Math.round(toY / GRID_SIZE) * GRID_SIZE
      }
      applyCommand(
        moveElementCommand('relational', {
          elementId: preview.elementId,
          from,
          to: { x: toX, y: toY },
        }),
      )
    }

    function cancelDrag(): void {
      dragPreview.value = null
    }

    /* ---------------- 自动布局 ---------------- */

    const layoutRunning = ref(false)

    async function applyAutoLayout(): Promise<void> {
      const current = document.value
      if (current === null || current.semantic.elements.length === 0) return
      layoutRunning.value = true
      try {
        const { positions: next } = await computeGraphLayout(current)
        const moves = Object.entries(next).map(([elementId, to]) => ({
          elementId,
          from: current.views.relational.positions[elementId],
          to,
        }))
        if (moves.length === 0) return
        applyCommand(applyLayoutCommand('relational', moves))
        fitView()
      } finally {
        layoutRunning.value = false
      }
    }

    function setDirection(direction: 'LR' | 'TB'): void {
      const current = document.value
      if (current === null || current.settings.direction === direction) return
      applyCommand(updateGraphSettingsCommand({ direction }))
    }

    function setSnapToGrid(snapToGrid: boolean): void {
      const current = document.value
      if (current === null || current.settings.snapToGrid === snapToGrid) return
      applyCommand(updateGraphSettingsCommand({ snapToGrid }))
    }

    /* ---------------- 草稿 ---------------- */

    async function initFromDraft(): Promise<void> {
      suppressAutosave = true
      try {
        const draft = await loadDraft(graphDraftKey(type))
        if (draft !== null && 'source' in draft) {
          source.value = draft.source
          if (typeof draft.documentJson === 'string' && draft.documentJson.length > 0) {
            pendingDraft.value = draft
          }
        }
      } catch {
        // IndexedDB 不可用：静默降级
      } finally {
        initialized.value = true
        setTimeout(() => {
          suppressAutosave = false
        }, 0)
      }
    }

    function restoreDraft(): void {
      const draft = pendingDraft.value
      pendingDraft.value = null
      if (draft === null || draft.documentJson === null) return
      try {
        const restored = deserializeDocument(draft.documentJson)
        if (!isGraphDocument(restored) || restored.type !== type) return
        document.value = restored
        commandStack.clear()
        syncStackFlags()
        fitRequested.value += 1
      } catch {
        // 草稿损坏：忽略（用户可重新生成）
      }
    }

    async function discardDraft(): Promise<void> {
      pendingDraft.value = null
      suppressAutosave = true
      try {
        await clearDraft(graphDraftKey(type))
      } catch {
        // 清除失败不阻塞
      } finally {
        setTimeout(() => {
          suppressAutosave = false
        }, 0)
      }
    }

    async function persistDraft(): Promise<void> {
      if (suppressAutosave) return
      if (document.value === null && pendingDraft.value !== null) return
      if (document.value === null && source.value.trim().length === 0) return
      const draft: GraphWorkbenchDraft = {
        documentJson: document.value === null ? null : serializeDocument(document.value),
        source: source.value,
        savedAt: new Date().toISOString(),
        revision: (draftRevision += 1),
      }
      try {
        await saveDraft(graphDraftKey(type), draft)
        draftSavedAt.value = draft.savedAt
      } catch {
        // 保存失败静默
      }
    }

    watch([document, source], () => {
      if (!initialized.value) return
      if (saveTimer !== undefined) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => void persistDraft(), AUTOSAVE_DELAY_MS)
    })

    /* ---------------- 云端 ---------------- */

    const cloudDiagram = ref<DiagramDetail | null>(null)
    const cloudSaving = ref(false)
    const cloudError = ref<string | null>(null)

    async function loadCloudDiagram(diagramId: string): Promise<boolean> {
      cloudError.value = null
      try {
        const detail = await api.get<DiagramDetail>(`/api/v1/diagrams/${diagramId}`)
        const loaded = deserializeDocument(JSON.stringify(detail.document))
        if (!isGraphDocument(loaded) || loaded.type !== type) {
          cloudError.value = currentDictionary().errors.notGraphDiagram.replace(
            '{type}',
            graphTypeTitle(type),
          )
          return false
        }
        document.value = loaded
        commandStack.clear()
        syncStackFlags()
        selectedElementId.value = null
        selectedConnectionId.value = null
        cloudDiagram.value = detail
        fitRequested.value += 1
        return true
      } catch {
        cloudError.value = currentDictionary().errors.cloudLoadFailed
        return false
      }
    }

    async function saveCloudDiagram(): Promise<boolean> {
      const target = cloudDiagram.value
      const current = document.value
      if (target === null || current === null) return false
      cloudSaving.value = true
      cloudError.value = null
      try {
        const updated = await api.patch<DiagramDetail>(`/api/v1/diagrams/${target.id}`, {
          title: current.metadata.name,
          document: JSON.parse(serializeDocument(current)),
        })
        cloudDiagram.value = updated
        return true
      } catch {
        cloudError.value = currentDictionary().errors.saveRetryLater
        return false
      } finally {
        cloudSaving.value = false
      }
    }

    async function saveAsCloudDiagram(projectId: string, title: string): Promise<boolean> {
      const current = document.value
      if (current === null) return false
      cloudSaving.value = true
      cloudError.value = null
      try {
        const created = await api.post<DiagramDetail>(`/api/v1/projects/${projectId}/diagrams`, {
          title,
          document: JSON.parse(serializeDocument(current)),
        })
        cloudDiagram.value = created
        return true
      } catch {
        cloudError.value = currentDictionary().errors.saveRetryLater
        return false
      } finally {
        cloudSaving.value = false
      }
    }

    function detachCloud(): void {
      cloudDiagram.value = null
    }

    /* ---------------- 导入导出 ---------------- */

    function importDocument(text: string): string | null {
      try {
        const imported = deserializeDocument(text)
        if (!isGraphDocument(imported) || imported.type !== type) {
          return currentDictionary().errors.importGraphOnly.replace('{type}', graphTypeTitle(type))
        }
        document.value = imported
        commandStack.clear()
        syncStackFlags()
        selectedElementId.value = null
        selectedConnectionId.value = null
        fitRequested.value += 1
        return null
      } catch (error) {
        return error instanceof Error ? error.message : currentDictionary().errors.importInvalid
      }
    }

    return {
      diagramType: type,
      document,
      source,
      parseWarnings,
      parseError,
      generating,
      selectedElementId,
      selectedConnectionId,
      selectedElement,
      selectedConnection,
      canvasSize,
      fitRequested,
      dragPreview,
      pendingConnection,
      positions,
      effectivePositions,
      viewport,
      elements,
      connections,
      elementCount,
      connectionCount,
      hasResult,
      validationIssues,
      errorIssues,
      warningIssues,
      canUndo,
      canRedo,
      pendingDraft,
      draftSavedAt,
      initialized,
      layoutRunning,
      previewOffsetOf,
      applyCommand,
      undo,
      redo,
      startBlank,
      loadSample,
      generateFromSource,
      renameDocument,
      addElement,
      removeElement,
      removeSelected,
      updateElementData,
      updateConnectionData,
      beginConnection,
      cancelConnection,
      clickElementForConnection,
      removeConnection,
      selectElement,
      selectConnection,
      setViewport,
      panBy,
      zoomAt,
      fitView,
      resetView,
      registerCanvasSize,
      clear,
      beginDrag,
      updateDrag,
      commitDrag,
      cancelDrag,
      applyAutoLayout,
      setDirection,
      setSnapToGrid,
      initFromDraft,
      restoreDraft,
      discardDraft,
      persistDraft,
      importDocument,
      cloudDiagram,
      cloudSaving,
      cloudError,
      loadCloudDiagram,
      saveCloudDiagram,
      saveAsCloudDiagram,
      detachCloud,
    }
  })
}

function defaultSampleName(type: GraphDiagramType): string {
  if (type === 'UML_USE_CASE') return '学生选课系统用例图'
  if (type === 'UML_ACTIVITY') return '用户注册活动图'
  if (type === 'DFD') return '订单系统数据流图'
  if (type === 'ARCHITECTURE') return '三层系统架构图'
  if (type === 'FUNCTIONAL_MODULE') return '学生管理系统功能结构'
  return '示例图表'
}
