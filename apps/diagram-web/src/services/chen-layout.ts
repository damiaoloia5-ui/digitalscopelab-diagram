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

  // 1) 实体 + 关系（作为节点）二部图 → ELK
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK({
    defaultLayoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': document.settings.chen.direction,
      'elk.spacing.nodeNode': '150',
      'elk.layered.spacing.nodeNodeBetweenLayers': '260',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    },
  })

  const entityWidth = (entity: ChenEntity) => measureEntityWidth(entity)
  const graphInput = {
    id: 'chen-root',
    children: [
      ...graph.entities.map((entity) => ({
        id: entity.id,
        width: Math.max(entityWidth(entity), 170),
        height: 60,
      })),
      ...graph.relationships.map((relationship) => ({
        id: relationship.id,
        width: 190,
        height: 100,
      })),
    ],
    edges: graph.relationships.map((relationship) => ({
      id: `layout-${relationship.id}`,
      sources: [relationship.source.entityId],
      targets: [relationship.target.entityId],
    })),
  }

  const layout = await elk.layout(graphInput)
  for (const child of layout.children ?? []) {
    if (child.x === undefined || child.y === undefined) continue
    positions[child.id] = { x: child.x, y: child.y }
  }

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

  return { positions }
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
