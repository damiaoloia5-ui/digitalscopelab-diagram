import type {
  ErEntityNode,
  ErRelationEdge,
  RelationalProjection,
} from '@digitalscopelab/diagram-core'

import { measureEntityNode, type EntityMetrics } from './measure'

/**
 * 关系型 ER 边路由（R6 加固版）。
 *
 * - NodeGeometryIndex：一次遍历缓存全部节点几何，消除 O(E×N)；
 * - 障碍感知：H-V-H 折线的中点竖直段做避障（不穿无关节点）；
 * - 自环：绕节点外侧成环，绝不穿过自身；
 * - Parallel 边：laneIndex 纵向错峰；
 * - 基数标签：语义 cardinality/participation → 端点标签（画布与导出共用）。
 */

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface AnchorPoint {
  x: number
  y: number
  direction: 1 | -1
}

export interface EdgeRoute {
  path: string
  source: AnchorPoint
  target: AnchorPoint
}

export interface NodeGeometry {
  node: ErEntityNode
  metrics: EntityMetrics
  rect: Rect
  fieldAnchorY: (fieldId: string) => number | null
}

/** 一次性几何索引：O(N) 构建，路由 O(1) 查询 */
export class NodeGeometryIndex {
  private readonly byId = new Map<string, NodeGeometry>()

  constructor(view: RelationalProjection) {
    for (const node of view.nodes) {
      const metrics = measureEntityNode(node)
      const fieldIndexById = new Map(node.data.fields.map((field, index) => [field.id, index]))
      this.byId.set(node.id, {
        node,
        metrics,
        rect: {
          x: node.position.x,
          y: node.position.y,
          width: metrics.width,
          height: metrics.height,
        },
        fieldAnchorY: (fieldId: string) => {
          const index = fieldIndexById.get(fieldId)
          return index === undefined ? null : metrics.fieldCenterY(index)
        },
      })
    }
  }

  get(nodeId: string): NodeGeometry | undefined {
    return this.byId.get(nodeId)
  }

  obstacles(exceptIds: string[]): Rect[] {
    const except = new Set(exceptIds)
    const rects: Rect[] = []
    for (const [id, geometry] of this.byId) {
      if (!except.has(id)) rects.push(geometry.rect)
    }
    return rects
  }
}

const EDGE_STUB = 18
const LANE_GAP = 12
const DETOUR_MARGIN = 24
/** 同一节点同侧扇出边的锚点纵向间隔 */
const MULTI_ANCHOR_GAP = 22
/** 目标通道方向偏好惩罚（避免竖直过渡越过其它边水平带） */
const CROSS_PENALTY = 40

export interface RouteContext {
  index: NodeGeometryIndex
}

export function createRouteContext(view: RelationalProjection): RouteContext {
  return { index: new NodeGeometryIndex(view) }
}

export interface EdgeAnchorOrder {
  /** 同一节点同一侧的多条边：按对端目标位置排序，消除同侧交叉 */
  sourceRank?: number
  sourceCount?: number
}

export function routeEdge(
  view: RelationalProjection,
  edge: ErRelationEdge,
  laneIndex = 0,
  context?: RouteContext,
  order?: EdgeAnchorOrder,
): EdgeRoute | null {
  const ctx = context ?? createRouteContext(view)
  const source = ctx.index.get(edge.source.nodeId)
  const target = ctx.index.get(edge.target.nodeId)
  if (source === undefined || target === undefined) return null
  const sourceYRel = source.fieldAnchorY(edge.source.fieldIds[0] ?? '')
  const targetYRel = target.fieldAnchorY(edge.target.fieldIds[0] ?? '')
  if (sourceYRel === null || targetYRel === null) return null

  // 同侧多边：source 锚点纵向按目标 y 排序错开（消除扇出交叉）
  let sourceRankOffset = 0
  if (order?.sourceRank !== undefined && (order.sourceCount ?? 1) > 1) {
    sourceRankOffset = (order.sourceRank - ((order.sourceCount ?? 1) - 1) / 2) * MULTI_ANCHOR_GAP
  }

  const laneOffset = laneIndex * LANE_GAP
  const sourceY = source.rect.y + sourceYRel + laneOffset + sourceRankOffset
  const targetY = target.rect.y + targetYRel

  const sourceGoesRight =
    source.rect.x + source.rect.width / 2 <= target.rect.x + target.rect.width / 2
  const sourceX = sourceGoesRight ? source.rect.x + source.rect.width : source.rect.x
  const targetX = sourceGoesRight ? target.rect.x : target.rect.x + target.rect.width
  const sourceDir: 1 | -1 = sourceGoesRight ? 1 : -1
  const targetDir: 1 | -1 = sourceGoesRight ? -1 : 1

  const anchorSource: AnchorPoint = { x: sourceX, y: sourceY, direction: sourceDir }
  const anchorTarget: AnchorPoint = { x: targetX, y: targetY, direction: targetDir }

  const path =
    edge.source.nodeId === edge.target.nodeId
      ? selfLoopPath(source.rect, sourceYRel + laneOffset, sourceDir, laneIndex)
      : twoSidePath(anchorSource, anchorTarget, ctx, [edge.source.nodeId, edge.target.nodeId])

  return { path, source: anchorSource, target: anchorTarget }
}

/** 自环：外侧出 → 折返 → 外侧回，环体在节点矩形之外 */
function selfLoopPath(rect: Rect, anchorY: number, direction: 1 | -1, laneIndex: number): string {
  const loopSize = 70 + laneIndex * 16
  const startX = direction === 1 ? rect.x + rect.width : rect.x
  const outerX = startX + direction * loopSize
  const goUp = anchorY < rect.height / 2
  const returnY = goUp ? Math.min(24, anchorY) : Math.max(rect.height - 8, anchorY)
  return [
    `M ${startX} ${rect.y + anchorY}`,
    `L ${outerX} ${rect.y + anchorY}`,
    `L ${outerX} ${rect.y + returnY}`,
    `L ${startX} ${rect.y + returnY}`,
  ].join(' ')
}

/**
 * 两侧相连：H-V-H 折线；**全段避障**（Q1）——
 * 水平段与竖直段都不穿无关节点。竖直段候选位置不变；
 * 当水平起/终段被阻挡时改为「绕上/绕下」四段路由。
 */
function twoSidePath(
  source: AnchorPoint,
  target: AnchorPoint,
  ctx: RouteContext,
  involvedIds: string[],
): string {
  const x1 = source.x + source.direction * EDGE_STUB
  const x2 = target.x + target.direction * EDGE_STUB
  const obstacles = ctx.index.obstacles(involvedIds)

  if (Math.abs(x1 - x2) < DETOUR_MARGIN / 2) {
    return [`M ${source.x} ${source.y}`, `L ${x2} ${source.y}`, `L ${target.x} ${target.y}`].join(
      ' ',
    )
  }

  let midX = (x1 + x2) / 2
  const vertical = {
    x: midX,
    from: Math.min(source.y, target.y),
    to: Math.max(source.y, target.y),
  }

  if (verticalIntersectsAny(vertical, obstacles)) {
    const candidates: number[] = [midX]
    for (const rect of obstacles) {
      candidates.push(rect.x - DETOUR_MARGIN, rect.x + rect.width + DETOUR_MARGIN)
    }
    const usable = candidates
      .filter((x) => x > Math.min(x1, x2) && x < Math.max(x1, x2))
      .sort((a, b) => Math.abs(a - midX) - Math.abs(b - midX))
    const clear = usable.find(
      (x) => !verticalIntersectsAny({ x, from: vertical.from, to: vertical.to }, obstacles),
    )
    midX =
      clear ??
      (source.direction === 1 ? Math.max(x1, x2) + DETOUR_MARGIN : Math.min(x1, x2) - DETOUR_MARGIN)
  }

  // Q1：起/终水平段被无关节点阻挡时走绕行路由（先出侧边、再上/下、再水平进中段）
  const sourceBlocked = horizontalBlocked(
    { x: source.x, y: source.y },
    { x: midX, y: source.y },
    obstacles,
  )
  const targetBlocked = horizontalBlocked(
    { x: midX, y: target.y },
    { x: target.x, y: target.y },
    obstacles,
  )
  if (sourceBlocked || targetBlocked) {
    return detourAroundRects(source, target, midX, x1, x2, obstacles)
  }

  return [
    `M ${source.x} ${source.y}`,
    `L ${midX} ${source.y}`,
    `L ${midX} ${target.y}`,
    `L ${target.x} ${target.y}`,
  ].join(' ')
}

/** 轴对齐水平段是否穿过任一障碍（留 4px 余量） */
function horizontalBlocked(
  from: { x: number; y: number },
  to: { x: number; y: number },
  obstacles: Rect[],
): boolean {
  for (const rect of obstacles) {
    if (
      from.y > rect.y + 4 &&
      from.y < rect.y + rect.height - 4 &&
      Math.max(from.x, to.x) > rect.x + 2 &&
      Math.min(from.x, to.x) < rect.x + rect.width - 2
    ) {
      return true
    }
  }
  return false
}

/**
 * 绕行路由（Q1）：起/终水平段被障碍阻挡时的四段/六段绕行。
 * 关键不变量：**每一段水平段都必须通过 horizontalBlocked 校验**。
 * 策略：源端走源通道 yS，目标端走目标通道 yT（可不同），中间竖直过渡。
 */
function detourAroundRects(
  source: AnchorPoint,
  target: AnchorPoint,
  midX: number,
  x1: number,
  x2: number,
  obstacles: Rect[],
): string {
  // 候选通道：所有障碍的上/下外侧 + 源/目标自身 y
  const yCandidates = new Set<number>([source.y, target.y])
  for (const rect of obstacles) {
    yCandidates.add(rect.y - DETOUR_MARGIN)
    yCandidates.add(rect.y + rect.height + DETOUR_MARGIN)
  }

  // 源通道：源 y → midX 的水平不穿障碍
  let sourceChannelY = source.y
  let bestSourceCost = Number.POSITIVE_INFINITY
  for (const y of yCandidates) {
    const cost = Math.abs(y - source.y)
    if (cost >= bestSourceCost) continue
    const hClear = !horizontalBlocked({ x: source.x, y }, { x: midX, y }, obstacles)
    const vClear = !verticalIntersectsAny(
      { x: midX, from: Math.min(source.y, y), to: Math.max(source.y, y) },
      obstacles,
    )
    if (hClear && vClear) {
      sourceChannelY = y
      bestSourceCost = cost
    }
  }

  // 目标通道：midX → 目标 x 的水平不穿障碍。
  // 偏好修正：与源通道同侧（源在障碍下 → 选下方通道；源在障碍上 → 选上方）——
  // 避免竖直过渡段越过其它扇出边的水平带造成线线交叉。
  let targetChannelY = target.y
  let bestTargetCost = Number.POSITIVE_INFINITY
  const preferBelow = sourceChannelY > (source.y + target.y) / 2
  for (const y of yCandidates) {
    const cost = Math.abs(y - target.y) + (preferBelow === y > target.y ? 0 : CROSS_PENALTY)
    if (cost >= bestTargetCost) continue
    const hClear = !horizontalBlocked({ x: midX, y }, { x: target.x, y }, obstacles)
    const vClear = !verticalIntersectsAny(
      { x: midX, from: Math.min(y, target.y), to: Math.max(y, target.y) },
      obstacles,
    )
    if (hClear && vClear) {
      targetChannelY = y
      bestTargetCost = cost
    }
  }

  const points: Array<{ x: number; y: number }> = [{ x: source.x, y: source.y }]

  // 源端：出侧边 → 上/下到源通道 → 水平到 midX
  if (sourceChannelY !== source.y) {
    points.push({ x: x1, y: source.y }, { x: x1, y: sourceChannelY })
  }
  points.push({ x: midX, y: sourceChannelY })

  // 中段：源通道 → 目标通道（竖直过渡在 midX）
  if (targetChannelY !== sourceChannelY) {
    points.push({ x: midX, y: targetChannelY })
  }

  // 目标端：水平到目标侧边 → 上/下到目标 y → 进锚点
  if (targetChannelY !== target.y) {
    points.push({ x: x2, y: targetChannelY }, { x: x2, y: target.y })
  }
  points.push({ x: target.x, y: target.y })

  return points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
}

function verticalIntersectsAny(
  segment: { x: number; from: number; to: number },
  obstacles: Rect[],
): boolean {
  for (const rect of obstacles) {
    if (segment.x > rect.x && segment.x < rect.x + rect.width) {
      if (segment.to > rect.y + 4 && segment.from < rect.y + rect.height - 4) return true
    }
  }
  return false
}

/** 鸦脚标记（“多”端） */
export function crowFootPath(anchor: AnchorPoint, size = 13): string {
  const backX = anchor.x - anchor.direction * size
  return [
    `M ${anchor.x} ${anchor.y}`,
    `L ${backX} ${anchor.y - size * 0.55}`,
    `M ${anchor.x} ${anchor.y}`,
    `L ${backX} ${anchor.y}`,
    `M ${anchor.x} ${anchor.y}`,
    `L ${backX} ${anchor.y + size * 0.55}`,
  ].join(' ')
}

/** “一”端单刻线 */
export function oneTickPath(anchor: AnchorPoint, size = 9): string {
  const x = anchor.x - anchor.direction * 4
  return `M ${x} ${anchor.y - size} L ${x} ${anchor.y + size}`
}

/** 基数端点标签（画布与导出共用） */
export function cardinalityLabels(relation: {
  cardinality: '1:1' | '1:N' | 'M:N'
  sourceParticipation: 'total' | 'partial'
  targetParticipation: 'total' | 'partial'
}): { source: string; target: string } {
  const source = relation.sourceParticipation === 'total' ? '1' : '0..1'
  const target =
    relation.cardinality === '1:1'
      ? relation.targetParticipation === 'total'
        ? '1'
        : '0..1'
      : relation.targetParticipation === 'total'
        ? 'N'
        : '0..N'
  return { source, target }
}

export function groupEdgesByPair(view: RelationalProjection): Map<string, ErRelationEdge[]> {
  const groups = new Map<string, ErRelationEdge[]>()
  for (const edge of view.edges) {
    const key = [edge.source.nodeId, edge.target.nodeId].sort().join('::')
    const list = groups.get(key)
    if (list === undefined) groups.set(key, [edge])
    else list.push(edge)
  }
  return groups
}

/* ---------------- 几何断言（测试与验收共用） ---------------- */

export function rectanglesOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

export function segmentIntersectsRect(
  from: { x: number; y: number },
  to: { x: number; y: number },
  rect: Rect,
): boolean {
  const minX = Math.min(from.x, to.x)
  const maxX = Math.max(from.x, to.x)
  const minY = Math.min(from.y, to.y)
  const maxY = Math.max(from.y, to.y)
  return maxX > rect.x && minX < rect.x + rect.width && maxY > rect.y && minY < rect.y + rect.height
}

/** 解析折线路径为折点序列（M/L 指令） */
export function parsePathPoints(path: string): Array<{ x: number; y: number }> {
  const points: Array<{ x: number; y: number }> = []
  const commands = path.match(/(?:M|L) (-?[\d.]+) (-?[\d.]+)/g) ?? []
  for (const command of commands) {
    const parts = command.split(' ')
    const x = Number(parts[1])
    const y = Number(parts[2])
    if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y })
  }
  return points
}
