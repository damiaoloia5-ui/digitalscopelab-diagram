import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

import {
  addSequenceActivationCommand,
  addSequenceFragmentCommand,
  addSequenceMessageCommand,
  addSequenceParticipantCommand,
  createCommandStack,
  createGraphDocument,
  deserializeDocument,
  isSequenceDocument,
  moveSequenceParticipantCommand,
  removeSequenceActivationCommand,
  removeSequenceFragmentCommand,
  removeSequenceMessageCommand,
  removeSequenceParticipantCommand,
  reorderSequenceMessageCommand,
  sampleSequenceDocument,
  serializeDocument,
  setViewportCommand,
  updateSequenceActivationCommand,
  updateSequenceFragmentCommand,
  updateSequenceMessageCommand,
  updateSequenceParticipantCommand,
  validateSequenceSemantic,
  type DiagramCommand,
  type SequenceActivation,
  type SequenceDocumentV2,
  type SequenceFragment,
  type SequenceIssue,
  type SequenceMessage,
  type SequenceParticipant,
} from '@digitalscopelab/diagram-core'

import type { DiagramDetail } from '@digitalscopelab/types'

import { api } from '@/api'
import { currentDictionary } from '@/locales'
import { computeGraphLayout } from '@/services/graph-layout'
import {
  clearDraft,
  graphDraftKey,
  loadDraft,
  saveDraft,
  type GraphWorkbenchDraft,
} from '@/services/draft'
import { parseSequenceScript } from '@digitalscopelab/diagram-core'

/**
 * 时序图专用编辑器 store（C3 / ADR-016）：
 * 专用语义（参与者/消息/激活/片段）+ 专用命令；复用命令栈/草稿/云端/视口模式。
 * 草稿沿用 workbench-graph-UML_SEQUENCE 键——v0.11 graph 语义草稿经 deserialize
 * 自动升级为 sequence 语义。
 */

const GRID_SIZE = 8
const AUTOSAVE_DELAY_MS = 1500
const PARTICIPANT_Y = 40

export const useSequenceEditorStore = defineStore('sequence-editor', () => {
  const document = ref<SequenceDocumentV2 | null>(null)
  const source = ref('')
  const parseWarnings = ref<string[]>([])
  const parseError = ref<string | null>(null)
  const generating = ref(false)
  const selectedParticipantId = ref<string | null>(null)
  const selectedMessageId = ref<string | null>(null)
  const selectedActivationId = ref<string | null>(null)
  const selectedFragmentId = ref<string | null>(null)
  const canvasSize = ref({ width: 0, height: 0 })
  const fitRequested = ref(0)
  const dragPreview = ref<{ participantId: string; dx: number } | null>(null)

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

  const semantic = computed(() => document.value?.semantic ?? null)
  const participants = computed(() => semantic.value?.participants ?? [])
  const messages = computed(() =>
    [...(semantic.value?.messages ?? [])].sort((a, b) => a.order - b.order),
  )
  const activations = computed(() => semantic.value?.activations ?? [])
  const fragments = computed(() => semantic.value?.fragments ?? [])
  const positions = computed(() => document.value?.views.relational.positions ?? {})
  const viewport = computed(
    () => document.value?.views.relational.viewport ?? { x: 0, y: 0, zoom: 1 },
  )
  const hasResult = computed(() => document.value !== null && participants.value.length > 0)
  const maxOrder = computed(() =>
    (semantic.value?.messages ?? []).reduce((max, message) => Math.max(max, message.order), -1),
  )

  const validationIssues = computed<SequenceIssue[]>(() => {
    if (semantic.value === null) return []
    return validateSequenceSemantic(semantic.value)
  })
  const errorIssues = computed(() =>
    validationIssues.value.filter((issue) => issue.severity === 'error'),
  )

  const selectedParticipant = computed(
    () =>
      participants.value.find((participant) => participant.id === selectedParticipantId.value) ??
      null,
  )
  const selectedMessage = computed(
    () => messages.value.find((message) => message.id === selectedMessageId.value) ?? null,
  )
  const selectedActivation = computed(
    () =>
      activations.value.find((activation) => activation.id === selectedActivationId.value) ?? null,
  )
  const selectedFragment = computed(
    () => fragments.value.find((fragment) => fragment.id === selectedFragmentId.value) ?? null,
  )

  function select(object: {
    participantId?: string | null
    messageId?: string | null
    activationId?: string | null
    fragmentId?: string | null
  }): void {
    if (object.participantId !== undefined) selectedParticipantId.value = object.participantId
    if (object.messageId !== undefined) selectedMessageId.value = object.messageId
    if (object.activationId !== undefined) selectedActivationId.value = object.activationId
    if (object.fragmentId !== undefined) selectedFragmentId.value = object.fragmentId
    // 单选语义：任一非空则清其它
    if (object.participantId ?? object.messageId ?? object.activationId ?? object.fragmentId) {
      if (object.participantId === undefined) selectedParticipantId.value = null
      if (object.messageId === undefined) selectedMessageId.value = null
      if (object.activationId === undefined) selectedActivationId.value = null
      if (object.fragmentId === undefined) selectedFragmentId.value = null
    }
  }

  function syncStackFlags(): void {
    canUndo.value = commandStack.canUndo()
    canRedo.value = commandStack.canRedo()
  }

  function applyCommand(command: DiagramCommand): void {
    const current = document.value
    if (current === null) return
    const next = commandStack.execute(command, current)
    if (!isSequenceDocument(next)) return
    document.value = next
    syncStackFlags()
  }

  function undo(): void {
    const current = document.value
    if (current === null) return
    const next = commandStack.undo(current)
    if (!isSequenceDocument(next)) return
    document.value = next
    syncStackFlags()
  }

  function redo(): void {
    const current = document.value
    if (current === null) return
    const next = commandStack.redo(current)
    if (!isSequenceDocument(next)) return
    document.value = next
    syncStackFlags()
  }

  /* ---------------- 生命周期 ---------------- */

  function blank(): SequenceDocumentV2 {
    const base = createGraphDocument('FLOWCHART')
    return {
      ...base,
      type: 'UML_SEQUENCE' as const,
      semantic: {
        kind: 'sequence',
        participants: [],
        messages: [],
        activations: [],
        fragments: [],
      },
    }
  }

  function startBlank(): void {
    document.value = blank()
    commandStack.clear()
    syncStackFlags()
    fitRequested.value += 1
  }

  function loadSample(): void {
    document.value = sampleSequenceDocument()
    void applyAutoLayout()
    commandStack.clear()
    syncStackFlags()
    fitRequested.value += 1
  }

  function generateFromSource(text: string): boolean {
    generating.value = true
    try {
      const result = parseSequenceScript(text)
      if (result.semantic.participants.length === 0) {
        parseError.value = currentDictionary().errors.noParticipantsParsed
        parseWarnings.value = result.warnings
        return false
      }
      parseError.value = null
      parseWarnings.value = result.warnings
      const base = blank()
      document.value = {
        ...base,
        metadata: {
          ...base.metadata,
          name: currentDictionary().graphType['sequence.defaultName'],
          source: 'import',
        },
        semantic: result.semantic,
      }
      commandStack.clear()
      syncStackFlags()
      void applyAutoLayout()
      return true
    } finally {
      generating.value = false
    }
  }

  function renameDocument(name: string): void {
    const current = document.value
    if (current === null || name === current.metadata.name) return
    applyCommand({
      label: '重命名',
      apply: (doc) => ({ ...doc, metadata: { ...doc.metadata, name } }),
      revert: (doc) => ({ ...doc, metadata: { ...doc.metadata, name: current.metadata.name } }),
    })
  }

  /* ---------------- 操作 ---------------- */

  function nextId(prefix: string, used: Iterable<string>): string {
    const taken = new Set(used)
    let index = 1
    while (taken.has(`${prefix}-${index}`)) index += 1
    return `${prefix}-${index}`
  }

  function addParticipant(kind: 'actor' | 'participant'): void {
    const current = document.value
    if (current === null) return
    const id = nextId(
      'seq-participant',
      current.semantic.participants.map((p) => p.id),
    )
    const order = current.semantic.participants.length
    applyCommand(
      addSequenceParticipantCommand(
        { id, kind, name: kind === 'actor' ? '角色' : '参与者' },
        { x: 40 + order * 190, y: PARTICIPANT_Y },
      ),
    )
    select({ participantId: id })
  }

  function removeSelected(): void {
    if (selectedParticipantId.value !== null) {
      applyCommand(removeSequenceParticipantCommand(selectedParticipantId.value))
      select({ participantId: null })
      return
    }
    if (selectedMessageId.value !== null) {
      applyCommand(removeSequenceMessageCommand(selectedMessageId.value))
      select({ messageId: null })
      return
    }
    if (selectedActivationId.value !== null) {
      applyCommand(removeSequenceActivationCommand(selectedActivationId.value))
      select({ activationId: null })
      return
    }
    if (selectedFragmentId.value !== null) {
      applyCommand(removeSequenceFragmentCommand(selectedFragmentId.value))
      select({ fragmentId: null })
    }
  }

  function updateParticipant(
    id: string,
    patch: Partial<Pick<SequenceParticipant, 'name' | 'kind' | 'stereotype'>>,
  ): void {
    applyCommand(updateSequenceParticipantCommand(id, patch))
  }

  function addMessage(sourceId: string, targetId: string): void {
    const current = document.value
    if (current === null) return
    const id = nextId(
      'msg',
      current.semantic.messages.map((m) => m.id),
    )
    applyCommand(
      addSequenceMessageCommand({
        id,
        kind: sourceId === targetId ? 'self-message' : 'message',
        sourceParticipantId: sourceId,
        targetParticipantId: targetId,
        label: '消息',
        order: Math.max(
          0,
          (current.semantic.messages ?? []).reduce((max, m) => Math.max(max, m.order), -1) + 1,
        ),
      }),
    )
    select({ messageId: id })
  }

  function updateMessage(
    id: string,
    patch: Partial<
      Pick<SequenceMessage, 'label' | 'kind' | 'sourceParticipantId' | 'targetParticipantId'>
    >,
  ): void {
    applyCommand(updateSequenceMessageCommand(id, patch))
  }

  function moveMessage(id: string, delta: -1 | 1): void {
    const current = document.value
    if (current === null) return
    const message = current.semantic.messages.find((item) => item.id === id)
    if (message === undefined) return
    applyCommand(
      reorderSequenceMessageCommand(id, message.order, Math.max(0, message.order + delta)),
    )
  }

  function addActivation(participantId: string): void {
    const current = document.value
    if (current === null) return
    const id = nextId(
      'act',
      current.semantic.activations.map((a) => a.id),
    )
    const lastOrder = Math.max(
      0,
      (current.semantic.messages ?? []).reduce((max, m) => Math.max(max, m.order), 0),
    )
    applyCommand(
      addSequenceActivationCommand({ id, participantId, fromOrder: 0, toOrder: lastOrder }),
    )
    select({ activationId: id })
  }

  function updateActivation(
    id: string,
    patch: Partial<Pick<SequenceActivation, 'participantId' | 'fromOrder' | 'toOrder'>>,
  ): void {
    applyCommand(updateSequenceActivationCommand(id, patch))
  }

  function addFragment(type: SequenceFragment['type']): void {
    const current = document.value
    if (current === null) return
    const id = nextId(
      'frag',
      current.semantic.fragments.map((f) => f.id),
    )
    const lastOrder = Math.max(
      0,
      (current.semantic.messages ?? []).reduce((max, m) => Math.max(max, m.order), 0),
    )
    applyCommand(
      addSequenceFragmentCommand({
        id,
        type,
        condition: '',
        fromOrder: 0,
        toOrder: lastOrder,
        participantIds: [],
      }),
    )
    select({ fragmentId: id })
  }

  function updateFragment(
    id: string,
    patch: Partial<
      Pick<SequenceFragment, 'type' | 'condition' | 'fromOrder' | 'toOrder' | 'participantIds'>
    >,
  ): void {
    applyCommand(updateSequenceFragmentCommand(id, patch))
  }

  /* ---------------- 视口 ---------------- */

  function setViewport(next: { x: number; y: number; zoom: number }): void {
    const current = document.value
    if (current === null) return
    applyCommand(setViewportCommand('relational', current.views.relational.viewport, next))
  }

  function panBy(deltaX: number, deltaY: number): void {
    const current = document.value
    if (current === null) return
    const vp = current.views.relational.viewport
    setViewport({ ...vp, x: vp.x + deltaX, y: vp.y + deltaY })
  }

  function zoomAt(screenX: number, screenY: number, factor: number): void {
    const current = document.value
    if (current === null) return
    const vp = current.views.relational.viewport
    const nextZoom = Math.min(2.5, Math.max(0.15, vp.zoom * factor))
    if (nextZoom === vp.zoom) return
    const worldX = (screenX - vp.x) / vp.zoom
    const worldY = (screenY - vp.y) / vp.zoom
    setViewport({ zoom: nextZoom, x: screenX - worldX * nextZoom, y: screenY - worldY * nextZoom })
  }

  function fitView(): void {
    const current = document.value
    if (current === null || current.semantic.participants.length === 0) return
    const { width, height } = canvasSize.value
    if (width <= 0 || height <= 0) return
    const xs = current.semantic.participants.map(
      (participant) => current.views.relational.positions[participant.id]?.x ?? 0,
    )
    const minX = Math.min(...xs, 0)
    const maxX = Math.max(...xs.map((x) => x + 160), 800)
    const maxY = 150 + (maxOrder.value + 1) * 64 + 80
    const padding = 60
    const zoom = Math.min(
      1.2,
      Math.max(
        0.15,
        Math.min((width - padding * 2) / (maxX - minX), (height - padding * 2) / maxY),
      ),
    )
    setViewport({
      zoom,
      x: width / 2 - ((minX + maxX) / 2) * zoom,
      y: height / 2 - (maxY / 2) * zoom,
    })
  }

  function resetView(): void {
    setViewport({ x: 60, y: 40, zoom: 1 })
  }

  function registerCanvasSize(width: number, height: number): void {
    canvasSize.value = { width, height }
  }

  function clear(): void {
    document.value = null
    parseError.value = null
    parseWarnings.value = []
    select({ participantId: null, messageId: null, activationId: null, fragmentId: null })
    commandStack.clear()
    syncStackFlags()
  }

  /* ---------------- 拖拽（参与者水平） ---------------- */

  function beginDrag(participantId: string): void {
    dragPreview.value = { participantId, dx: 0 }
  }

  function updateDrag(dx: number): void {
    if (dragPreview.value === null) return
    dragPreview.value.dx = dx
  }

  function commitDrag(): void {
    const preview = dragPreview.value
    dragPreview.value = null
    const current = document.value
    if (preview === null || current === null) return
    if (Math.abs(preview.dx) < 1) return
    const from = current.views.relational.positions[preview.participantId] ?? {
      x: 0,
      y: PARTICIPANT_Y,
    }
    let toX = from.x + preview.dx
    toX = Math.round(toX / GRID_SIZE) * GRID_SIZE
    applyCommand(
      moveSequenceParticipantCommand(preview.participantId, from, { x: toX, y: PARTICIPANT_Y }),
    )
  }

  function cancelDrag(): void {
    dragPreview.value = null
  }

  /* ---------------- 自动布局 ---------------- */

  const layoutRunning = ref(false)

  async function applyAutoLayout(): Promise<void> {
    const current = document.value
    if (current === null || current.semantic.participants.length === 0) return
    layoutRunning.value = true
    try {
      const { positions: next } = await computeGraphLayout(current)
      const moves = Object.entries(next).map(([participantId, to]) => ({
        elementId: participantId,
        from: current.views.relational.positions[participantId] ?? { x: 0, y: PARTICIPANT_Y },
        to,
      }))
      if (moves.length === 0) return
      const byId = new Map(moves.map((move) => [move.elementId, move]))
      applyCommand({
        label: '自动布局',
        apply: (doc) => ({
          ...doc,
          views: {
            ...doc.views,
            relational: {
              ...doc.views.relational,
              positions: Object.fromEntries(
                Object.entries(doc.views.relational.positions).map(([id, position]) => [
                  id,
                  byId.get(id) ? { ...position, x: byId.get(id)!.to.x } : position,
                ]),
              ),
            },
          },
          metadata: { ...doc.metadata, updatedAt: new Date().toISOString() },
        }),
        revert: (doc) => ({
          ...doc,
          views: {
            ...doc.views,
            relational: {
              ...doc.views.relational,
              positions: Object.fromEntries(
                Object.entries(doc.views.relational.positions).map(([id, position]) => [
                  id,
                  byId.get(id) ? { ...position, x: byId.get(id)!.from.x } : position,
                ]),
              ),
            },
          },
        }),
      })
      fitView()
    } finally {
      layoutRunning.value = false
    }
  }

  /* ---------------- 草稿（沿用 sequence 键，v0.11 草稿自动升级） ---------------- */

  async function initFromDraft(): Promise<void> {
    suppressAutosave = true
    try {
      const draft = await loadDraft(graphDraftKey('UML_SEQUENCE'))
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
      if (!isSequenceDocument(restored)) return
      document.value = restored
      commandStack.clear()
      syncStackFlags()
      fitRequested.value += 1
    } catch {
      // 草稿损坏：忽略
    }
  }

  async function discardDraft(): Promise<void> {
    pendingDraft.value = null
    suppressAutosave = true
    try {
      await clearDraft(graphDraftKey('UML_SEQUENCE'))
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
      await saveDraft(graphDraftKey('UML_SEQUENCE'), draft)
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
      if (!isSequenceDocument(loaded)) {
        cloudError.value = currentDictionary().errors.notSequenceDiagram
        return false
      }
      document.value = loaded
      commandStack.clear()
      syncStackFlags()
      select({ participantId: null, messageId: null, activationId: null, fragmentId: null })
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
      if (!isSequenceDocument(imported)) {
        return currentDictionary().errors.importSequenceOnly
      }
      document.value = imported
      commandStack.clear()
      syncStackFlags()
      select({ participantId: null, messageId: null, activationId: null, fragmentId: null })
      fitRequested.value += 1
      return null
    } catch (error) {
      return error instanceof Error ? error.message : currentDictionary().errors.importInvalid
    }
  }

  return {
    document,
    source,
    parseWarnings,
    parseError,
    generating,
    selectedParticipantId,
    selectedMessageId,
    selectedActivationId,
    selectedFragmentId,
    selectedParticipant,
    selectedMessage,
    selectedActivation,
    selectedFragment,
    canvasSize,
    fitRequested,
    dragPreview,
    semantic,
    participants,
    messages,
    activations,
    fragments,
    positions,
    viewport,
    hasResult,
    maxOrder,
    validationIssues,
    errorIssues,
    canUndo,
    canRedo,
    pendingDraft,
    draftSavedAt,
    initialized,
    layoutRunning,
    select,
    applyCommand,
    undo,
    redo,
    startBlank,
    loadSample,
    generateFromSource,
    renameDocument,
    addParticipant,
    removeSelected,
    updateParticipant,
    addMessage,
    updateMessage,
    moveMessage,
    addActivation,
    updateActivation,
    addFragment,
    updateFragment,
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
