import type { GraphDocumentV2 } from '@digitalscopelab/diagram-core'
import { graphSemanticOf } from '@digitalscopelab/diagram-core'

import { measureGraphElement } from './graph-measure'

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

export async function computeGraphLayout(document: GraphDocumentV2): Promise<GraphLayoutResult> {
  const semantic = graphSemanticOf(document)
  if (semantic.elements.length === 0) return { positions: {} }
  if (document.type === 'UML_SEQUENCE') return layoutSequence(document)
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
  return { positions }
}

/* ---------------- 时序图专用布局 ---------------- */

const SEQUENCE_HEADER_HEIGHT = 110
const SEQUENCE_PARTICIPANT_GAP = 190
const MESSAGE_ROW_HEIGHT = 64
const MESSAGE_START_Y = SEQUENCE_HEADER_HEIGHT

export function sequenceParticipantOrder(document: GraphDocumentV2): string[] {
  const semantic = graphSemanticOf(document)
  const messages = [...semantic.connections].sort(
    (a, b) => connectionOrder(a.data) - connectionOrder(b.data),
  )
  // 排布目标：消息早涉及的参与者靠前，未出现在消息中的参与者按声明顺序垫底
  const byFirstUse = new Map<string, number>()
  messages.forEach((connection, index) => {
    if (!byFirstUse.has(connection.sourceElementId))
      byFirstUse.set(connection.sourceElementId, index)
    if (!byFirstUse.has(connection.targetElementId))
      byFirstUse.set(connection.targetElementId, index)
  })
  const declarationIndex = new Map(semantic.elements.map((element, index) => [element.id, index]))
  const scoreOf = (id: string): number =>
    byFirstUse.get(id) ?? 1_000_000 + (declarationIndex.get(id) ?? 0)
  return semantic.elements.map((element) => element.id).sort((a, b) => scoreOf(a) - scoreOf(b))
}

function connectionOrder(data: Record<string, unknown>): number {
  const order = data.order
  return typeof order === 'number' ? order : Number.MAX_SAFE_INTEGER
}

function layoutSequence(document: GraphDocumentV2): GraphLayoutResult {
  const semantic = graphSemanticOf(document)
  const positions: Record<string, { x: number; y: number }> = {}
  const order = sequenceParticipantOrder(document)

  // 参与者按列排布（X 在列内居中）；生命线长度由渲染层按消息 order 计算
  order.forEach((elementId, index) => {
    const element = semantic.elements.find((item) => item.id === elementId)
    if (element === undefined) return
    const size = measureGraphElement('UML_SEQUENCE', element)
    positions[elementId] = {
      x: PADDING + index * SEQUENCE_PARTICIPANT_GAP + (SEQUENCE_PARTICIPANT_GAP - size.width) / 2,
      y: PADDING,
    }
  })
  return { positions }
}

/** 消息 Y 坐标（渲染与导出共用） */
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
