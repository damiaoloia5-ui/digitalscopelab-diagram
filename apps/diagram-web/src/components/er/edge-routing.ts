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
  /** 锚定轴：h=左右侧（默认，H-V-H）；v=上下侧（纵向主轴 V-H-V） */
  axis?: 'h' | 'v'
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

/** 鸦脚标记（“多”端；垂直锚定时沿 y 轴向后） */
export function crowFootPath(anchor: AnchorPoint, size = 13): string {
  if (anchor.axis === 'v') {
    const backY = anchor.y - anchor.direction * size
    return [
      `M ${anchor.x} ${anchor.y}`,
      `L ${anchor.x - size * 0.55} ${backY}`,
      `M ${anchor.x} ${anchor.y}`,
      `L ${anchor.x} ${backY}`,
      `M ${anchor.x} ${anchor.y}`,
      `L ${anchor.x + size * 0.55} ${backY}`,
    ].join(' ')
  }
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

/** “一”端单刻线（垂直锚定时沿 y 轴） */
export function oneTickPath(anchor: AnchorPoint, size = 9): string {
  if (anchor.axis === 'v') {
    const y = anchor.y - anchor.direction * 4
    return `M ${anchor.x - size} ${y} L ${anchor.x + size} ${y}`
  }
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

/* ---------------- 全图路由（ER-ZERO-CROSSING） ---------------- */

/**
 * 全图边路由：逐边路由 → 候选冲突最小化。
 * 目标（用户验收标准）：线不穿图形（逐段避障）+ 线线零交叉零重叠。
 * 所有折线都是轴对齐段（H-V-H），冲突检测精确；ER 规模（<百边）即时完成。
 */

export interface EdgeOrder {
  sourceRank?: number
  sourceCount?: number
  targetRank?: number
  targetCount?: number
}

interface RoutedCandidate {
  points: Array<{ x: number; y: number }>
  source: AnchorPoint
  target: AnchorPoint
}

/** 轴对齐线段 */
export interface Segment {
  kind: 'H' | 'V'
  /** H: y；V: x */
  fixed: number
  from: number
  to: number
}

export function polylineSegments(points: Array<{ x: number; y: number }>): Segment[] {
  const segments: Segment[] = []
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]
    const b = points[i + 1]
    if (a === undefined || b === undefined) continue
    if (a.y === b.y) {
      segments.push({ kind: 'H', fixed: a.y, from: Math.min(a.x, b.x), to: Math.max(a.x, b.x) })
    } else if (a.x === b.x) {
      segments.push({ kind: 'V', fixed: a.x, from: Math.min(a.y, b.y), to: Math.max(a.y, b.y) })
    }
  }
  return segments
}

const OVERLAP_EPS = 1.5

/** H×V 真交叉（严格内部相交，端点相接不算） */
function hvCrossing(h: Segment, v: Segment): boolean {
  return (
    v.fixed > h.from + OVERLAP_EPS &&
    v.fixed < h.to - OVERLAP_EPS &&
    h.fixed > v.from + OVERLAP_EPS &&
    h.fixed < v.to - OVERLAP_EPS
  )
}

/** 同向段重叠（共线且投影重叠超过 eps） */
function sameAxisOverlap(a: Segment, b: Segment): boolean {
  if (a.kind !== b.kind) return false
  if (Math.abs(a.fixed - b.fixed) > OVERLAP_EPS) return false
  return Math.max(a.from, b.from) + OVERLAP_EPS < Math.min(a.to, b.to)
}

/** 两条折线之间的冲突数（H×V 交叉 + 同向重叠；端点相接豁免） */
export function polylineConflicts(a: Segment[], b: Segment[]): number {
  let count = 0
  for (const sa of a) {
    for (const sb of b) {
      if (sa.kind === 'H' && sb.kind === 'V') {
        if (hvCrossing(sa, sb)) count += 1
      } else if (sa.kind === 'V' && sb.kind === 'H') {
        if (hvCrossing(sb, sa)) count += 1
      } else if (sameAxisOverlap(sa, sb)) {
        count += 1
      }
    }
  }
  return count
}

/** 折线任一段穿过矩形（留 2px 余量；含起终 stub 段——全段校验） */
export function polylineHitsRect(points: Array<{ x: number; y: number }>, rect: Rect): boolean {
  for (const segment of polylineSegments(points)) {
    if (segment.kind === 'H') {
      if (
        segment.fixed > rect.y + 2 &&
        segment.fixed < rect.y + rect.height - 2 &&
        segment.to > rect.x + 2 &&
        segment.from < rect.x + rect.width - 2
      ) {
        return true
      }
    } else if (
      segment.fixed > rect.x + 2 &&
      segment.fixed < rect.x + rect.width - 2 &&
      segment.to > rect.y + 2 &&
      segment.from < rect.y + rect.height - 2
    ) {
      return true
    }
  }
  return false
}

/** 单边完整路由：返回多候选（midX 变体），全部通过避障校验 */
function candidatesForEdge(
  edge: ErRelationEdge,
  laneIndex: number,
  order: EdgeOrder | undefined,
  ctx: RouteContext,
): Array<{ candidate: RoutedCandidate; ideal: number }> {
  const source = ctx.index.get(edge.source.nodeId)
  const target = ctx.index.get(edge.target.nodeId)
  if (source === undefined || target === undefined) return []
  const sourceYRel = source.fieldAnchorY(edge.source.fieldIds[0] ?? '')
  const targetYRel = target.fieldAnchorY(edge.target.fieldIds[0] ?? '')
  if (sourceYRel === null || targetYRel === null) return []

  let sourceRankOffset = 0
  if (order?.sourceRank !== undefined && (order.sourceCount ?? 1) > 1) {
    sourceRankOffset = (order.sourceRank - ((order.sourceCount ?? 1) - 1) / 2) * MULTI_ANCHOR_GAP
  }
  let targetRankOffset = 0
  if (order?.targetRank !== undefined && (order.targetCount ?? 1) > 1) {
    targetRankOffset = (order.targetRank - ((order.targetCount ?? 1) - 1) / 2) * MULTI_ANCHOR_GAP
  }

  const laneOffset = laneIndex * LANE_GAP
  const sourceY = source.rect.y + sourceYRel + laneOffset + sourceRankOffset
  const targetY = target.rect.y + targetYRel + laneOffset + targetRankOffset

  const sourceGoesRight =
    source.rect.x + source.rect.width / 2 <= target.rect.x + target.rect.width / 2
  const sourceX = sourceGoesRight ? source.rect.x + source.rect.width : source.rect.x
  const targetX = sourceGoesRight ? target.rect.x : target.rect.x + target.rect.width
  const sourceDir: 1 | -1 = sourceGoesRight ? 1 : -1
  const targetDir: 1 | -1 = sourceGoesRight ? -1 : 1

  const anchorSource: AnchorPoint = { x: sourceX, y: sourceY, direction: sourceDir }
  const anchorTarget: AnchorPoint = { x: targetX, y: targetY, direction: targetDir }
  const obstacles = ctx.index.obstacles([edge.source.nodeId, edge.target.nodeId])

  // 自环：无 midX 概念，单候选
  if (edge.source.nodeId === edge.target.nodeId) {
    const path = selfLoopPath(source.rect, sourceYRel + laneOffset, sourceDir, laneIndex)
    return [
      {
        candidate: { points: parsePathPoints(path), source: anchorSource, target: anchorTarget },
        ideal: 0,
      },
    ]
  }

  // 主轴判定（ER-ZERO-CROSSING）：纵向分层（TB）布局 |dy| 主导 → V-H-V 旋转路由。
  // 坐标旋转（rotX=realY, rotY=realX）后完全复用既有 H-V-H 候选/避障/绕行逻辑。
  const dxCenter = target.rect.x + target.rect.width / 2 - (source.rect.x + source.rect.width / 2)
  const dyCenter = target.rect.y + target.rect.height / 2 - (source.rect.y + source.rect.height / 2)
  if (Math.abs(dyCenter) >= Math.abs(dxCenter)) {
    return verticalCandidates(
      source,
      target,
      dyCenter >= 0,
      laneOffset,
      sourceRankOffset,
      targetRankOffset,
      anchorSource,
      anchorTarget,
      obstacles,
    )
  }

  const x1 = anchorSource.x + anchorSource.direction * EDGE_STUB
  const x2 = anchorTarget.x + anchorTarget.direction * EDGE_STUB

  const buildWithMid = (midX: number): Array<{ x: number; y: number }> => {
    const sourceBlocked = horizontalBlocked(
      { x: anchorSource.x, y: sourceY },
      { x: midX, y: sourceY },
      obstacles,
    )
    const targetBlocked = horizontalBlocked(
      { x: midX, y: targetY },
      { x: anchorTarget.x, y: targetY },
      obstacles,
    )
    if (sourceBlocked || targetBlocked) {
      const path = detourAroundRects(anchorSource, anchorTarget, midX, x1, x2, obstacles)
      return parsePathPoints(path)
    }
    return [
      { x: anchorSource.x, y: sourceY },
      { x: midX, y: sourceY },
      { x: midX, y: targetY },
      { x: anchorTarget.x, y: targetY },
    ]
  }

  const ideal = (x1 + x2) / 2
  const candidateXs = new Set<number>([ideal])
  for (const rect of obstacles) {
    candidateXs.add(rect.x - DETOUR_MARGIN)
    candidateXs.add(rect.x + rect.width + DETOUR_MARGIN)
  }
  const usable = [...candidateXs]
    .filter((x) => x > Math.min(x1, x2) && x < Math.max(x1, x2))
    .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))
  // 车道变体：±LANE_GAP 错峰（消除同走廊竖直线重叠）
  const laneSpread: number[] = []
  for (const x of usable.slice(0, 4)) {
    laneSpread.push(x, x - LANE_GAP, x + LANE_GAP, x - 2 * LANE_GAP, x + 2 * LANE_GAP)
  }
  if (usable.length === 0) {
    const fallback =
      anchorSource.direction === 1
        ? Math.max(x1, x2) + DETOUR_MARGIN
        : Math.min(x1, x2) - DETOUR_MARGIN
    laneSpread.push(fallback, fallback - LANE_GAP, fallback + LANE_GAP)
  }

  const results: Array<{ candidate: RoutedCandidate; ideal: number }> = []
  const seen = new Set<string>()
  for (const midX of laneSpread) {
    const key = midX.toFixed(1)
    if (seen.has(key)) continue
    seen.add(key)
    const points = buildWithMid(midX)
    // 全段避障兜底：任何候选不得穿过无关节点
    if (obstacles.some((rect) => polylineHitsRect(points, rect))) continue
    results.push({
      candidate: { points, source: anchorSource, target: anchorTarget },
      ideal: Math.abs(midX - ideal),
    })
  }
  if (results.length === 0) {
    results.push({
      candidate: { points: buildWithMid(ideal), source: anchorSource, target: anchorTarget },
      ideal: 0,
    })
  }
  return results.sort((a, b) => a.ideal - b.ideal)
}

export interface GlobalRouteEntry {
  path: string
  source: AnchorPoint
  target: AnchorPoint
}

/**
 * 全图路由主入口：
 * 1. 逐边生成避障候选（midX 变体）；
 * 2. 三轮冲突最小化——冲突最多的边优先尝试候选重排，
 *    取全图 polylineConflicts 总数最小的方案（平手取更短折线）。
 * 分层布局（ELK）的树/森林 FK 图可达 0 交叉；一般图显著收敛。
 */
/**
 * 双侧扇出排序（默认策略）：同一节点多条边——source 侧按对端中心 y 排序、
 * target 侧按对端中心 y 排序——锚点错开且两侧次序一致（书本嵌入不交叉）。
 * 调用方可用显式 orders 覆盖。
 */
export function computeEdgeOrders(view: RelationalProjection): Map<string, EdgeOrder> {
  const orders = new Map<string, EdgeOrder>()
  const nodeById = new Map(view.nodes.map((node) => [node.id, node]))
  const centerX = (nodeId: string): number => nodeById.get(nodeId)?.position.x ?? 0
  const centerY = (nodeId: string): number => nodeById.get(nodeId)?.position.y ?? 0
  /** 排序轴与路由主轴一致：纵向主导（TB）按 x 排，横向主导（LR）按 y 排 */
  const sortKeyOf = (edge: ErRelationEdge, otherNodeId: () => string): number => {
    const a = nodeById.get(edge.source.nodeId)
    const b = nodeById.get(edge.target.nodeId)
    const vertical =
      a !== undefined &&
      b !== undefined &&
      Math.abs(b.position.y - a.position.y) >= Math.abs(b.position.x - a.position.x)
    return vertical ? centerX(otherNodeId()) : centerY(otherNodeId())
  }
  const bySource = new Map<string, ErRelationEdge[]>()
  const byTarget = new Map<string, ErRelationEdge[]>()
  for (const edge of view.edges) {
    const sList = bySource.get(edge.source.nodeId) ?? []
    sList.push(edge)
    bySource.set(edge.source.nodeId, sList)
    const tList = byTarget.get(edge.target.nodeId) ?? []
    tList.push(edge)
    byTarget.set(edge.target.nodeId, tList)
  }
  const apply = (
    list: ErRelationEdge[],
    key: 'source' | 'target',
    other: (edge: ErRelationEdge) => string,
  ): void => {
    if (list.length < 2) return
    const sorted = [...list].sort(
      (a, b) => sortKeyOf(a, () => other(a)) - sortKeyOf(b, () => other(b)),
    )
    sorted.forEach((edge, index) => {
      const existing = orders.get(edge.id) ?? {}
      if (key === 'source') {
        orders.set(edge.id, { ...existing, sourceRank: index, sourceCount: sorted.length })
      } else {
        orders.set(edge.id, { ...existing, targetRank: index, targetCount: sorted.length })
      }
    })
  }
  for (const list of bySource.values()) apply(list, 'source', (edge) => edge.target.nodeId)
  for (const list of byTarget.values()) apply(list, 'target', (edge) => edge.source.nodeId)
  return orders
}

/**
 * 垂直主轴路由（V-H-V）：rotX=realY / rotY=realX 旋转后复用 H-V-H 候选/
 * 避障/绕行逻辑，结果旋转回真实坐标；锚点 axis='v'（鸦脚/刻线沿 y 轴）。
 */
function verticalCandidates(
  source: NodeGeometry,
  target: NodeGeometry,
  targetBelow: boolean,
  laneOffset: number,
  sourceRankOffset: number,
  targetRankOffset: number,
  fallbackSource: AnchorPoint,
  fallbackTarget: AnchorPoint,
  realObstacles: Rect[],
): Array<{ candidate: RoutedCandidate; ideal: number }> {
  const rotRect = (r: Rect): Rect => ({ x: r.y, y: r.x, width: r.height, height: r.width })

  // 旋转空间锚点：rotX = 节点下/上边（realY），rotY = realX（车道/排序横向错开）
  const sourceAnchorXRot = source.rect.y + (targetBelow ? source.rect.height : 0)
  const targetAnchorXRot = target.rect.y + (targetBelow ? 0 : target.rect.height)
  const sourceAnchorYRot = source.rect.x + source.rect.width / 2 + laneOffset + sourceRankOffset
  const targetAnchorYRot = target.rect.x + target.rect.width / 2 + laneOffset + targetRankOffset
  const rotSource: AnchorPoint = {
    x: sourceAnchorXRot,
    y: sourceAnchorYRot,
    direction: targetBelow ? 1 : -1,
  }
  const rotTarget: AnchorPoint = {
    x: targetAnchorXRot,
    y: targetAnchorYRot,
    direction: targetBelow ? -1 : 1,
  }
  const rotObstacles = realObstacles.map(rotRect)

  const x1 = rotSource.x + rotSource.direction * EDGE_STUB
  const x2 = rotTarget.x + rotTarget.direction * EDGE_STUB
  const ideal = (x1 + x2) / 2

  const buildRot = (midX: number): Array<{ x: number; y: number }> => {
    const sourceBlocked = horizontalBlocked(
      { x: rotSource.x, y: rotSource.y },
      { x: midX, y: rotSource.y },
      rotObstacles,
    )
    const targetBlocked = horizontalBlocked(
      { x: midX, y: rotTarget.y },
      { x: rotTarget.x, y: rotTarget.y },
      rotObstacles,
    )
    if (sourceBlocked || targetBlocked) {
      return parsePathPoints(detourAroundRects(rotSource, rotTarget, midX, x1, x2, rotObstacles))
    }
    return [
      { x: rotSource.x, y: rotSource.y },
      { x: midX, y: rotSource.y },
      { x: midX, y: rotTarget.y },
      { x: rotTarget.x, y: rotTarget.y },
    ]
  }

  const candidateXs = new Set<number>([ideal])
  for (const rect of rotObstacles) {
    candidateXs.add(rect.x - DETOUR_MARGIN)
    candidateXs.add(rect.x + rect.width + DETOUR_MARGIN)
  }
  const usable = [...candidateXs]
    .filter((x) => x > Math.min(x1, x2) && x < Math.max(x1, x2))
    .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))
  const laneSpread: number[] = []
  for (const x of usable.slice(0, 4)) {
    laneSpread.push(x, x - LANE_GAP, x + LANE_GAP, x - 2 * LANE_GAP, x + 2 * LANE_GAP)
  }
  if (usable.length === 0) {
    const fallbackX =
      rotSource.direction === 1
        ? Math.max(x1, x2) + DETOUR_MARGIN
        : Math.min(x1, x2) - DETOUR_MARGIN
    laneSpread.push(
      fallbackX,
      fallbackX - LANE_GAP,
      fallbackX + LANE_GAP,
      fallbackX - 2 * LANE_GAP,
      fallbackX + 2 * LANE_GAP,
    )
  }

  const unrot = (points: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> =>
    points.map((p) => ({ x: p.y, y: p.x }))
  const anchorReal = (rot: AnchorPoint): AnchorPoint => ({
    x: rot.y,
    y: rot.x,
    direction: rot.direction,
    axis: 'v',
  })

  const results: Array<{ candidate: RoutedCandidate; ideal: number }> = []
  const seen = new Set<string>()
  for (const midX of laneSpread) {
    const key = midX.toFixed(1)
    if (seen.has(key)) continue
    seen.add(key)
    const realPoints = unrot(buildRot(midX))
    if (realObstacles.some((rect) => polylineHitsRect(realPoints, rect))) continue
    results.push({
      candidate: {
        points: realPoints,
        source: anchorReal(rotSource),
        target: anchorReal(rotTarget),
      },
      ideal: Math.abs(midX - ideal),
    })
  }
  if (results.length === 0) {
    results.push({
      candidate: {
        points: unrot(buildRot(ideal)),
        source: { ...fallbackSource, axis: 'v' },
        target: { ...fallbackTarget, axis: 'v' },
      },
      ideal: 0,
    })
  }
  return results.sort((a, b) => a.ideal - b.ideal)
}

export function routeAllEdges(
  view: RelationalProjection,
  lanes?: Map<string, number>,
  orders?: Map<string, EdgeOrder>,
): Map<string, GlobalRouteEntry> {
  const effectiveOrders = orders ?? computeEdgeOrders(view)
  const ctx = createRouteContext(view)
  const edgeIds: string[] = []
  const candidates = new Map<string, Array<{ candidate: RoutedCandidate; ideal: number }>>()
  for (const edge of view.edges) {
    const list = candidatesForEdge(
      edge,
      lanes?.get(edge.id) ?? 0,
      effectiveOrders.get(edge.id),
      ctx,
    )
    if (list.length === 0) continue
    edgeIds.push(edge.id)
    candidates.set(edge.id, list)
  }

  const chosen = new Map<string, RoutedCandidate>()
  for (const id of edgeIds) {
    const best = candidates.get(id)?.[0]
    if (best !== undefined) chosen.set(id, best.candidate)
  }

  const segmentsOf = new Map<string, Segment[]>()
  const refresh = (id: string): void => {
    segmentsOf.set(id, polylineSegments(chosen.get(id)?.points ?? []))
  }
  for (const id of edgeIds) refresh(id)

  const conflictsWithOthers = (id: string): number => {
    const self = segmentsOf.get(id) ?? []
    let count = 0
    for (const other of edgeIds) {
      if (other === id) continue
      count += polylineConflicts(self, segmentsOf.get(other) ?? [])
    }
    return count
  }

  for (let round = 0; round < 4; round += 1) {
    const troubled = [...edgeIds]
      .map((id) => ({ id, conflicts: conflictsWithOthers(id) }))
      .filter((item) => item.conflicts > 0)
      .sort((a, b) => b.conflicts - a.conflicts || (a.id < b.id ? -1 : 1))
    if (troubled.length === 0) break
    let improved = false
    for (const { id } of troubled) {
      const current = chosen.get(id)
      if (current === undefined) continue
      const before = conflictsWithOthers(id)
      const list = candidates.get(id) ?? []
      let bestCandidate = current
      let bestScore = before
      let bestLen = pathLength(current.points)
      for (const { candidate } of list) {
        chosen.set(id, candidate)
        refresh(id)
        const score = conflictsWithOthers(id)
        const len = pathLength(candidate.points)
        if (score < bestScore || (score === bestScore && len < bestLen)) {
          bestScore = score
          bestCandidate = candidate
          bestLen = len
          improved = true
        }
      }
      chosen.set(id, bestCandidate)
      refresh(id)
    }
    if (!improved) break
  }

  const result = new Map<string, GlobalRouteEntry>()
  for (const id of edgeIds) {
    const entry = chosen.get(id)
    if (entry === undefined) continue
    const path = entry.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')
    result.set(id, { path, source: entry.source, target: entry.target })
  }
  return result
}

function pathLength(points: Array<{ x: number; y: number }>): number {
  let total = 0
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]
    const b = points[i + 1]
    if (a === undefined || b === undefined) continue
    total += Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
  }
  return total
}

/** 测试/验收辅助：全图冲突总数（0 = 零交叉零重叠） */
export function totalConflicts(routes: Map<string, GlobalRouteEntry>): number {
  const ids = [...routes.keys()]
  const segments = new Map<string, Segment[]>()
  for (const id of ids) {
    segments.set(id, polylineSegments(parsePathPoints(routes.get(id)?.path ?? '')))
  }
  let count = 0
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      count += polylineConflicts(segments.get(ids[i] ?? '') ?? [], segments.get(ids[j] ?? '') ?? [])
    }
  }
  return count
}
