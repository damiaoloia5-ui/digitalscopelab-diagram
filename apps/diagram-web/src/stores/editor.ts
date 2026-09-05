import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import {
  applyLayoutCommand,
  createCommandStack,
  deserializeDocument,
  erModelToDocument,
  moveNodeCommand,
  parseSqlToErModel,
  serializeDocument,
  type DiagramCommand,
  type DiagramDocument,
  type DocumentViewport,
  type ErEntityNode,
  type ParseIssue,
  type Point,
} from '@digitalscopelab/diagram-core'

import type { DiagramDetail } from '@digitalscopelab/types'

import { api } from '@/api'

import { measureEntityNode } from '@/components/er/measure'
import { tracker } from '@digitalscopelab/analytics'
import { computeLayout, type LayoutDirection } from '@/services/layout'
import { loadDraft, saveDraft, WORKBENCH_DRAFT_KEY, type WorkbenchDraft } from '@/services/draft'

/**
 * 编辑器状态（P5 生成与浏览；P6 命令栈编辑、拖拽、本地草稿；P7 布局；P9 云端）。
 *
 * - 文档只经命令修改（不可变），undo/redo 由命令栈承载；
 * - viewport 是高频交互状态：只存于 store，序列化/保存时写回 document；
 * - 草稿自动保存：文档或 SQL 变化后 1.5s 节流写 IndexedDB。
 */

const GRID_SIZE = 8
const AUTOSAVE_DELAY_MS = 1500

export const useEditorStore = defineStore('editor', () => {
  const document = ref<DiagramDocument | null>(null)
  const sql = ref('')
  const parseIssues = ref<ParseIssue[]>([])
  const modelIssues = ref<string[]>([])
  const generating = ref(false)
  const selectedNodeId = ref<string | null>(null)
  const viewport = ref<DocumentViewport>({ x: 80, y: 60, zoom: 1 })
  const canvasSize = ref({ width: 0, height: 0 })
  const fitRequested = ref(0)

  /** 拖拽预览（世界坐标位移），提交为命令后清空 */
  const dragPreview = ref<{ nodeId: string; dx: number; dy: number } | null>(null)

  const commandStack = createCommandStack()
  const canUndo = ref(false)
  const canRedo = ref(false)
  /** 草稿恢复横幅 */
  const pendingDraft = ref<WorkbenchDraft | null>(null)
  const draftSavedAt = ref<string | null>(null)
  const initialized = ref(false)

  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let draftRevision = 0
  let suppressAutosave = false

  const selectedNode = computed(
    () =>
      (document.value?.nodes.find((node) => node.id === selectedNodeId.value) as
        ErEntityNode | undefined) ?? null,
  )

  const entityCount = computed(() => document.value?.nodes.length ?? 0)
  const relationCount = computed(() => document.value?.edges.length ?? 0)
  const hasResult = computed(() => document.value !== null && document.value.nodes.length > 0)

  /** 拖拽中节点的显示位移 */
  function previewOffsetOf(nodeId: string): { dx: number; dy: number } {
    if (dragPreview.value?.nodeId === nodeId) {
      return { dx: dragPreview.value.dx, dy: dragPreview.value.dy }
    }
    return { dx: 0, dy: 0 }
  }

  function syncStackFlags(): void {
    canUndo.value = commandStack.canUndo()
    canRedo.value = commandStack.canRedo()
  }

  /** 所有编辑入口：经命令栈应用并触发自动保存 */
  function applyCommand(command: DiagramCommand): void {
    if (document.value === null) return
    document.value = commandStack.execute(command, document.value)
    syncStackFlags()
  }

  function undo(): void {
    if (document.value === null) return
    document.value = commandStack.undo(document.value)
    if (selectedNodeId.value !== null && selectedNode.value === null) selectedNodeId.value = null
    syncStackFlags()
  }

  function redo(): void {
    if (document.value === null) return
    document.value = commandStack.redo(document.value)
    syncStackFlags()
  }

  /* ---------------- 生成与浏览（P5） ---------------- */

  function generateFromSql(source: string): void {
    generating.value = true
    try {
      const result = parseSqlToErModel(source)
      parseIssues.value = result.parseIssues
      modelIssues.value = result.issues

      if (result.model.entities.length > 0) {
        document.value = erModelToDocument(result.model, {
          name: guessDocumentName(source),
        })
        selectedNodeId.value = null
        commandStack.clear()
        syncStackFlags()
        fitRequested.value += 1
        tracker().track({
          type: 'parse_success',
          props: {
            entities: result.model.entities.length,
            relations: result.model.relations.length,
          },
        })
        tracker().track({ type: 'diagram_generated' })
      } else {
        document.value = null
        commandStack.clear()
        syncStackFlags()
        tracker().track({ type: 'parse_failure', props: { issues: result.parseIssues.length } })
      }
    } finally {
      generating.value = false
    }
  }

  function selectNode(nodeId: string | null): void {
    selectedNodeId.value = nodeId
  }

  function setViewport(next: DocumentViewport): void {
    viewport.value = next
  }

  function zoomAt(screenX: number, screenY: number, factor: number): void {
    const current = viewport.value
    const nextZoom = Math.min(2.5, Math.max(0.15, current.zoom * factor))
    if (nextZoom === current.zoom) return
    const worldX = (screenX - current.x) / current.zoom
    const worldY = (screenY - current.y) / current.zoom
    viewport.value = {
      zoom: nextZoom,
      x: screenX - worldX * nextZoom,
      y: screenY - worldY * nextZoom,
    }
  }

  function fitView(): void {
    if (document.value === null || document.value.nodes.length === 0) return
    const { width, height } = canvasSize.value
    if (width <= 0 || height <= 0) return

    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const node of document.value.nodes) {
      const metrics = measureEntityNode(node)
      minX = Math.min(minX, node.position.x)
      minY = Math.min(minY, node.position.y)
      maxX = Math.max(maxX, node.position.x + metrics.width)
      maxY = Math.max(maxY, node.position.y + metrics.height)
    }

    const padding = 60
    const zoom = Math.min(
      1.2,
      Math.max(
        0.15,
        Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY)),
      ),
    )
    viewport.value = {
      zoom,
      x: width / 2 - ((minX + maxX) / 2) * zoom,
      y: height / 2 - ((minY + maxY) / 2) * zoom,
    }
  }

  function resetView(): void {
    viewport.value = { x: 80, y: 60, zoom: 1 }
  }

  function registerCanvasSize(width: number, height: number): void {
    canvasSize.value = { width, height }
  }

  function clear(): void {
    document.value = null
    parseIssues.value = []
    modelIssues.value = []
    selectedNodeId.value = null
    commandStack.clear()
    syncStackFlags()
  }

  /* ---------------- 拖拽（P6）：预览 + 提交命令 ---------------- */

  function beginDrag(nodeId: string): void {
    dragPreview.value = { nodeId, dx: 0, dy: 0 }
  }

  function updateDrag(dx: number, dy: number): void {
    if (dragPreview.value === null) return
    dragPreview.value.dx = dx
    dragPreview.value.dy = dy
  }

  /** 提交拖拽：生成 moveNodeCommand（网格吸附按 settings） */
  function commitDrag(): void {
    const preview = dragPreview.value
    dragPreview.value = null
    const node = document.value?.nodes.find((item) => item.id === preview?.nodeId)
    if (preview === null || node === undefined) return
    if (Math.abs(preview.dx) < 1 && Math.abs(preview.dy) < 1) return

    let toX = node.position.x + preview.dx
    let toY = node.position.y + preview.dy
    if (document.value?.settings.snapToGrid === true) {
      toX = Math.round(toX / GRID_SIZE) * GRID_SIZE
      toY = Math.round(toY / GRID_SIZE) * GRID_SIZE
    }

    applyCommand(moveNodeCommand(node.id, { ...node.position }, { x: toX, y: toY }))
  }

  function cancelDrag(): void {
    dragPreview.value = null
  }

  /* ---------------- 云端（P9） ---------------- */

  const cloudDiagram = ref<DiagramDetail | null>(null)
  const cloudSaving = ref(false)
  const cloudError = ref<string | null>(null)

  async function loadCloudDiagram(diagramId: string): Promise<boolean> {
    cloudError.value = null
    try {
      const detail = await api.get<DiagramDetail>(`/api/v1/diagrams/${diagramId}`)
      document.value = deserializeDocument(JSON.stringify(detail.document))
      commandStack.clear()
      syncStackFlags()
      selectedNodeId.value = null
      cloudDiagram.value = detail
      fitRequested.value += 1
      return true
    } catch {
      cloudError.value = '云端图表加载失败（可能已被删除或无权访问）'
      return false
    }
  }

  /** 更新已绑定的云端图表 */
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
      tracker().track({ type: 'save_cloud' })
      return true
    } catch {
      cloudError.value = '保存失败，请稍后重试'
      return false
    } finally {
      cloudSaving.value = false
    }
  }

  /** 另存为新图表 */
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
      tracker().track({ type: 'save_cloud', props: { mode: 'create' } })
      return true
    } catch {
      cloudError.value = '保存失败，请稍后重试'
      return false
    } finally {
      cloudSaving.value = false
    }
  }

  function detachCloud(): void {
    cloudDiagram.value = null
  }

  /* ---------------- 导入（P8） ---------------- */

  function importDocument(text: string): string | null {
    try {
      const imported = deserializeDocument(text)
      document.value = imported
      commandStack.clear()
      syncStackFlags()
      selectedNodeId.value = null
      fitRequested.value += 1
      return null
    } catch (error) {
      return error instanceof Error ? error.message : '导入失败：文件不是有效的 DiagramDocument'
    }
  }

  /* ---------------- 自动布局（P7） ---------------- */

  const layoutRunning = ref(false)

  async function applyAutoLayout(direction: LayoutDirection): Promise<void> {
    const current = document.value
    if (current === null || current.nodes.length === 0) return
    layoutRunning.value = true
    try {
      const { positions } = await computeLayout(current, direction)
      if (positions.size === 0) return
      const moves = current.nodes
        .map((node) => {
          const to = positions.get(node.id)
          return to === undefined ? null : { nodeId: node.id, from: { ...node.position }, to }
        })
        .filter((move): move is { nodeId: string; from: Point; to: Point } => move !== null)
      if (moves.length === 0) return
      applyCommand(applyLayoutCommand(moves))
      fitView()
    } finally {
      layoutRunning.value = false
    }
  }

  /* ---------------- 草稿（P6） ---------------- */

  async function initFromDraft(): Promise<void> {
    suppressAutosave = true
    try {
      const draft = await loadDraft(WORKBENCH_DRAFT_KEY)
      if (draft !== null) {
        sql.value = draft.sql
        if (typeof draft.documentJson === 'string' && draft.documentJson.length > 0) {
          pendingDraft.value = draft
        }
      }
    } catch {
      // IndexedDB 不可用（隐私模式等）：静默降级为无草稿
    } finally {
      initialized.value = true
      // 等待初始化引发的 watch 触发过去之后再恢复自动保存
      setTimeout(() => {
        suppressAutosave = false
      }, 0)
    }
  }

  function restoreDraft(): void {
    const draft = pendingDraft.value
    pendingDraft.value = null
    if (draft === null || draft.documentJson === null) return
    document.value = deserializeDocument(draft.documentJson)
    commandStack.clear()
    syncStackFlags()
    fitRequested.value += 1
  }

  function discardDraft(): void {
    pendingDraft.value = null
  }

  async function persistDraft(): Promise<void> {
    if (suppressAutosave) return
    if (document.value === null && pendingDraft.value !== null) return
    if (document.value === null && sql.value.trim().length === 0) return
    const draft: WorkbenchDraft = {
      documentJson: document.value === null ? null : serializeDocument(document.value),
      sql: sql.value,
      savedAt: new Date().toISOString(),
      revision: (draftRevision += 1),
    }
    try {
      await saveDraft(WORKBENCH_DRAFT_KEY, draft)
      draftSavedAt.value = draft.savedAt
    } catch {
      // 保存失败不打断编辑
    }
  }

  watch([document, sql], () => {
    if (!initialized.value) return
    if (saveTimer !== undefined) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void persistDraft(), AUTOSAVE_DELAY_MS)
  })

  return {
    document,
    sql,
    parseIssues,
    modelIssues,
    generating,
    selectedNodeId,
    selectedNode,
    viewport,
    canvasSize,
    fitRequested,
    dragPreview,
    canUndo,
    canRedo,
    pendingDraft,
    draftSavedAt,
    initialized,
    entityCount,
    relationCount,
    hasResult,
    previewOffsetOf,
    applyCommand,
    undo,
    redo,
    generateFromSql,
    selectNode,
    setViewport,
    zoomAt,
    fitView,
    resetView,
    registerCanvasSize,
    clear,
    beginDrag,
    updateDrag,
    commitDrag,
    cancelDrag,
    importDocument,
    cloudDiagram,
    cloudSaving,
    cloudError,
    loadCloudDiagram,
    saveCloudDiagram,
    saveAsCloudDiagram,
    detachCloud,
    layoutRunning,
    applyAutoLayout,
    initFromDraft,
    restoreDraft,
    discardDraft,
    persistDraft,
  }
})

function guessDocumentName(source: string): string {
  const match = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?([\w$]+)/i.exec(source)
  if (match?.[1] !== undefined) return `ER 图 · ${match[1]} 等`
  return '未命名 ER 图'
}
