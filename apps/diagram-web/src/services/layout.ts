import type { Point, RelationalProjection } from '@digitalscopelab/diagram-core'

import { measureEntityNode } from '../components/er/measure'

/**
 * 自动布局（elkjs，仅用户触发布局时动态加载——客户端优先，ADR 决策 007）。
 *
 * ELK layered 负责节点分层定位；字段级连线锚定仍由 edge-routing 渲染。
 * 服务保持纯 TS（无 Vue 依赖），便于单测与未来服务端复用。
 *
 * ER-ZERO-CROSSING 加固：
 * - 布局边按节点对去重（同一对表的多条 FK 只参与一次分层——消除
 *   ELK 对平行边的重复路由导致的线线重叠）；
 * - 直线友好节点摆放（BRANDES_KOEPF）+ 更大间距；
 * - enforceNodeSeparation 兜底后处理：以实测节点尺寸做行列扫描，
 *   保证任意两节点矩形（含间距余量）永不重叠。
 */
export type LayoutDirection = 'LR' | 'TB'

export interface LayoutResult {
  positions: Map<string, Point>
}

const NODE_SPACING = 80
const EDGE_SPACING = 45
const PADDING = 40
/** 分离后处理的最小节点间距（短边） */
const SEPARATION_GAP = 28

export async function computeLayout(
  view: RelationalProjection,
  direction: LayoutDirection,
): Promise<LayoutResult> {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  const elk = new ELK({
    defaultLayoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.spacing.nodeNode': String(NODE_SPACING),
      'elk.spacing.edgeEdge': `[${EDGE_SPACING}]`,
      'elk.spacing.edgeNode': `[${EDGE_SPACING}]`,
      'elk.layered.spacing.nodeNodeBetweenLayers': String(NODE_SPACING + 40),
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.nodePlacement.favorStraightEdges': 'true',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
    },
  })

  // 布局边：反向（被引用表 → 外键表，父表在左/上）+ 按节点对去重
  const seenPairs = new Set<string>()
  const layoutEdges: Array<{ id: string; sources: string[]; targets: string[] }> = []
  view.edges.forEach((edge, index) => {
    const pair = [edge.target.nodeId, edge.source.nodeId].sort().join('::')
    if (seenPairs.has(pair)) return
    seenPairs.add(pair)
    layoutEdges.push({
      id: edge.id || `edge-${index}`,
      sources: [edge.target.nodeId],
      targets: [edge.source.nodeId],
    })
  })

  const graph = {
    id: 'root',
    layoutOptions: { 'elk.padding': `[${PADDING},${PADDING},${PADDING},${PADDING}]` },
    children: view.nodes.map((node) => {
      const metrics = measureEntityNode(node)
      return { id: node.id, width: metrics.width, height: metrics.height }
    }),
    edges: layoutEdges,
  }

  const result = await elk.layout(graph)

  const sizes = new Map<string, { width: number; height: number }>()
  for (const node of view.nodes) {
    const metrics = measureEntityNode(node)
    sizes.set(node.id, { width: metrics.width, height: metrics.height })
  }
  const positions = new Map<string, Point>()
  for (const child of result.children ?? []) {
    if (child.x === undefined || child.y === undefined) continue
    positions.set(child.id, { x: child.x, y: child.y })
  }
  return { positions: enforceNodeSeparation(positions, sizes) }
}

/**
 * 节点分离后处理（确定性）：任意两节点矩形（含 SEPARATION_GAP 余量）
 * 不重叠。轴向扫描：x 投影重叠的对沿 y 推开、y 投影重叠的沿 x 推开，
 * 至收敛（ELK 结果通常已满足，此处为零重叠兜底保证）。
 */
export function enforceNodeSeparation(
  positions: Map<string, Point>,
  sizes: Map<string, { width: number; height: number }>,
  gap = SEPARATION_GAP,
): Map<string, Point> {
  const result = new Map(positions)
  const ids = [...result.keys()].sort()

  const rectOf = (id: string) => {
    const position = result.get(id)
    const size = sizes.get(id) ?? { width: 0, height: 0 }
    if (position === undefined) return null
    return {
      x: position.x - gap / 2,
      y: position.y - gap / 2,
      width: (size.width ?? 0) + gap,
      height: (size.height ?? 0) + gap,
    }
  }

  const overlaps = (
    a: { x: number; y: number; width: number; height: number },
    b: { x: number; y: number; width: number; height: number },
  ) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

  for (let iteration = 0; iteration < 24; iteration += 1) {
    let moved = false
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const aId = ids[i]
        const bId = ids[j]
        if (aId === undefined || bId === undefined) continue
        const ra = rectOf(aId)
        const rb = rectOf(bId)
        if (ra === null || rb === null || !overlaps(ra, rb)) continue

        const a = result.get(aId)
        const b = result.get(bId)
        if (a === undefined || b === undefined) continue
        const sa = sizes.get(aId) ?? { width: 0, height: 0 }
        const sb = sizes.get(bId) ?? { width: 0, height: 0 }

        const xOverlap = Math.min(a.x + sa.width, b.x + sb.width) - Math.max(a.x, b.x)
        const yOverlap = Math.min(a.y + sa.height, b.y + sb.height) - Math.max(a.y, b.y)
        if (xOverlap <= 0 || yOverlap <= 0) continue

        if (xOverlap <= yOverlap) {
          // 沿 x 推开：左者更左
          const push = xOverlap + gap
          if (a.x <= b.x) {
            result.set(aId, { x: a.x - push / 2, y: a.y })
            result.set(bId, { x: b.x + push / 2, y: b.y })
          } else {
            result.set(aId, { x: a.x + push / 2, y: a.y })
            result.set(bId, { x: b.x - push / 2, y: b.y })
          }
        } else {
          const push = yOverlap + gap
          if (a.y <= b.y) {
            result.set(aId, { x: a.x, y: a.y - push / 2 })
            result.set(bId, { x: b.x, y: b.y + push / 2 })
          } else {
            result.set(aId, { x: a.x, y: a.y + push / 2 })
            result.set(bId, { x: b.x, y: b.y - push / 2 })
          }
        }
        moved = true
      }
    }
    if (!moved) break
  }
  return result
}
