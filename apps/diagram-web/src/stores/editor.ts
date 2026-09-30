import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import {
  isErDocument,
  applyLayoutCommand,
  createCommandStack,
  deserializeDocument,
  erModelToDocument,
  moveElementCommand,
  parseSqlToErModel,
  positionOf,
  projectChen,
  projectRelational,
  serializeDocument,
  setNotationCommand,
  type DiagramCommand,
  type ErDocumentV2,
  type NotationId,
  type NotationViewState,
  type ParseIssue,
  type RelationalProjection,
} from '@digitalscopelab/diagram-core'

import type { DiagramDetail } from '@digitalscopelab/types'

import { api } from '@/api'
import { measureEntityNode } from '@/components/er/measure'
import { currentDictionary } from '@/locales'
import {
  clearDraft,
  loadDraft,
  saveDraft,
  WORKBENCH_DRAFT_KEY,
  type WorkbenchDraft,
} from '@/services/draft'
import { computeChenLayout, computeChenFallbackLayout, chenBounds } from '@/services/chen-layout'
import { computeLayout, type LayoutDirection } from '@/services/layout'

/**
 * 编辑器状态（R5：DiagramDocument v2 语义模型 + 双 notation 视图）。
 *
 * - document 为 v2；渲染层通过 relationalProjection 获得 v1 形状兼容视图；
 * - 所有编辑经 v2 命令栈（semantic + views 分离）；
 * - notation 切换不丢坐标（per-notation positions/viewport）；
 * - 草稿自动保存（1.5s 节流写 IndexedDB；忽略草稿真正清除存储）。
 */

const GRID_SIZE = 8
const AUTOSAVE_DELAY_MS = 1500

export const useEditorStore = defineStore('editor', () => {
  const document = ref<ErDocumentV2 | null>(null)
  const sql = ref('')
  const parseIssues = ref<ParseIssue[]>([])
  const modelIssues = ref<string[]>([])
  const generating = ref(false)
  const selectedNodeId = ref<string | null>(null)
  const canvasSize = ref({ width: 0, height: 0 })
  const fitRequested = ref(0)

  const dragPreview = ref<{ elementId: string; dx: number; dy: number } | null>(null)

  const commandStack = createCommandStack()
  const canUndo = ref(false)
  const canRedo = ref(false)
  const pendingDraft = ref<WorkbenchDraft | null>(null)
  const draftSavedAt = ref<string | null>(null)
  const initialized = ref(false)

  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let draftRevision = 0
  let suppressAutosave = false

  /* ---------------- 投影与派生状态 ---------------- */

  const notation = computed<NotationId>(() => document.value?.settings.notation ?? 'relational')

  const relationalProjection = computed<RelationalProjection | null>(() => {
    if (document.value === null) return null
    const base = projectRelational(document.value)
    // GRAPH-DRAG-EDGE-01（P-D2）：拖动预览并入投影有效位置——边路由（routeEdge）
    // 与节点渲染共用同一位置源，拖动中边实时重路由；预览不写文档、不入命令栈。
    const preview = dragPreview.value
    if (preview === null) return base
    const dragged = base.nodes.find((node) => node.id === preview.elementId)
    if (dragged === undefined) return base
    const nodes = base.nodes.map((node) =>
      node.id === preview.elementId
        ? {
            ...node,
            position: { x: node.position.x + preview.dx, y: node.position.y + preview.dy },
          }
        : node,
    )
    return { ...base, nodes }
  })

  const view = computed<NotationViewState | null>(() => {
    if (document.value === null) return null
    return document.value.views[notation.value]
  })

  /** Chen 有效位置（GRAPH-DRAG-EDGE-01 / P-D2）：committed chen 坐标 + 拖动预览 */
  const chenEffectivePositions = computed<Record<string, { x: number; y: number }>>(() => {
    const base = document.value?.views.chen.positions ?? {}
    const preview = dragPreview.value
    if (preview === null) return base
    const from = base[preview.elementId]
    if (from === undefined) return base
    return {
      ...base,
      [preview.elementId]: { x: from.x + preview.dx, y: from.y + preview.dy },
    }
  })

  const selectedEntity = computed(
    () =>
      document.value?.semantic.entities.find((entity) => entity.id === selectedNodeId.value) ??
      null,
  )

  const entityCount = computed(() => document.value?.semantic.entities.length ?? 0)
  const relationCount = computed(() => document.value?.semantic.relations.length ?? 0)
  const hasResult = computed(
    () => document.value !== null && document.value.semantic.entities.length > 0,
  )

  function syncStackFlags(): void {
    canUndo.value = commandStack.canUndo()
    canRedo.value = commandStack.canRedo()
  }

  function applyCommand(command: DiagramCommand): void {
    const current = document.value
    if (current === null) return
    const next = commandStack.execute(command, current)
    // 本 store 只执行 ER 命令；守卫兜底防止异常文档进入状态
    if (!isErDocument(next)) return
    document.value = next
    syncStackFlags()
  }

  function undo(): void {
    const current = document.value
    if (current === null) return
    const next = commandStack.undo(current)
    if (!isErDocument(next)) return
    document.value = next
    // 先写回文档，再按新文档校正选中态（撤销后实体可能已不存在）
    if (selectedNodeId.value !== null && selectedEntity.value === null) selectedNodeId.value = null
    syncStackFlags()
  }

  function redo(): void {
    const current = document.value
    if (current === null) return
    const next = commandStack.redo(current)
    if (!isErDocument(next)) return
    document.value = next
    if (selectedNodeId.value !== null && selectedEntity.value === null) selectedNodeId.value = null
    syncStackFlags()
  }

  /* ---------------- 生成 ---------------- */

  /** 生成代次：后到的自动布局不得作用于已被替换/切换记法的文档 */
  let generateSeq = 0

  function generateFromSql(source: string): void {
    generating.value = true
    const seq = ++generateSeq
    try {
      const result = parseSqlToErModel(source)
      parseIssues.value = result.parseIssues
      modelIssues.value = result.issues

      if (result.model.entities.length > 0) {
        document.value = erModelToDocument(result.model, { name: guessDocumentName(source) })
        selectedNodeId.value = null
        commandStack.clear()
        syncStackFlags()
        // ER-LAYOUT-AUTO：生成即按 FK 拓扑自动分层（旧网格按语句序堆叠，
        // 多表时连线交叉凌乱）。失败静默回退网格并告警，不阻断生成。
        if (result.model.entities.length > 1) {
          void autoLayoutAfterGenerate(seq)
        } else {
          fitRequested.value += 1
        }
      } else {
        document.value = null
        commandStack.clear()
        syncStackFlags()
      }
    } finally {
      generating.value = false
    }
  }

  /** 生成后自动布局：relational 走 ELK 分层，chen 走专用布局；均含取景。
   *  布局落定前若发生再次生成或记法切换（seq/notation 变化）则放弃应用，
   *  避免异步布局命令污染后续操作后的撤销栈。 */
  async function autoLayoutAfterGenerate(seq: number): Promise<void> {
    const notationAtStart = notation.value
    try {
      if (notationAtStart === 'chen') {
        await applyChenLayout()
      } else {
        await applyAutoLayout('TB')
      }
    } catch (error) {
      console.warn('[editor] 自动布局失败，保留网格初始位置', error)
      if (seq === generateSeq) fitRequested.value += 1
      return
    }
    if (seq !== generateSeq || notation.value !== notationAtStart) {
      // 布局完成但世界已变：撤销刚推入的布局命令，恢复干净状态
      undo()
    }
  }

  function selectNode(nodeId: string | null): void {
    selectedNodeId.value = nodeId
  }

  /* ---------------- 视图（按 notation 分离） ---------------- */

  function setViewportFor(key: NotationId, viewport: NotationViewState['viewport']): void {
    if (document.value === null) return
    document.value = {
      ...document.value,
      views: {
        ...document.value.views,
        [key]: { ...document.value.views[key], viewport },
      },
    }
  }

  function panBy(deltaX: number, deltaY: number): void {
    const current = view.value
    if (current === null) return
    setViewportFor(notation.value, {
      ...current.viewport,
      x: current.viewport.x + deltaX,
      y: current.viewport.y + deltaY,
    })
  }

  function zoomAt(screenX: number, screenY: number, factor: number): void {
    const current = view.value
    if (current === null) return
    const nextZoom = Math.min(2.5, Math.max(0.15, current.viewport.zoom * factor))
    if (nextZoom === current.viewport.zoom) return
    const worldX = (screenX - current.viewport.x) / current.viewport.zoom
    const worldY = (screenY - current.viewport.y) / current.viewport.zoom
    setViewportFor(notation.value, {
      zoom: nextZoom,
      x: screenX - worldX * nextZoom,
      y: screenY - worldY * nextZoom,
    })
  }

  function fitView(): void {
    const current = document.value
    if (current === null) return
    const { width, height } = canvasSize.value
    if (width <= 0 || height <= 0) return

    // T08/D09：按 notation 分派取景——Chen 用完整场景 bounds（含关系/属性），
    // relational 沿用实体投影测量
    let minX: number
    let minY: number
    let maxX: number
    let maxY: number
    if (notation.value === 'chen') {
      const graph = projectChen(current)
      const box = chenBounds(graph, current.views.chen.positions)
      minX = box.minX
      minY = box.minY
      maxX = box.minX + box.width
      maxY = box.minY + box.height
    } else {
      const projection = relationalProjection.value
      if (projection === null || projection.nodes.length === 0) return
      minX = Number.POSITIVE_INFINITY
      minY = Number.POSITIVE_INFINITY
      maxX = Number.NEGATIVE_INFINITY
      maxY = Number.NEGATIVE_INFINITY
      for (const node of projection.nodes) {
        const metrics = measureEntityNode(node)
        const position = positionOf(current, node.id)
        minX = Math.min(minX, position.x)
        minY = Math.min(minY, position.y)
        maxX = Math.max(maxX, position.x + metrics.width)
        maxY = Math.max(maxY, position.y + metrics.height)
      }
    }

    const padding = 60
    const zoom = Math.min(
      1.2,
      Math.max(
        0.15,
        Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / (maxY - minY)),
      ),
    )
    setViewportFor(notation.value, {
      zoom,
      x: width / 2 - ((minX + maxX) / 2) * zoom,
      y: height / 2 - ((minY + maxY) / 2) * zoom,
    })
  }

  function resetView(): void {
    setViewportFor(notation.value, { x: 80, y: 60, zoom: 1 })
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

  /**
   * 切换表示法：语义不变，坐标/视口按 notation 各自保留。
   * 首次切到 Chen 且无任何坐标时自动执行陈氏布局——否则全部形状堆在
   * 原点，用户观感即「切换失败」（人工复看确认的真实缺陷）。
   * 视口适配规则：仅当目标 notation 的视口仍为初始默认（从未取景、用户未调整）
   * 时请求重适配；用户已调整过的视口一律保留，不粗暴重置。
   */
  function setNotation(next: NotationId): void {
    const current = document.value
    if (current === null || next === notation.value) return
    applyCommand(setNotationCommand(notation.value, next))
    const chenFirstLayout =
      next === 'chen' && Object.keys(current.views.chen.positions).length === 0
    if (chenFirstLayout) {
      void applyChenLayout()
      return
    }
    const targetViewport = current.views[next].viewport
    const pristineViewport =
      targetViewport.x === 0 && targetViewport.y === 0 && targetViewport.zoom === 1
    if (pristineViewport) fitRequested.value += 1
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

    // GRAPH-DRAG-EDGE-01：from 必须取活动表示法的坐标——positionOf() 固定读
    // relational 视图，chen 拖动提交曾因此把形状瞬移到 relational 坐标系。
    const from = current.views[notation.value].positions[preview.elementId] ?? { x: 0, y: 0 }
    let toX = from.x + preview.dx
    let toY = from.y + preview.dy
    if (current.settings.snapToGrid === true) {
      toX = Math.round(toX / GRID_SIZE) * GRID_SIZE
      toY = Math.round(toY / GRID_SIZE) * GRID_SIZE
    }

    applyCommand(
      moveElementCommand(notation.value, {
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

  async function applyAutoLayout(direction: LayoutDirection): Promise<void> {
    const current = document.value
    const projection = relationalProjection.value
    if (current === null || projection === null || projection.nodes.length === 0) return
    layoutRunning.value = true
    try {
      const { positions } = await computeLayout(projection, direction)
      if (positions.size === 0) return
      const moves = projection.nodes
        .map((node) => {
          const to = positions.get(node.id)
          return to === undefined
            ? null
            : {
                elementId: node.id,
                from: current.views[notation.value].positions[node.id],
                to,
              }
        })
        .filter(
          (
            move,
          ): move is {
            elementId: string
            from: { x: number; y: number } | undefined
            to: { x: number; y: number }
          } => move !== null,
        )
      if (moves.length === 0) return
      applyCommand(applyLayoutCommand(notation.value, moves))
      fitView()
    } finally {
      layoutRunning.value = false
    }
  }

  /* ---------------- Chen 自动布局 ---------------- */

  const chenLayoutRunning = ref(false)

  /** Chen 布局：图 → 位置写回 views.chen（命令可撤销）；ELK 失败时确定性回退 */
  async function applyChenLayout(): Promise<void> {
    const current = document.value
    if (current === null || current.semantic.entities.length === 0) return
    chenLayoutRunning.value = true
    try {
      let positions: Record<string, { x: number; y: number }>
      try {
        ;({ positions } = await computeChenLayout(current))
      } catch (error) {
        // ELK 懒加载/布局失败不得静默：确定性本地回退保证可用，并记录非阻塞提示
        console.warn('[chen] ELK layout failed, using deterministic fallback', error)
        positions = computeChenFallbackLayout(current).positions
        modelIssues.value = [
          ...modelIssues.value,
          '重新排版引擎暂不可用，已使用简化排版；可点「重新排版」重试或手动拖拽调整。',
        ]
      }
      const moves = Object.entries(positions).map(([elementId, to]) => ({
        elementId,
        from: current.views.chen.positions[elementId],
        to,
      }))
      if (moves.length > 0) {
        applyCommand(applyLayoutCommand('chen', moves))
      }
      // 无论是否产生位移都完成取景（首次切换契约：布局后必 fit）
      fitView()
    } finally {
      chenLayoutRunning.value = false
    }
  }

  /* ---------------- 草稿 ---------------- */

  async function initFromDraft(): Promise<void> {
    suppressAutosave = true
    try {
      const draft = await loadDraft(WORKBENCH_DRAFT_KEY)
      if (draft !== null && 'sql' in draft) {
        sql.value = draft.sql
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
    const restored = deserializeDocument(draft.documentJson)
    if (!isErDocument(restored)) return
    document.value = restored
    commandStack.clear()
    syncStackFlags()
    fitRequested.value += 1
  }

  /** 忽略草稿：真正清除 IndexedDB（修复：此前仅清内存，刷新后横幅回归） */
  async function discardDraft(): Promise<void> {
    pendingDraft.value = null
    suppressAutosave = true
    try {
      await clearDraft(WORKBENCH_DRAFT_KEY)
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
      // 保存失败静默
    }
  }

  watch([document, sql], () => {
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
      if (!isErDocument(loaded)) {
        cloudError.value = currentDictionary().errors.notErDiagram
        return false
      }
      document.value = loaded
      commandStack.clear()
      syncStackFlags()
      selectedNodeId.value = null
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

  /* ---------------- 导入 ---------------- */

  function importDocument(text: string): string | null {
    try {
      const imported = deserializeDocument(text)
      if (!isErDocument(imported)) return currentDictionary().errors.importErOnly
      document.value = imported
      commandStack.clear()
      syncStackFlags()
      selectedNodeId.value = null
      fitRequested.value += 1
      return null
    } catch (error) {
      return error instanceof Error ? error.message : currentDictionary().errors.importInvalid
    }
  }

  return {
    document,
    sql,
    parseIssues,
    modelIssues,
    generating,
    selectedNodeId,
    selectedEntity,
    notation,
    relationalProjection,
    chenEffectivePositions,
    view,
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
    applyCommand,
    undo,
    redo,
    generateFromSql,
    selectNode,
    setNotation,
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
    layoutRunning,
    chenLayoutRunning,
    applyChenLayout,
    applyAutoLayout,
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

function guessDocumentName(source: string): string {
  const dictionary = currentDictionary()
  const match = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?([\w$]+)/i.exec(source)
  if (match?.[1] !== undefined) {
    return dictionary.graphType['er.defaultName'].replace('{name}', match[1])
  }
  return dictionary.dialog.saveCloud.untitled
}
