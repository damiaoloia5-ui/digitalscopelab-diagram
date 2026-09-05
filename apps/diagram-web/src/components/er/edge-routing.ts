import type { DiagramDocument, ErRelationEdge } from '@digitalscopelab/diagram-core'

import { measureEntityNode } from './measure'

/**
 * ER 关系边正交路由（ADR-004：自研 SVG 渲染）。
 *
 * 策略：源（FK/多端）与目标（一端）分别从字段行中心出发，
 * 按两节点相对位置选择出发侧面（左/右），三段折线路由；
 * 相同节点对的多条边做纵向偏移避免重叠。
 */

export interface AnchorPoint {
  x: number
  y: number
  /** 折线离开锚点的方向：1 = 向右，-1 = 向左 */
  direction: 1 | -1
}

export interface EdgeRoute {
  path: string
  source: AnchorPoint
  target: AnchorPoint
}

const EDGE_STUB = 18
const EDGE_MIN_MID_GAP = 24

export function routeEdge(
  document: DiagramDocument,
  edge: ErRelationEdge,
  laneIndex = 0,
): EdgeRoute | null {
  const sourceNode = document.nodes.find((node) => node.id === edge.source.nodeId)
  const targetNode = document.nodes.find((node) => node.id === edge.target.nodeId)
  if (sourceNode === undefined || targetNode === undefined) return null

  const sourceMetrics = measureEntityNode(sourceNode)
  const targetMetrics = measureEntityNode(targetNode)

  const sourceFieldIndex = sourceNode.data.fields.findIndex(
    (field) => field.id === edge.source.fieldIds[0],
  )
  const targetFieldIndex = targetNode.data.fields.findIndex(
    (field) => field.id === edge.target.fieldIds[0],
  )
  if (sourceFieldIndex < 0 || targetFieldIndex < 0) return null

  const laneOffset = laneIndex * 10

  const sourceCenterY =
    sourceNode.position.y + sourceMetrics.fieldCenterY(sourceFieldIndex) + laneOffset
  const targetCenterY = targetNode.position.y + targetMetrics.fieldCenterY(targetFieldIndex)

  // 选择出发侧面：比较两节点水平中心
  const sourceCenterX = sourceNode.position.x + sourceMetrics.width / 2
  const targetCenterX = targetNode.position.x + targetMetrics.width / 2
  const sourceGoesRight = sourceCenterX <= targetCenterX

  const sourceX = sourceGoesRight
    ? sourceNode.position.x + sourceMetrics.width
    : sourceNode.position.x
  const targetX = sourceGoesRight
    ? targetNode.position.x
    : targetNode.position.x + targetMetrics.width

  const source: AnchorPoint = { x: sourceX, y: sourceCenterY, direction: sourceGoesRight ? 1 : -1 }
  const target: AnchorPoint = { x: targetX, y: targetCenterY, direction: sourceGoesRight ? -1 : 1 }

  const x1 = source.x + source.direction * EDGE_STUB
  const x2 = target.x + target.direction * EDGE_STUB

  // 同侧或近垂直：直接二段；否则三段（H-V-H）
  let path: string
  if (Math.abs(source.x - target.x) < 1 && source.direction === target.direction) {
    // 完全重合（自引用）：绕出环形
    const loop = 70 + laneIndex * 14
    const dir = source.direction
    path = [
      `M ${source.x} ${source.y}`,
      `H ${source.x + dir * loop}`,
      `V ${target.y}`,
      `H ${target.x}`,
    ].join(' ')
  } else {
    const midX =
      Math.abs(x1 - x2) >= EDGE_MIN_MID_GAP
        ? (x1 + x2) / 2
        : x1 + (source.direction * EDGE_MIN_MID_GAP) / 2
    path = [
      `M ${source.x} ${source.y}`,
      `L ${midX} ${source.y}`,
      `L ${midX} ${target.y}`,
      `L ${target.x} ${target.y}`,
    ].join(' ')
  }

  return { path, source, target }
}

/** 鸦脚标记（“多”端）：指向锚点方向的三叉 */
export function crowFootPath(anchor: AnchorPoint, size = 13): string {
  const tipX = anchor.x
  const tipY = anchor.y
  const backX = anchor.x - anchor.direction * size
  return [
    `M ${tipX} ${tipY}`,
    `L ${backX} ${tipY - size * 0.55}`,
    `M ${tipX} ${tipY}`,
    `L ${backX} ${tipY}`,
    `M ${tipX} ${tipY}`,
    `L ${backX} ${tipY + size * 0.55}`,
  ].join(' ')
}

/** “一”端单刻线：垂直于连线方向 */
export function oneTickPath(anchor: AnchorPoint, size = 9): string {
  const x = anchor.x - anchor.direction * 4
  return `M ${x} ${anchor.y - size} L ${x} ${anchor.y + size}`
}

export function groupEdgesByPair(document: DiagramDocument): Map<string, ErRelationEdge[]> {
  const groups = new Map<string, ErRelationEdge[]>()
  for (const edge of document.edges) {
    const key = [edge.source.nodeId, edge.target.nodeId].sort().join('::')
    const list = groups.get(key)
    if (list === undefined) groups.set(key, [edge])
    else list.push(edge)
  }
  return groups
}
