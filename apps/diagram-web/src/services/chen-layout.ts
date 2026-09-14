import {
  projectChen,
  type ChenAttribute,
  type ChenEntity,
  type ChenGraph,
  type ChenRelationship,
  type DiagramDocumentV2,
} from '@digitalscopelab/diagram-core'

/**
 * Chen 自动布局（R7）：实体/关系菱形/属性椭圆的分层 + 环绕布局。
 *
 * 策略（混合算法，性能优先——结果质量重于完全自研）：
 * 1. 实体层：ELK layered（复用懒加载）对「实体+关系」二部图布局（关系作为节点参与分层）；
 * 2. 关系菱形：置于其连接实体的几何中点；
 * 3. 属性椭圆：环绕 owner（实体或关系）按极角均匀分布（半径按属性数自适应），
 *    与连接线正交，避免与实体/菱形重叠（扇区避让）；
 * 4. 全部输出写回 views.chen.positions（命令栈可撤销）。
 */

const ATTR_BASE_RADIUS = 130
const ATTR_RADIUS_STEP = 34
const ELLIPSE_RX = 78
const ELLIPSE_RY = 34

export interface ChenLayoutResult {
  positions: Record<string, { x: number; y: number }>
}

export async function computeChenLayout(document: DiagramDocumentV2): Promise<ChenLayoutResult> {
  const graph = projectChenForLayout(document)
  const positions: Record<string, { x: number; y: number }> = {}

  // 1) 实体 + 关系（作为节点）incidence 二部图 → ELK
  // D09 修正：边必须 entity→relationship→entity（关系是中间节点）。
  // 旧实现 entity→entity 直连使关系节点在 ELK 中孤立，布局断开。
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

  const entityWidth = (entity: ChenEntity) => measureEntityWidth(entity)
  const nodeSizes = new Map<string, { width: number; height: number }>()
  const graphInput = {
    id: 'chen-root',
    children: [
      ...graph.entities.map((entity) => {
        const size = { width: Math.max(entityWidth(entity), 170), height: 60 }
        nodeSizes.set(entity.id, size)
        return { id: entity.id, ...size }
      }),
      ...graph.relationships.map((relationship) => {
        const size = { width: 200, height: 112 }
        nodeSizes.set(relationship.id, size)
        return { id: relationship.id, ...size }
      }),
    ],
    edges: graph.relationships.flatMap((relationship) => [
      {
        id: `layout-src-${relationship.id}`,
        sources: [relationship.source.entityId],
        targets: [relationship.id],
      },
      {
        id: `layout-tgt-${relationship.id}`,
        sources: [relationship.id],
        targets: [relationship.target.entityId],
      },
    ]),
  }

  const layout = await elk.layout(graphInput)
  // D09 修正：ELK 输出 top-left；Chen 视图契约是形状中心（ChenCanvas/chenBounds 均按中心消费）
  for (const child of layout.children ?? []) {
    if (child.x === undefined || child.y === undefined) continue
    const size = nodeSizes.get(child.id) ?? { width: 160, height: 60 }
    positions[child.id] = { x: child.x + size.width / 2, y: child.y + size.height / 2 }
  }

  placeRelationsAndAttributes(graph, positions)
  return { positions }
}

/**
 * 确定性回退布局（ELK 懒加载/布局失败时使用）：实体网格 + 关系中点 + 属性环绕。
 * 纯本地计算，无任何异步依赖；质量低于 ELK 但保证「切换 Chen 可用」。
 */
export function computeChenFallbackLayout(document: DiagramDocumentV2): ChenLayoutResult {
  const graph = projectChenForLayout(document)
  const positions: Record<string, { x: number; y: number }> = {}
  const columns = Math.max(1, Math.ceil(Math.sqrt(graph.entities.length)))
  const tb = document.settings.chen.direction === 'TB'
  const spacingX = tb ? 460 : 520
  const spacingY = tb ? 520 : 460
  graph.entities.forEach((entity, index) => {
    positions[entity.id] = {
      x: ((index % columns) + 0.5) * spacingX,
      y: (Math.floor(index / columns) + 0.5) * spacingY,
    }
  })
  placeRelationsAndAttributes(graph, positions)
  return { positions }
}

/** 关系菱形取实体连线中点 + 属性椭圆按 owner 极角环绕（ELK 与回退布局共用） */
function placeRelationsAndAttributes(
  graph: ChenGraph,
  positions: Record<string, { x: number; y: number }>,
): void {
  // 2) 关系菱形放中点（ELK 已给位置时遵循；缺省回退中点）
  for (const relationship of graph.relationships) {
    const sourcePos = positions[relationship.source.entityId]
    const targetPos = positions[relationship.target.entityId]
    if (positions[relationship.id] !== undefined) continue
    if (sourcePos !== undefined && targetPos !== undefined) {
      positions[relationship.id] = {
        x: (sourcePos.x + targetPos.x) / 2,
        y: (sourcePos.y + targetPos.y) / 2,
      }
    }
  }

  // 3) 属性环绕 owner
  const owners = new Map<string, { x: number; y: number }>()
  for (const entity of graph.entities) {
    const position = positions[entity.id]
    if (position) owners.set(entity.id, position)
  }
  for (const relationship of graph.relationships) {
    const position = positions[relationship.id]
    if (position) owners.set(relationship.id, position)
  }

  const attributesByOwner = new Map<string, ChenAttribute[]>()
  for (const attribute of graph.attributes) {
    const list = attributesByOwner.get(attribute.ownerElementId) ?? []
    list.push(attribute)
    attributesByOwner.set(attribute.ownerElementId, list)
  }

  const occupied: Array<{ x: number; y: number; rx: number; ry: number }> = []
  for (const [ownerId, position] of owners) {
    occupied.push({
      x: position.x,
      y: position.y,
      rx: ownerId.startsWith('chen-relation-') ? 100 : 85,
      ry: ownerId.startsWith('chen-relation-') ? 52 : 30,
    })
  }

  for (const [ownerId, attributes] of attributesByOwner) {
    const owner = owners.get(ownerId)
    if (owner === undefined) continue
    const radius = ATTR_BASE_RADIUS + attributes.length * 8
    attributes.forEach((attribute, index) => {
      const angle = (index / attributes.length) * Math.PI * 2 - Math.PI / 2
      let x = owner.x + Math.cos(angle) * (radius + ELLIPSE_RX)
      let y = owner.y + Math.sin(angle) * (radius * 0.72 + ELLIPSE_RY)
      // 与已占元素重叠时外扩
      let guard = 0
      while (guard < 24 && overlapsAny({ x, y }, occupied)) {
        x = owner.x + Math.cos(angle) * (radius + ELLIPSE_RX + (guard + 1) * ATTR_RADIUS_STEP)
        y = owner.y + Math.sin(angle) * (radius * 0.72 + ELLIPSE_RY + (guard + 1) * 26)
        guard += 1
      }
      positions[attribute.id] = { x, y }
      occupied.push({ x, y, rx: ELLIPSE_RX, ry: ELLIPSE_RY })
    })
  }
}

function overlapsAny(
  point: { x: number; y: number },
  occupied: Array<{ x: number; y: number; rx: number; ry: number }>,
): boolean {
  return occupied.some(
    (rect) =>
      Math.abs(point.x - rect.x) < rect.rx + ELLIPSE_RX &&
      Math.abs(point.y - rect.y) < rect.ry + ELLIPSE_RY,
  )
}

function measureEntityWidth(entity: ChenEntity): number {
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
