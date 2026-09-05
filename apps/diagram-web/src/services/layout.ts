import type { DiagramDocument, Point } from '@digitalscopelab/diagram-core'

import { measureEntityNode } from '../components/er/measure'

/**
 * 自动布局（elkjs，仅用户触发布局时动态加载——客户端优先，ADR 决策 007）。
 *
 * ELK layered 负责节点分层定位；字段级连线锚定仍由 edge-routing 渲染。
 * 服务保持纯 TS（无 Vue 依赖），便于单测与未来服务端复用。
 */

export type LayoutDirection = 'LR' | 'TB'

export interface LayoutResult {
  positions: Map<string, Point>
}

const NODE_SPACING = 70
const EDGE_SPACING = 40
const PADDING = 40

export async function computeLayout(
  document: DiagramDocument,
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
      'elk.layered.spacing.nodeNodeBetweenLayers': String(NODE_SPACING + 30),
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    },
  })

  const graph = {
    id: 'root',
    layoutOptions: { 'elk.padding': `[${PADDING},${PADDING},${PADDING},${PADDING}]` },
    children: document.nodes.map((node) => {
      const metrics = measureEntityNode(node)
      return { id: node.id, width: metrics.width, height: metrics.height }
    }),
    // 布局边取反向（被引用表 → 外键表）：分层后父表在左/上，符合 ER 图阅读习惯
    edges: document.edges.map((edge, index) => ({
      id: edge.id || `edge-${index}`,
      sources: [edge.target.nodeId],
      targets: [edge.source.nodeId],
    })),
  }

  const result = await elk.layout(graph)

  const positions = new Map<string, Point>()
  for (const child of result.children ?? []) {
    if (child.x === undefined || child.y === undefined) continue
    positions.set(child.id, { x: child.x, y: child.y })
  }
  return { positions }
}
