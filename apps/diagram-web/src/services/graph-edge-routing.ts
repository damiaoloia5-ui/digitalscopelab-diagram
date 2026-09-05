import type { GraphConnection, GraphDiagramType, GraphElement } from '@digitalscopelab/diagram-core'

import { measureGraphElement } from './graph-measure'

/**
 * 图形图种连线几何（F2 / ADR-013）：
 * 类图/流程图使用 H-V 正交路由（与 ER 一致的阅读习惯），
 * 时序图连线由专用渲染（水平箭头）处理，不经本模块。
 *
 * 端点样式按 UML 规范：
 * - 继承：实线 + 空心三角；实现：虚线 + 空心三角；
 * - 聚合：空心菱形；组合：实心菱形（端点在“整体”一侧，即 source）；
 * - 依赖：虚线 + 开放箭头；定向关联：实线 + 开放箭头；关联：实线。
 */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface EdgeGeometry {
  /** 折线点列（含起终点） */
  points: Array<{ x: number; y: number }>
  /** source 端标记 */
  sourceMarker: 'none' | 'diamond' | 'filled-diamond'
  /** target 端标记 */
  targetMarker: 'none' | 'triangle' | 'arrow' | 'filled-triangle'
  dashed: boolean
}

export function elementRect(
  type: GraphDiagramType,
  element: GraphElement,
  position: { x: number; y: number },
): Rect {
  const size = measureGraphElement(type, element)
  return { x: position.x, y: position.y, width: size.width, height: size.height }
}

export function routeGraphEdge(
  type: GraphDiagramType,
  elements: Map<string, GraphElement>,
  positions: Record<string, { x: number; y: number }>,
  connection: GraphConnection,
): EdgeGeometry | null {
  const source = elements.get(connection.sourceElementId)
  const target = elements.get(connection.targetElementId)
  if (source === undefined || target === undefined) return null
  const sourcePosition = positions[connection.sourceElementId]
  const targetPosition = positions[connection.targetElementId]
  if (sourcePosition === undefined || targetPosition === undefined) return null

  const sourceRect = elementRect(type, source, sourcePosition)
  const targetRect = elementRect(type, target, targetPosition)

  const kind = connection.kind
  const style: Pick<EdgeGeometry, 'sourceMarker' | 'targetMarker' | 'dashed'> =
    type === 'UML_CLASS'
      ? classEdgeStyle(kind)
      : { sourceMarker: 'none', targetMarker: 'arrow', dashed: false }

  const selfLoop = connection.sourceElementId === connection.targetElementId
  if (selfLoop) {
    return { ...style, points: selfLoopPoints(sourceRect) }
  }

  return { ...style, points: orthogonalPoints(sourceRect, targetRect) }
}

function classEdgeStyle(
  kind: string,
): Pick<EdgeGeometry, 'sourceMarker' | 'targetMarker' | 'dashed'> {
  switch (kind) {
    case 'inheritance':
      return { sourceMarker: 'none', targetMarker: 'triangle', dashed: false }
    case 'realization':
      return { sourceMarker: 'none', targetMarker: 'triangle', dashed: true }
    case 'aggregation':
      return { sourceMarker: 'diamond', targetMarker: 'none', dashed: false }
    case 'composition':
      return { sourceMarker: 'filled-diamond', targetMarker: 'none', dashed: false }
    case 'dependency':
      return { sourceMarker: 'none', targetMarker: 'arrow', dashed: true }
    case 'directed-association':
      return { sourceMarker: 'none', targetMarker: 'arrow', dashed: false }
    default:
      return { sourceMarker: 'none', targetMarker: 'none', dashed: false }
  }
}

/** H-V 正交：从 source 底边中点 → 水平差 → 垂直 → 水平进入 target 顶边中点 */
function orthogonalPoints(source: Rect, target: Rect): Array<{ x: number; y: number }> {
  const sourceBelow = source.y > target.y + target.height
  const targetBelow = target.y > source.y + source.height
  const verticallySeparated = sourceBelow || targetBelow

  if (verticallySeparated) {
    const from = {
      x: source.x + source.width / 2,
      y: sourceBelow ? source.y : source.y + source.height,
    }
    const to = {
      x: target.x + target.width / 2,
      y: sourceBelow ? target.y + target.height : target.y,
    }
    const midY = (from.y + to.y) / 2
    return [from, { x: from.x, y: midY }, { x: to.x, y: midY }, to]
  }

  // 水平相邻或重叠：左右侧中点直连（含小段水平缓冲）
  const sourceCenterX = source.x + source.width / 2
  const targetCenterX = target.x + target.width / 2
  const sourceOnLeft = sourceCenterX <= targetCenterX
  const from = {
    x: sourceOnLeft ? source.x + source.width : source.x,
    y: source.y + source.height / 2,
  }
  const to = {
    x: sourceOnLeft ? target.x : target.x + target.width,
    y: target.y + target.height / 2,
  }
  if (Math.abs(from.y - to.y) < 2) return [from, to]
  const midX = (from.x + to.x) / 2
  return [from, { x: midX, y: from.y }, { x: midX, y: to.y }, to]
}

/** 自环：底边右侧出发，向下-右-上回到底边左侧 */
function selfLoopPoints(rect: Rect): Array<{ x: number; y: number }> {
  const rightX = rect.x + rect.width - 24
  const leftX = rect.x + 24
  const bottom = rect.y + rect.height
  return [
    { x: rightX, y: bottom },
    { x: rightX, y: bottom + 28 },
    { x: leftX, y: bottom + 28 },
    { x: leftX, y: bottom },
  ]
}

/** 标签锚点：折线中点 */
export function edgeLabelPoint(points: Array<{ x: number; y: number }>): { x: number; y: number } {
  const middle = Math.floor((points.length - 1) / 2)
  const a = points[middle] ?? { x: 0, y: 0 }
  const b = points[middle + 1] ?? a
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 8 }
}

/** 端点标签（多重性）位置：紧贴端点外侧 */
export function edgeEndLabelPoint(
  points: Array<{ x: number; y: number }>,
  which: 'first' | 'last',
): { x: number; y: number } {
  const anchor = which === 'first' ? points[0] : points[points.length - 1]
  const neighbor = which === 'first' ? points[1] : points[points.length - 2]
  if (anchor === undefined || neighbor === undefined) return { x: 0, y: 0 }
  const dx = Math.sign(neighbor.x - anchor.x)
  const dy = Math.sign(neighbor.y - anchor.y)
  return { x: anchor.x + dx * 10, y: anchor.y + dy * 14 - 4 }
}
