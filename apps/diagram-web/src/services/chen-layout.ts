import {
  projectChen,
  type ChenAttribute,
  type ChenEntity,
  type ChenGraph,
  type ChenRelationship,
  type DiagramDocumentV2,
} from '@digitalscopelab/diagram-core'

import type { ElkNode } from 'elkjs'

/**
 * Chen 自动布局（R7 + V0.14 DEFERRED #2 布局增强）。
 *
 * 策略（混合算法，性能优先——结果质量重于完全自研）：
 * 1. 连通分量分块：非连通子图各自独立布局（分量内 ELK 分层 / 网格回退），
 *    再按 shelf 装箱整体排布——消除「大空白岛」，分量互不重叠；
 * 2. 实体层：ELK layered（复用懒加载）对「实体+关系」二部图布局（关系作为节点参与分层）；
 * 3. 边排序（关系-实体连边）：关系菱形取端点连线中点，同对/重叠菱形按确定性垂直
 *    扇出展开（处理顺序按 id 稳定排序——同输入同输出，交叉与重叠减少）；
 * 4. 属性压缩：多环紧凑环绕（内环容量按轨道周长估算，溢出进外环；环半径步进恒定），
 *    复合属性子属性挂父属性小环；大量属性时足迹显著小于单环外扩；
 * 5. 全部输出写回 views.chen.positions（命令栈可撤销）。
 *
 * 全流程无随机源（Math.random/Date 禁用），输入相同输出相同。
 */

const ATTR_RING_BASE_RADIUS = 116
const ATTR_RING_STEP = 112
/** 同环相邻椭圆的最小切向间隙 */
const ATTR_RING_MIN_GAP = 24
const ELLIPSE_RX = 78
const ELLIPSE_RY = 34
/** 复合属性子属性环绕父属性的小环半径 */
const COMPOSITE_CHILD_RADIUS = 74
/** 属性/菱形避让外扩的兜底步长 */
const AVOID_STEP = 34
const AVOID_GUARD = 24

/** 菱形碰撞半径（含边距） */
const DIAMOND_COLLIDE_RX = 104
const DIAMOND_COLLIDE_RY = 60
/** 重叠菱形的垂直扇出步长 */
const DIAMOND_FAN_STEP = 46
/** 实体碰撞半径（含边距） */
const ENTITY_COLLIDE_RX = 95
const ENTITY_COLLIDE_RY = 40

/** 分量装箱的行列间距（分量 bounds 已含属性外扩） */
const COMPONENT_GAP_X = 64
const COMPONENT_GAP_Y = 72
/** 分量 bounds 的属性外扩余量（标签/误差） */
const COMPONENT_INFLATE_MARGIN = 28

export interface ChenLayoutResult {
  positions: Record<string, { x: number; y: number }>
}

/* ---------------- 连通分量（纯函数） ---------------- */

export interface ChenComponent {
  /** 分量内实体 id（稳定排序） */
  entityIds: string[]
  /** 属于该分量的关系 id（自环关系跟随其实体） */
  relationshipIds: string[]
}

/**
 * 实体-关系关联图的连通分量：关系把两端实体并入同一分量；
 * 分量按「实体数降序、首实体 id 升序」稳定排序（同输入同输出）。
 */
export function chenComponents(graph: ChenGraph): ChenComponent[] {
  const adjacency = new Map<string, Set<string>>()
  for (const entity of graph.entities) adjacency.set(entity.id, new Set())
  for (const relationship of graph.relationships) {
    const source = adjacency.get(relationship.source.entityId)
    const target = adjacency.get(relationship.target.entityId)
    if (source !== undefined) source.add(relationship.target.entityId)
    if (target !== undefined && target !== source) target.add(relationship.source.entityId)
  }

  const visited = new Set<string>()
  const components: ChenComponent[] = []
  for (const entity of graph.entities) {
    if (visited.has(entity.id)) continue
    const entityIds: string[] = []
    const queue = [entity.id]
    visited.add(entity.id)
    while (queue.length > 0) {
      const current = queue.shift() as string
      entityIds.push(current)
      for (const neighbor of adjacency.get(current) ?? []) {
        if (visited.has(neighbor)) continue
        visited.add(neighbor)
        queue.push(neighbor)
      }
    }
    const memberSet = new Set(entityIds)
    components.push({
      entityIds: entityIds.sort(),
      relationshipIds: graph.relationships
        .filter(
          (relationship) =>
            memberSet.has(relationship.source.entityId) &&
            memberSet.has(relationship.target.entityId),
        )
        .map((relationship) => relationship.id)
        .sort(),
    })
  }
  components.sort(
    (a, b) => b.entityIds.length - a.entityIds.length || compareId(a.entityIds[0], b.entityIds[0]),
  )
  return components
}

/* ---------------- 分量装箱（纯函数） ---------------- */

export interface BlockSize {
  width: number
  height: number
}

export interface BlockOffset {
  x: number
  y: number
}

/**
 * shelf 装箱：按输入顺序从左到右排成行，行宽超过预算即换行；
 * 行高取行内最大高度，行间距 gapY。确定性（无最优搜索）。
 */
export function packBlocks(
  sizes: BlockSize[],
  gapX: number,
  gapY: number,
  maxRowWidth: number,
): BlockOffset[] {
  const offsets: BlockOffset[] = []
  let cursorX = 0
  let rowHeight = 0
  let cursorY = 0
  for (const size of sizes) {
    if (cursorX > 0 && cursorX + size.width > maxRowWidth) {
      // 换行：行高推进，x 归零
      cursorY += rowHeight + gapY
      cursorX = 0
      rowHeight = 0
    }
    offsets.push({ x: cursorX, y: cursorY })
    cursorX += size.width + gapX
    rowHeight = Math.max(rowHeight, size.height)
  }
  return offsets
}

/** 行宽预算：按总面积开方（正方化），夹在 [900, 2400] */
function rowBudget(sizes: BlockSize[]): number {
  const area = sizes.reduce((sum, size) => sum + size.width * size.height, 0)
  return Math.min(2400, Math.max(900, Math.sqrt(area) * 1.6))
}

/* ---------------- 主布局 ---------------- */

export async function computeChenLayout(document: DiagramDocumentV2): Promise<ChenLayoutResult> {
  const graph = projectChenForLayout(document)
  const positions: Record<string, { x: number; y: number }> = {}

  // 1) 每个连通分量独立 ELK 布局（分量内二部图），再 shelf 装箱拼合
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  // D09 修正：ELK 方向枚举是 RIGHT/DOWN，不是 LR/TB（旧值使方向参数失效）
  const direction = document.settings.chen.direction === 'TB' ? 'DOWN' : 'RIGHT'
  const elk = new ELK({
    defaultLayoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.spacing.nodeNode': '150',
      'elk.layered.spacing.nodeNodeBetweenLayers': '260',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    },
  })

  const components = chenComponents(graph)
  const blocks: Array<{
    local: Record<string, { x: number; y: number }>
    bounds: BlockSize & { minX: number; minY: number }
  }> = []
  for (const component of components) {
    const local = await layoutComponentWithElk(graph, component, elk)
    fillRelationshipDiamonds(graph, component, local)
    blocks.push({ local, bounds: componentBounds(graph, component, local) })
  }

  const packed = packBlocks(
    blocks.map((block) => block.bounds),
    COMPONENT_GAP_X,
    COMPONENT_GAP_Y,
    rowBudget(blocks.map((block) => block.bounds)),
  )
  blocks.forEach((block, index) => {
    const offset = packed[index] as BlockOffset
    for (const [id, position] of Object.entries(block.local)) {
      positions[id] = {
        x: position.x - block.bounds.minX + offset.x,
        y: position.y - block.bounds.minY + offset.y,
      }
    }
  })

  placeAllAttributes(graph, positions)
  return { positions }
}

/** elkjs 实例的最小面（与懒加载的 elk.bundled.js 同源；layout 签名取自 elkjs 类型） */
interface ElkInstanceLike {
  layout: (node: ElkNode) => Promise<ElkNode>
}

/** 分量内 ELK 布局：实体+关系（作为节点）incidence 二部图（D09：entity→rel→entity） */
async function layoutComponentWithElk(
  graph: ChenGraph,
  component: ChenComponent,
  elk: ElkInstanceLike,
): Promise<Record<string, { x: number; y: number }>> {
  if (component.entityIds.length === 0) return {}
  const entityById = new Map(graph.entities.map((entity) => [entity.id, entity]))
  const relationshipById = new Map(
    graph.relationships.map((relationship) => [relationship.id, relationship]),
  )
  const positions: Record<string, { x: number; y: number }> = {}

  const nodeSizes = new Map<string, { width: number; height: number }>()
  const children = [
    ...component.entityIds.map((entityId) => {
      const entity = entityById.get(entityId)
      const size = { width: Math.max(measureEntityWidth(entity), 170), height: 60 }
      nodeSizes.set(entityId, size)
      return { id: entityId, ...size }
    }),
    ...component.relationshipIds.map((relationshipId) => {
      const size = { width: 200, height: 112 }
      nodeSizes.set(relationshipId, size)
      return { id: relationshipId, ...size }
    }),
  ]
  const edges = component.relationshipIds.flatMap((relationshipId) => {
    const relationship = relationshipById.get(relationshipId)
    if (relationship === undefined) return []
    return [
      {
        id: `layout-src-${relationshipId}`,
        sources: [relationship.source.entityId],
        targets: [relationshipId],
      },
      {
        id: `layout-tgt-${relationshipId}`,
        sources: [relationshipId],
        targets: [relationship.target.entityId],
      },
    ]
  })

  if (edges.length > 0) {
    const layout = await elk.layout({ id: 'chen-root', children, edges } satisfies ElkNode)
    for (const child of layout.children ?? []) {
      if (child.x === undefined || child.y === undefined) continue
      const size = nodeSizes.get(child.id) ?? { width: 160, height: 60 }
      // D09 修正：ELK 输出 top-left；Chen 视图契约是形状中心
      positions[child.id] = { x: child.x + size.width / 2, y: child.y + size.height / 2 }
    }
  }
  // ELK 未覆盖（空边分量/输出缺位）：网格兜底
  component.entityIds.forEach((entityId, index) => {
    if (positions[entityId] === undefined) {
      positions[entityId] = { x: (index % 3) * 460, y: Math.floor(index / 3) * 420 }
    }
  })
  return positions
}

/**
 * 确定性回退布局（ELK 懒加载/布局失败时使用）：连通分量分块 + 实体网格 + 菱形中点。
 * 纯本地计算，无任何异步依赖；质量低于 ELK 但保证「切换 Chen 可用」。
 */
export function computeChenFallbackLayout(document: DiagramDocumentV2): ChenLayoutResult {
  const graph = projectChenForLayout(document)
  const positions: Record<string, { x: number; y: number }> = {}
  const components = chenComponents(graph)
  const tb = document.settings.chen.direction === 'TB'
  const spacingX = tb ? 460 : 520
  const spacingY = tb ? 520 : 460

  const blocks: Array<{
    local: Record<string, { x: number; y: number }>
    bounds: BlockSize & { minX: number; minY: number }
  }> = []
  for (const component of components) {
    const local: Record<string, { x: number; y: number }> = {}
    const columns = Math.max(1, Math.ceil(Math.sqrt(component.entityIds.length)))
    component.entityIds.forEach((entityId, index) => {
      local[entityId] = {
        x: ((index % columns) + 0.5) * spacingX,
        y: (Math.floor(index / columns) + 0.5) * spacingY,
      }
    })
    fillRelationshipDiamonds(graph, component, local)
    blocks.push({ local, bounds: componentBounds(graph, component, local) })
  }

  const packed = packBlocks(
    blocks.map((block) => block.bounds),
    COMPONENT_GAP_X,
    COMPONENT_GAP_Y,
    rowBudget(blocks.map((block) => block.bounds)),
  )
  blocks.forEach((block, index) => {
    const offset = packed[index] as BlockOffset
    for (const [id, position] of Object.entries(block.local)) {
      positions[id] = {
        x: position.x - block.bounds.minX + offset.x,
        y: position.y - block.bounds.minY + offset.y,
      }
    }
  })

  placeAllAttributes(graph, positions)
  return { positions }
}

/* ---------------- 边排序：关系菱形（确定性中点 + 扇出避让） ---------------- */

interface Obstacle {
  x: number
  y: number
  rx: number
  ry: number
}

function ellipseOverlap(a: Obstacle, b: Obstacle): boolean {
  return Math.abs(a.x - b.x) < a.rx + b.rx && Math.abs(a.y - b.y) < a.ry + b.ry
}

function overlapsAny(
  point: { x: number; y: number },
  rx: number,
  ry: number,
  occupied: Obstacle[],
): boolean {
  return occupied.some((obstacle) => ellipseOverlap({ x: point.x, y: point.y, rx, ry }, obstacle))
}

/**
 * 补齐缺失的关系菱形位置（ELK 已给位置的保留）：
 * - 候选 = 两端实体连线中点（自环：实体正下方固定距离）；
 * - 与已放置菱形/实体重叠时沿端点连线垂直方向确定性扇出（0, +1, -1, +2… 步长 46px），
 *   处理顺序按关系 id 稳定排序——同输入同输出，同实体对/同区域菱形不堆叠。
 */
function fillRelationshipDiamonds(
  graph: ChenGraph,
  component: ChenComponent,
  positions: Record<string, { x: number; y: number }>,
): void {
  const relationshipById = new Map(
    graph.relationships.map((relationship) => [relationship.id, relationship]),
  )
  const occupied: Obstacle[] = []
  for (const entityId of component.entityIds) {
    const position = positions[entityId]
    if (position !== undefined)
      occupied.push({ x: position.x, y: position.y, rx: ENTITY_COLLIDE_RX, ry: ENTITY_COLLIDE_RY })
  }

  for (const relationshipId of component.relationshipIds) {
    const relationship = relationshipById.get(relationshipId)
    if (relationship === undefined) continue
    if (positions[relationshipId] !== undefined) {
      const placed = positions[relationshipId] as { x: number; y: number }
      occupied.push({ x: placed.x, y: placed.y, rx: DIAMOND_COLLIDE_RX, ry: DIAMOND_COLLIDE_RY })
      continue
    }
    const source = positions[relationship.source.entityId]
    const target = positions[relationship.target.entityId]
    if (source === undefined || target === undefined) continue

    let axisX: number
    let axisY: number
    let midX: number
    let midY: number
    if (relationship.source.entityId === relationship.target.entityId) {
      // 自环：中点退化为实体本身——固定放到实体正下方，避免菱形压实体
      axisX = 0
      axisY = 1
      midX = source.x
      midY = source.y + 150
    } else {
      axisX = target.x - source.x
      axisY = target.y - source.y
      midX = (source.x + target.x) / 2
      midY = (source.y + target.y) / 2
    }
    const length = Math.hypot(axisX, axisY) || 1
    const perpendicularX = -axisY / length
    const perpendicularY = axisX / length

    let accepted: { x: number; y: number } | null = null
    for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      const candidate = {
        x: midX + perpendicularX * step * DIAMOND_FAN_STEP,
        y: midY + perpendicularY * step * DIAMOND_FAN_STEP,
      }
      if (!overlapsAny(candidate, DIAMOND_COLLIDE_RX, DIAMOND_COLLIDE_RY, occupied)) {
        accepted = candidate
        break
      }
    }
    const placed = accepted ?? {
      x: midX + perpendicularX * 4 * DIAMOND_FAN_STEP,
      y: midY + perpendicularY * 4 * DIAMOND_FAN_STEP,
    }
    positions[relationshipId] = placed
    occupied.push({ x: placed.x, y: placed.y, rx: DIAMOND_COLLIDE_RX, ry: DIAMOND_COLLIDE_RY })
  }
}

/* ---------------- 属性压缩：多环紧凑环绕 ---------------- */

/** 中心轨道周长（Ramanujan 近似）：属性中心绕 owner 的轨道是 (R+rx, R*0.72+ry) 椭圆 */
function orbitPerimeter(radius: number): number {
  const a = radius + ELLIPSE_RX
  const b = radius * 0.72 + ELLIPSE_RY
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
}

/** 环容量：周长 /（椭圆宽 + 最小间隙），至少 3 */
function ringCapacity(radius: number): number {
  return Math.max(3, Math.floor(orbitPerimeter(radius) / (ELLIPSE_RX * 2 + ATTR_RING_MIN_GAP)))
}

/** 直属属性数 → 需要的环数与各环容量（确定性） */
function planRings(count: number): number[] {
  if (count === 0) return []
  const capacities: number[] = []
  let remaining = count
  let ringIndex = 0
  while (remaining > 0) {
    const capacity = ringCapacity(ATTR_RING_BASE_RADIUS + ringIndex * ATTR_RING_STEP)
    capacities.push(Math.min(capacity, remaining))
    remaining -= capacity
    ringIndex += 1
  }
  return capacities
}

/** 属性外扩上界（分量装箱时给 bounds 预留属性空间） */
function attributeExtent(attributeCount: number): { x: number; y: number } {
  const capacities = planRings(attributeCount)
  if (capacities.length === 0) return { x: 0, y: 0 }
  const maxRadius = ATTR_RING_BASE_RADIUS + (capacities.length - 1) * ATTR_RING_STEP
  return { x: maxRadius + ELLIPSE_RX, y: maxRadius * 0.72 + ELLIPSE_RY }
}

/** 全图属性放置（owner = 实体或关系菱形；复合子属性挂父属性小环） */
function placeAllAttributes(
  graph: ChenGraph,
  positions: Record<string, { x: number; y: number }>,
): void {
  const owners: Obstacle[] = []
  const ownerPosition = new Map<string, { x: number; y: number }>()
  for (const entity of graph.entities) {
    const position = positions[entity.id]
    if (position === undefined) continue
    ownerPosition.set(entity.id, position)
    owners.push({ x: position.x, y: position.y, rx: ENTITY_COLLIDE_RX, ry: ENTITY_COLLIDE_RY })
  }
  for (const relationship of graph.relationships) {
    const position = positions[relationship.id]
    if (position === undefined) continue
    ownerPosition.set(relationship.id, position)
    owners.push({ x: position.x, y: position.y, rx: DIAMOND_COLLIDE_RX, ry: DIAMOND_COLLIDE_RY })
  }

  const directByOwner = new Map<string, ChenAttribute[]>()
  const childrenByParent = new Map<string, ChenAttribute[]>()
  for (const attribute of graph.attributes) {
    if (attribute.compositeParentId !== undefined) {
      const list = childrenByParent.get(attribute.compositeParentId) ?? []
      list.push(attribute)
      childrenByParent.set(attribute.compositeParentId, list)
      continue
    }
    const list = directByOwner.get(attribute.ownerElementId) ?? []
    list.push(attribute)
    directByOwner.set(attribute.ownerElementId, list)
  }

  const occupied: Obstacle[] = [...owners]
  for (const ownerId of stableOwnerOrder(graph, ownerPosition)) {
    const owner = ownerPosition.get(ownerId)
    const attributes = (directByOwner.get(ownerId) ?? []).sort((a, b) => compareId(a.id, b.id))
    if (owner === undefined || attributes.length === 0) continue

    const capacities = planRings(attributes.length)
    let attributeIndex = 0
    capacities.forEach((count, ringIndex) => {
      const radius = ATTR_RING_BASE_RADIUS + ringIndex * ATTR_RING_STEP
      // 环间起始角错开，避免径向对齐重叠
      const startAngle = -Math.PI / 2 + ringIndex * 0.55
      for (let inRing = 0; inRing < count; inRing += 1) {
        const attribute = attributes[attributeIndex]
        attributeIndex += 1
        if (attribute === undefined) continue
        const angle = startAngle + (inRing / count) * Math.PI * 2
        const point = {
          x: owner.x + Math.cos(angle) * (radius + ELLIPSE_RX),
          y: owner.y + Math.sin(angle) * (radius * 0.72 + ELLIPSE_RY),
        }
        pushOutFromObstacles(owner, point, occupied)
        positions[attribute.id] = { x: point.x, y: point.y }
        occupied.push({ x: point.x, y: point.y, rx: ELLIPSE_RX, ry: ELLIPSE_RY })

        // 复合子属性：环绕父属性小环
        const children = (childrenByParent.get(attribute.id) ?? []).sort((a, b) =>
          compareId(a.id, b.id),
        )
        children.forEach((child, childIndex) => {
          const childAngle = (childIndex / children.length) * Math.PI * 2 - Math.PI / 2
          const childPoint = {
            x: point.x + Math.cos(childAngle) * (COMPOSITE_CHILD_RADIUS + ELLIPSE_RX),
            y: point.y + Math.sin(childAngle) * (COMPOSITE_CHILD_RADIUS * 0.72 + ELLIPSE_RY),
          }
          pushOutFromObstacles(point, childPoint, occupied)
          positions[child.id] = { x: childPoint.x, y: childPoint.y }
          occupied.push({ x: childPoint.x, y: childPoint.y, rx: ELLIPSE_RX, ry: ELLIPSE_RY })
        })
      }
    })
  }
}

/** owner 处理顺序稳定：实体（图序）+ 关系（id 序） */
function stableOwnerOrder(
  graph: ChenGraph,
  ownerPosition: Map<string, { x: number; y: number }>,
): string[] {
  return [
    ...graph.entities.map((entity) => entity.id),
    ...graph.relationships.map((relationship) => relationship.id).sort(compareId),
  ].filter((id) => ownerPosition.has(id))
}

/** 与障碍重叠时沿 owner→point 射线外扩（确定性，最多 24 步） */
function pushOutFromObstacles(
  owner: { x: number; y: number },
  point: { x: number; y: number },
  occupied: Obstacle[],
): void {
  const directionX = point.x - owner.x
  const directionY = point.y - owner.y
  const length = Math.hypot(directionX, directionY) || 1
  const unitX = directionX / length
  const unitY = directionY / length
  let guard = 0
  while (guard < AVOID_GUARD && overlapsAny(point, ELLIPSE_RX, ELLIPSE_RY, occupied)) {
    point.x += unitX * AVOID_STEP
    point.y += unitY * AVOID_STEP
    guard += 1
  }
}

/* ---------------- 分量边界（装箱用，含属性外扩预留） ---------------- */

function componentBounds(
  graph: ChenGraph,
  component: ChenComponent,
  positions: Record<string, { x: number; y: number }>,
): BlockSize & { minX: number; minY: number } {
  const relationshipById = new Map(
    graph.relationships.map((relationship) => [relationship.id, relationship]),
  )
  const directCounts = new Map<string, number>()
  for (const attribute of graph.attributes) {
    if (attribute.compositeParentId !== undefined) continue
    directCounts.set(
      attribute.ownerElementId,
      (directCounts.get(attribute.ownerElementId) ?? 0) + 1,
    )
  }

  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  const consider = (x: number, y: number, extentX: number, extentY: number): void => {
    minX = Math.min(minX, x - extentX)
    minY = Math.min(minY, y - extentY)
    maxX = Math.max(maxX, x + extentX)
    maxY = Math.max(maxY, y + extentY)
  }
  for (const entityId of component.entityIds) {
    const position = positions[entityId]
    if (position === undefined) continue
    const extent = attributeExtent(directCounts.get(entityId) ?? 0)
    consider(
      position.x,
      position.y,
      Math.max(ENTITY_COLLIDE_RX, extent.x) + COMPONENT_INFLATE_MARGIN,
      Math.max(ENTITY_COLLIDE_RY, extent.y) + COMPONENT_INFLATE_MARGIN,
    )
  }
  for (const relationshipId of component.relationshipIds) {
    const position = positions[relationshipId]
    if (position === undefined) continue
    const relationship = relationshipById.get(relationshipId)
    // 折叠关系的属性挂在 chen-relation-* 上；普通关系无属性
    const extent = attributeExtent(directCounts.get(relationshipId) ?? 0)
    const isDiamond = relationship !== undefined || relationshipId.startsWith('chen-relation-')
    const baseRx = isDiamond ? DIAMOND_COLLIDE_RX : ENTITY_COLLIDE_RX
    const baseRy = isDiamond ? DIAMOND_COLLIDE_RY : ENTITY_COLLIDE_RY
    consider(
      position.x,
      position.y,
      Math.max(baseRx, extent.x) + COMPONENT_INFLATE_MARGIN,
      Math.max(baseRy, extent.y) + COMPONENT_INFLATE_MARGIN,
    )
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, width: 0, height: 0 }
  return { minX, minY, width: maxX - minX, height: maxY - minY }
}

function compareId(a: string | undefined, b: string | undefined): number {
  return (a ?? '').localeCompare(b ?? '')
}

function measureEntityWidth(entity: ChenEntity | undefined): number {
  if (entity === undefined) return 170
  return Math.max(120, Math.min(240, entity.name.length * 22 + 60))
}

function projectChenForLayout(document: DiagramDocumentV2): ChenGraph {
  return projectChen(document)
}

export function chenBounds(graph: ChenGraph, positions: Record<string, { x: number; y: number }>) {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  const consider = (x: number, y: number, rx: number, ry: number) => {
    minX = Math.min(minX, x - rx)
    minY = Math.min(minY, y - ry)
    maxX = Math.max(maxX, x + rx)
    maxY = Math.max(maxY, y + ry)
  }
  for (const entity of graph.entities) {
    const position = positions[entity.id]
    if (position) consider(position.x, position.y, 110, 40)
  }
  for (const relationship of graph.relationships) {
    const position = positions[relationship.id]
    if (position) consider(position.x, position.y, 80, 46)
  }
  for (const attribute of graph.attributes) {
    const position = positions[attribute.id]
    if (position) consider(position.x, position.y, ELLIPSE_RX + 8, ELLIPSE_RY + 8)
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, width: 200, height: 200 }
  return { minX, minY, width: maxX - minX, height: maxY - minY }
}

export type { ChenEntity, ChenRelationship, ChenAttribute, ChenGraph }
