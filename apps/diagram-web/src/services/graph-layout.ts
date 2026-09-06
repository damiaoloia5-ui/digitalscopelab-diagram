import type {
  GraphDocumentV2,
  SequenceDocumentV2,
  SequenceParticipant,
} from '@digitalscopelab/diagram-core'
import { graphSemanticOf, isSequenceDocument } from '@digitalscopelab/diagram-core'

import { CONTAINER_KINDS, measureGraphElement } from './graph-measure'

/**
 * 统一图形布局接口（F2 / ADR-015）：
 * - 类图 / 流程图：ELK 分层（类图把 继承/实现 反向后分层，父类在上）；
 * - 时序图：专用算法（参与者按首次出现排列 X，消息按 order 排 Y）——不适用通用分层。
 * 返回元素位置（与 views.relational.positions 同构），供 applyLayoutCommand 写回。
 */

export interface GraphLayoutResult {
  positions: Record<string, { x: number; y: number }>
}

const NODE_SPACING = 60
const BETWEEN_LAYER_SPACING = 90
const EDGE_SPACING = 36
const PADDING = 40

export async function computeGraphLayout(
  document: GraphDocumentV2 | SequenceDocumentV2,
): Promise<GraphLayoutResult> {
  if (isSequenceDocument(document)) return layoutSequenceDocument(document)
  const semantic = graphSemanticOf(document)
  if (semantic.elements.length === 0) return { positions: {} }
  return layoutLayered(document)
}

async function layoutLayered(document: GraphDocumentV2): Promise<GraphLayoutResult> {
  const semantic = graphSemanticOf(document)
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK({
    defaultLayoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': document.settings.direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.spacing.nodeNode': String(NODE_SPACING),
      'elk.spacing.edgeEdge': `[${EDGE_SPACING}]`,
      'elk.spacing.edgeNode': `[${EDGE_SPACING}]`,
      'elk.layered.spacing.nodeNodeBetweenLayers': String(BETWEEN_LAYER_SPACING),
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    },
  })

  const graph = {
    id: 'root',
    layoutOptions: { 'elk.padding': `[${PADDING},${PADDING},${PADDING},${PADDING}]` },
    children: semantic.elements.map((element) => {
      const size = measureGraphElement(document.type, element)
      return { id: element.id, width: size.width, height: size.height }
    }),
    edges: semantic.connections.map((connection, index) => {
      const isHierarchy =
        document.type === 'UML_CLASS' &&
        (connection.kind === 'inheritance' || connection.kind === 'realization')
      // 层级边反向（父在上、子在下）；其余按语义方向
      return isHierarchy
        ? {
            id: connection.id || `edge-${index}`,
            sources: [connection.targetElementId],
            targets: [connection.sourceElementId],
          }
        : {
            id: connection.id || `edge-${index}`,
            sources: [connection.sourceElementId],
            targets: [connection.targetElementId],
          }
    }),
  }

  const result = await elk.layout(graph)
  const positions: Record<string, { x: number; y: number }> = {}
  for (const child of result.children ?? []) {
    if (child.x === undefined || child.y === undefined) continue
    positions[child.id] = { x: child.x, y: child.y }
  }

  // 容器包络：boundary=全部用例；lane=laneId 成员；group=groupId 成员
  applyContainerEnvelopes(document, semantic, positions)
  return { positions }
}

const CONTAINER_PADDING = 28
const CONTAINER_LABEL = 30

function applyContainerEnvelopes(
  document: GraphDocumentV2,
  semantic: ReturnType<typeof graphSemanticOf>,
  positions: Record<string, { x: number; y: number }>,
): void {
  const elementById = new Map(semantic.elements.map((element) => [element.id, element]))
  for (const container of semantic.elements) {
    if (!CONTAINER_KINDS.has(container.kind)) continue
    const memberIds = semantic.elements
      .filter((element) => {
        if (CONTAINER_KINDS.has(element.kind)) return false
        if (container.kind === 'system-boundary') return element.kind === 'use-case'
        if (container.kind === 'lane') return element.data.laneId === container.id
        if (container.kind === 'group') return element.data.groupId === container.id
        return false
      })
      .map((element) => element.id)

    if (memberIds.length === 0) {
      positions[container.id] = { x: PADDING, y: PADDING }
      continue
    }
    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const memberId of memberIds) {
      const member = elementById.get(memberId)
      const position = positions[memberId]
      if (member === undefined || position === undefined) continue
      const size = measureGraphElement(document.type, member)
      minX = Math.min(minX, position.x)
      minY = Math.min(minY, position.y)
      maxX = Math.max(maxX, position.x + size.width)
      maxY = Math.max(maxY, position.y + size.height)
    }
    if (!Number.isFinite(minX)) continue
    // 容器位置 = 成员包络左上角；宽高由渲染层按当前成员位置实时计算（拖拽时始终贴合）
    positions[container.id] = {
      x: minX - CONTAINER_PADDING,
      y: minY - CONTAINER_PADDING - CONTAINER_LABEL,
    }
  }
}

/* ---------------- 时序图专用布局 ---------------- */

const SEQUENCE_HEADER_HEIGHT = 110
const SEQUENCE_PARTICIPANT_GAP = 190
const MESSAGE_ROW_HEIGHT = 64
const MESSAGE_START_Y = SEQUENCE_HEADER_HEIGHT

export function sequenceMessageY(order: number): number {
  return MESSAGE_START_Y + order * MESSAGE_ROW_HEIGHT
}

/** 时序画布内容总高（fit/导出取景用） */
export function sequenceContentHeight(maxOrder: number): number {
  return sequenceMessageY(maxOrder) + MESSAGE_ROW_HEIGHT
}

export function sequenceParticipantSpacing(): number {
  return SEQUENCE_PARTICIPANT_GAP
}

export function sequenceHeaderHeight(): number {
  return SEQUENCE_HEADER_HEIGHT
}

/* ---------------- 时序图专用布局（C3：SequenceSemanticModel） ---------------- */

export function layoutSequenceDocument(document: SequenceDocumentV2): GraphLayoutResult {
  const positions: Record<string, { x: number; y: number }> = {}
  const order = sequenceParticipantOrder(document)
  order.forEach((participantId, index) => {
    const participant = document.semantic.participants.find((item) => item.id === participantId)
    if (participant === undefined) return
    const size = measureSequenceParticipantBox(participant)
    positions[participantId] = {
      x: PADDING + index * SEQUENCE_PARTICIPANT_GAP + (SEQUENCE_PARTICIPANT_GAP - size.width) / 2,
      y: PADDING,
    }
  })
  return { positions }
}

/** 参与者排布：消息早涉及者靠前，未涉及按声明顺序垫底 */
export function sequenceParticipantOrder(document: SequenceDocumentV2): string[] {
  const byFirstUse = new Map<string, number>()
  const messages = [...document.semantic.messages].sort((a, b) => a.order - b.order)
  messages.forEach((message, index) => {
    if (!byFirstUse.has(message.sourceParticipantId))
      byFirstUse.set(message.sourceParticipantId, index)
    if (!byFirstUse.has(message.targetParticipantId))
      byFirstUse.set(message.targetParticipantId, index)
  })
  const declarationIndex = new Map(
    document.semantic.participants.map((participant, index) => [participant.id, index]),
  )
  const scoreOf = (id: string): number =>
    byFirstUse.get(id) ?? 1_000_000 + (declarationIndex.get(id) ?? 0)
  return document.semantic.participants
    .map((participant) => participant.id)
    .sort((a, b) => scoreOf(a) - scoreOf(b))
}

/** 参与者头盒尺寸（时序专用语义） */
export function measureSequenceParticipantBox(participant: SequenceParticipant): {
  width: number
  height: number
} {
  const rows = [
    participant.stereotype ? `«${participant.stereotype}»` : '',
    participant.name,
  ].filter((row) => row.length > 0)
  let units = 0
  for (const row of rows) {
    for (const ch of row) units += /[一-鿿 -〿＀-￯]/.test(ch) ? 2 : 1
  }
  const width = Math.max(110, units * 7.6 + 32)
  return { width, height: participant.kind === 'actor' ? 64 : 52 }
}
