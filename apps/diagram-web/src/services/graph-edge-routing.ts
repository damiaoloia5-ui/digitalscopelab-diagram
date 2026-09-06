import type { GraphConnection, GraphDiagramType, GraphElement } from '@digitalscopelab/diagram-core'

import { CONTAINER_KINDS, measureGraphElement } from './graph-measure'

/**
 * 图形图种连线几何（C2 升级：避障正交路由，ADR-015）。
 *
 * 算法（结果优先于自研炫技的正交启发式）：
 * 1. 候选路由 = source 四侧 × target 四侧的逃逸路由（出边 MARGIN 逃逸，跨接段取中点）；
 * 2. 逐条与「无关节点包围盒（外扩 CLEARANCE）」求交，过滤穿盒路径；
 * 3. 无碰撞候选中取总长最短者；全部碰撞时回退简单路由（保证永远可渲染）。
 * 平行边：同端点对第 N 条边对中段施加 N × LANE_OFFSET 偏移，保证可分辨。
 * 时序图连线由专用渲染处理，不经本模块。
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
  points: Array<{ x: number; y: number }>
  sourceMarker: 'none' | 'diamond' | 'filled-diamond'
  targetMarker: 'none' | 'triangle' | 'arrow' | 'filled-triangle'
  dashed: boolean
}

const MARGIN = 24
const CLEARANCE = 6
const LANE_OFFSET = 18

export function elementRect(
  type: GraphDiagramType,
  element: GraphElement,
  position: { x: number; y: number },
): Rect {
  const size = measureGraphElement(type, element)
  return { x: position.x, y: position.y, width: size.width, height: size.height }
}

/**
 * 平行边索引（G2 / 审计 H7）：按无向端点对收集同端点连线并分配 0-based 索引。
 * Canvas / SVG 导出 / PNG 导出必须使用同一函数——同一 index 才能保证
 * 屏幕与导出几何一致。
 */
export function computeParallelIndexes(
  connections: Array<Pick<GraphConnection, 'id' | 'sourceElementId' | 'targetElementId'>>,
): Map<string, number> {
  const seen = new Map<string, number>()
  const result = new Map<string, number>()
  for (const connection of connections) {
    const pairKey = [connection.sourceElementId, connection.targetElementId].sort().join('→')
    const index = seen.get(pairKey) ?? 0
    seen.set(pairKey, index + 1)
    result.set(connection.id, index)
  }
  return result
}

export function routeGraphEdge(
  type: GraphDiagramType,
  elements: Map<string, GraphElement>,
  positions: Record<string, { x: number; y: number }>,
  connection: GraphConnection,
  options: { parallelIndex?: number } = {},
): EdgeGeometry | null {
  const source = elements.get(connection.sourceElementId)
  const target = elements.get(connection.targetElementId)
  if (source === undefined || target === undefined) return null
  const sourcePosition = positions[connection.sourceElementId]
  const targetPosition = positions[connection.targetElementId]
  if (sourcePosition === undefined || targetPosition === undefined) return null

  const sourceRect = elementRect(type, source, sourcePosition)
  const targetRect = elementRect(type, target, targetPosition)

  const style: Pick<EdgeGeometry, 'sourceMarker' | 'targetMarker' | 'dashed'> =
    type === 'UML_CLASS' ? classEdgeStyle(connection.kind) : defaultEdgeStyle(connection.kind)

  if (connection.sourceElementId === connection.targetElementId) {
    return { ...style, points: selfLoopPoints(sourceRect) }
  }

  const obstacles = collectObstacles(elements, positions, type, [
    connection.sourceElementId,
    connection.targetElementId,
  ])
  const route = routeOrthogonal(sourceRect, targetRect, obstacles, options.parallelIndex ?? 0)
  return { ...style, points: route }
}

/** 非 UML 类图的连线样式（新图种在此注册标记，见 ADR-013 类型注册表） */
function defaultEdgeStyle(
  kind: string,
): Pick<EdgeGeometry, 'sourceMarker' | 'targetMarker' | 'dashed'> {
  if (kind === 'include' || kind === 'extend' || kind === 'generalization') {
    return {
      sourceMarker: 'none',
      targetMarker: kind === 'generalization' ? 'triangle' : 'arrow',
      dashed: kind !== 'generalization',
    }
  }
  return { sourceMarker: 'none', targetMarker: 'arrow', dashed: false }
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

/* ---------------- 逃逸正交路由 ---------------- */

type Side = 'top' | 'bottom' | 'left' | 'right'
const SIDES: ReadonlyArray<Side> = ['top', 'bottom', 'left', 'right']

interface Anchor {
  x: number
  y: number
  dx: number
  dy: number
}

function anchorOf(rect: Rect, side: Side): Anchor {
  switch (side) {
    case 'top':
      return { x: rect.x + rect.width / 2, y: rect.y, dx: 0, dy: -1 }
    case 'bottom':
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height, dx: 0, dy: 1 }
    case 'left':
      return { x: rect.x, y: rect.y + rect.height / 2, dx: -1, dy: 0 }
    case 'right':
      return { x: rect.x + rect.width, y: rect.y + rect.height / 2, dx: 1, dy: 0 }
  }
}

/** source(from 侧) → target(to 侧) 的三段正交候选路径 */
function candidateRoute(
  source: Rect,
  target: Rect,
  from: Side,
  to: Side,
): Array<{ x: number; y: number }> {
  const a = anchorOf(source, from)
  const b = anchorOf(target, to)
  const escapeA = { x: a.x + a.dx * MARGIN, y: a.y + a.dy * MARGIN }
  const escapeB = { x: b.x + b.dx * MARGIN, y: b.y + b.dy * MARGIN }

  if (a.dx !== 0) {
    // 水平逃逸：a → (escapeA.x, a.y) → (escapeB.x 或中线, escapeB.y) → b
    const points = [a, { x: escapeA.x, y: a.y }]
    if (Math.abs(escapeB.y - a.y) > 0.01) {
      points.push({ x: escapeA.x, y: escapeB.y })
    }
    points.push({ x: escapeB.x, y: escapeB.y })
    if (Math.abs(escapeB.x - b.x) > 0.01 || Math.abs(escapeB.y - b.y) > 0.01) points.push(b)
    return dedupe(points)
  }
  // 垂直逃逸：a → (a.x, escapeA.y) → (escapeB.x, escapeA.y) → b
  const points = [a, { x: a.x, y: escapeA.y }]
  if (Math.abs(escapeB.x - a.x) > 0.01) {
    points.push({ x: escapeB.x, y: escapeA.y })
  }
  points.push({ x: escapeB.x, y: escapeB.y })
  if (Math.abs(escapeB.x - b.x) > 0.01 || Math.abs(escapeB.y - b.y) > 0.01) points.push(b)
  return dedupe(points)
}

function dedupe(points: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  const result: Array<{ x: number; y: number }> = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (
      last === undefined ||
      Math.abs(last.x - point.x) > 0.01 ||
      Math.abs(last.y - point.y) > 0.01
    ) {
      result.push(point)
    }
  }
  return result
}

function routeLength(points: Array<{ x: number; y: number }>): number {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    total += Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
  }
  return total
}

/** 轴对齐线段与外扩矩形是否相交 */
export function segmentIntersectsRect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  rect: Rect,
  clearance = CLEARANCE,
): boolean {
  const minX = rect.x - clearance
  const minY = rect.y - clearance
  const maxX = rect.x + rect.width + clearance
  const maxY = rect.y + rect.height + clearance
  const segMinX = Math.min(a.x, b.x)
  const segMaxX = Math.max(a.x, b.x)
  const segMinY = Math.min(a.y, b.y)
  const segMaxY = Math.max(a.y, b.y)
  return segMaxX >= minX && segMinX <= maxX && segMaxY >= minY && segMinY <= maxY
}

function routeIntersects(points: Array<{ x: number; y: number }>, obstacles: Rect[]): boolean {
  for (let index = 1; index < points.length; index += 1) {
    for (const obstacle of obstacles) {
      if (segmentIntersectsRect(points[index - 1]!, points[index]!, obstacle)) return true
    }
  }
  return false
}

function collectObstacles(
  elements: Map<string, GraphElement>,
  positions: Record<string, { x: number; y: number }>,
  type: GraphDiagramType,
  excludeIds: string[],
): Rect[] {
  const excluded = new Set(excludeIds)
  const rects: Rect[] = []
  for (const [id, element] of elements) {
    if (excluded.has(id)) continue
    // 容器（边界/泳道/分组）是成员的包络，作为障碍会阻断所有内部连线
    if (CONTAINER_KINDS.has(element.kind)) continue
    const position = positions[id]
    if (position === undefined) continue
    rects.push(elementRect(type, element, position))
  }
  return rects
}

/** 主入口：16 候选 → 过滤碰撞 → 最短；全碰撞时回退简单路由 */
function routeOrthogonal(
  source: Rect,
  target: Rect,
  obstacles: Rect[],
  lane: number,
): Array<{ x: number; y: number }> {
  // 对齐优先（P6）：源目标垂直/水平对齐时先试直线——主干链呈现纯横/竖线，
  // 这是流程图与功能树“规整感”的主要来源
  const sourceCx = source.x + source.width / 2
  const targetCx = target.x + target.width / 2
  const sourceCy = source.y + source.height / 2
  const targetCy = target.y + target.height / 2
  const straightVertical = Math.abs(sourceCx - targetCx) < 8 && targetCy > sourceCy
  const straightHorizontal = Math.abs(sourceCy - targetCy) < 8 && targetCx > sourceCx
  if (straightVertical || straightHorizontal) {
    const from = straightVertical
      ? { x: sourceCx, y: source.y + source.height }
      : { x: source.x + source.width, y: sourceCy }
    const to = straightVertical ? { x: targetCx, y: target.y } : { x: target.x, y: targetCy }
    const straight = [from, to]
    if (!routeIntersects(straight, obstacles)) return applyLane(straight, lane)
  }

  let best: Array<{ x: number; y: number }> | null = null
  let bestLength = Number.POSITIVE_INFINITY
  for (const from of SIDES) {
    for (const to of SIDES) {
      const candidate = candidateRoute(source, target, from, to)
      if (candidate.length < 2) continue
      if (routeIntersects(candidate, obstacles)) continue
      const length = routeLength(candidate)
      if (length < bestLength) {
        best = candidate
        bestLength = length
      }
    }
  }
  if (best !== null) return applyLane(best, lane)
  return simpleRoute(source, target)
}

/** 平行边偏移：中段（除首尾锚点）沿正交方向平移 lane × LANE_OFFSET */
function applyLane(
  points: Array<{ x: number; y: number }>,
  lane: number,
): Array<{ x: number; y: number }> {
  if (lane === 0) return points
  // 两点直线（对齐优先路由）：整体垂直于连线方向平移——平行边仍可分辨
  if (points.length === 2) {
    const [a, b] = [points[0]!, points[1]!]
    const vertical = Math.abs(a.x - b.x) < Math.abs(a.y - b.y)
    const offset = lane * LANE_OFFSET
    return points.map((point) =>
      vertical ? { x: point.x + offset, y: point.y } : { x: point.x, y: point.y + offset },
    )
  }
  if (points.length < 3) return points
  // 以最长线段方向决定偏移轴
  let longestIndex = 1
  let longest = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const length = Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
    if (length > longest) {
      longest = length
      longestIndex = index
    }
  }
  const a = points[longestIndex - 1]!
  const b = points[longestIndex]!
  const horizontal = Math.abs(a.x - b.x) > Math.abs(a.y - b.y)
  const offset = lane * LANE_OFFSET
  return points.map((point, index) => {
    if (index === 0 || index === points.length - 1) return point
    return horizontal ? { x: point.x, y: point.y + offset } : { x: point.x + offset, y: point.y }
  })
}

/** 回退：简单 H-V 路由（保证任何布局都可渲染） */
function simpleRoute(source: Rect, target: Rect): Array<{ x: number; y: number }> {
  const sourceBelow = source.y > target.y + target.height
  const targetBelow = target.y > source.y + source.height
  if (sourceBelow || targetBelow) {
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

/** 自环：底边右侧出发，向下-左-上回到底边左侧（保持在节点盒外） */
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

/** 端点标签（多重性/角色）位置：紧贴端点外侧 */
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

/** 导出取景：折线（含自环）全点纳入包围盒 */
export function routeBounds(
  routes: Array<Array<{ x: number; y: number }>>,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const route of routes) {
    for (const point of route) {
      minX = Math.min(minX, point.x)
      minY = Math.min(minY, point.y)
      maxX = Math.max(maxX, point.x)
      maxY = Math.max(maxY, point.y)
    }
  }
  if (!Number.isFinite(minX)) return null
  return { minX, minY, maxX, maxY }
}
