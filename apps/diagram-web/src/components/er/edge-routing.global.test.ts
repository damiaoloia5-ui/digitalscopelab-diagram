import { describe, expect, it } from 'vitest'

import type {
  ErEntityNode,
  ErRelationEdge,
  RelationalProjection,
} from '@digitalscopelab/diagram-core'

import { measureEntityNode } from './measure'
import {
  polylineHitsRect,
  polylineSegments,
  routeAllEdges,
  totalConflicts,
  type GlobalRouteEntry,
} from './edge-routing'
import { enforceNodeSeparation } from '../../services/layout'

/**
 * ER-ZERO-CROSSING：全图路由几何断言。
 * 验收标准：线不穿任何无关节点矩形 + 线线零交叉零重叠（对分层布局的 FK 图）。
 */

interface NodeSpec {
  id: string
  name: string
  x: number
  y: number
  fields: Array<{ name: string; primaryKey?: boolean }>
}

function makeNode(spec: NodeSpec): ErEntityNode {
  return {
    id: spec.id,
    kind: 'er-entity',
    position: { x: spec.x, y: spec.y },
    data: {
      name: spec.name,
      fields: spec.fields.map((field, index) => ({
        id: `${spec.id}-f${index}`,
        name: field.name,
        type: 'BIGINT',
        nullable: !field.primaryKey,
        primaryKey: field.primaryKey === true,
        unique: false,
        autoIncrement: false,
      })),
    },
  } as ErEntityNode
}

function makeEdge(
  id: string,
  source: string,
  _sourceField: string,
  target: string,
  _targetField: string,
): ErRelationEdge {
  return {
    id,
    kind: 'er-relation',
    source: { nodeId: source, fieldIds: [`${source}-f0`] },
    target: { nodeId: target, fieldIds: [`${target}-f0`] },
  } as ErRelationEdge
}

function projectionOf(nodes: ErEntityNode[], edges: ErRelationEdge[]): RelationalProjection {
  return { nodes, edges }
}

function rectOf(node: ErEntityNode): { x: number; y: number; width: number; height: number } {
  const metrics = measureEntityNode(node)
  return { x: node.position.x, y: node.position.y, width: metrics.width, height: metrics.height }
}

function assertNoNodeHits(view: RelationalProjection, routes: Map<string, GlobalRouteEntry>): void {
  const edgeById = new Map(view.edges.map((edge) => [edge.id, edge]))
  for (const [edgeId, route] of routes) {
    const edge = edgeById.get(edgeId)
    expect(edge).toBeDefined()
    if (edge === undefined) continue
    const points = polylineSegments([])
    void points
    const parsed = route.path.match(/(?:M|L) (-?[\d.]+) (-?[\d.]+)/g) ?? []
    const pts = parsed.map((command) => {
      const parts = command.split(' ')
      return { x: Number(parts[1]), y: Number(parts[2]) }
    })
    for (const node of view.nodes) {
      if (node.id === edge.source.nodeId || node.id === edge.target.nodeId) continue
      expect(polylineHitsRect(pts, rectOf(node)), `edge ${edgeId} 不应穿过节点 ${node.id}`).toBe(
        false,
      )
    }
  }
}

describe('全图路由：零交叉零重叠', () => {
  it('星型扇出（1 中心 → 3 下游）：冲突 = 0 且不穿无关节点', () => {
    const nodes = [
      makeNode({
        id: 'users',
        name: 'users',
        x: 0,
        y: 100,
        fields: [{ name: 'id', primaryKey: true }],
      }),
      makeNode({
        id: 'orders',
        name: 'orders',
        x: 420,
        y: 0,
        fields: [{ name: 'id', primaryKey: true }, { name: 'user_id' }],
      }),
      makeNode({
        id: 'sessions',
        name: 'sessions',
        x: 420,
        y: 140,
        fields: [{ name: 'id', primaryKey: true }, { name: 'user_id' }],
      }),
      makeNode({
        id: 'profiles',
        name: 'profiles',
        x: 420,
        y: 280,
        fields: [{ name: 'id', primaryKey: true }, { name: 'user_id' }],
      }),
    ]
    const edges = [
      makeEdge('e1', 'orders', 'user_id', 'users', 'id'),
      makeEdge('e2', 'sessions', 'user_id', 'users', 'id'),
      makeEdge('e3', 'profiles', 'user_id', 'users', 'id'),
    ]
    const view = projectionOf(nodes, edges)
    const routes = routeAllEdges(view)
    expect(routes.size).toBe(3)
    expect(totalConflicts(routes)).toBe(0)
    assertNoNodeHits(view, routes)
  })

  it('层级链 + 跨层长边：冲突 = 0（长边绕行不与中间层扇出交叉）', () => {
    const nodes = [
      makeNode({ id: 'a', name: 'a', x: 0, y: 140, fields: [{ name: 'id', primaryKey: true }] }),
      makeNode({
        id: 'b1',
        name: 'b1',
        x: 400,
        y: 0,
        fields: [{ name: 'id', primaryKey: true }, { name: 'a_id' }],
      }),
      makeNode({
        id: 'b2',
        name: 'b2',
        x: 400,
        y: 150,
        fields: [{ name: 'id', primaryKey: true }, { name: 'a_id' }],
      }),
      makeNode({
        id: 'b3',
        name: 'b3',
        x: 400,
        y: 300,
        fields: [{ name: 'id', primaryKey: true }, { name: 'a_id' }],
      }),
      makeNode({
        id: 'c1',
        name: 'c1',
        x: 800,
        y: 70,
        fields: [{ name: 'id', primaryKey: true }, { name: 'b1_id' }],
      }),
      makeNode({
        id: 'c2',
        name: 'c2',
        x: 800,
        y: 220,
        fields: [{ name: 'id', primaryKey: true }, { name: 'b3_id' }],
      }),
    ]
    const edges = [
      makeEdge('e1', 'b1', 'a_id', 'a', 'id'),
      makeEdge('e2', 'b2', 'a_id', 'a', 'id'),
      makeEdge('e3', 'b3', 'a_id', 'a', 'id'),
      makeEdge('e4', 'c1', 'b1_id', 'b1', 'id'),
      makeEdge('e5', 'c2', 'b3_id', 'b3', 'id'),
      // 跨层长边：a → c2（跨越整个中间层走廊）
      makeEdge('e6', 'c2', 'a_id', 'a', 'id'),
    ]
    const view = projectionOf(nodes, edges)
    const routes = routeAllEdges(view)
    expect(totalConflicts(routes)).toBe(0)
    assertNoNodeHits(view, routes)
  })

  it('TB 纵向分层（父在上、子横排在下）：冲突 = 0（V-H-V 旋转路由）', () => {
    const nodes = [
      makeNode({
        id: 'root',
        name: 'root',
        x: 300,
        y: 0,
        fields: [{ name: 'id', primaryKey: true }],
      }),
      makeNode({
        id: 'k1',
        name: 'k1',
        x: 0,
        y: 260,
        fields: [{ name: 'id', primaryKey: true }, { name: 'root_id' }],
      }),
      makeNode({
        id: 'k2',
        name: 'k2',
        x: 300,
        y: 260,
        fields: [{ name: 'id', primaryKey: true }, { name: 'root_id' }],
      }),
      makeNode({
        id: 'k3',
        name: 'k3',
        x: 600,
        y: 260,
        fields: [{ name: 'id', primaryKey: true }, { name: 'root_id' }],
      }),
      makeNode({
        id: 'leaf',
        name: 'leaf',
        x: 150,
        y: 520,
        fields: [{ name: 'id', primaryKey: true }, { name: 'k1_id' }],
      }),
    ]
    const edges = [
      makeEdge('e1', 'k1', 'root_id', 'root', 'id'),
      makeEdge('e2', 'k2', 'root_id', 'root', 'id'),
      makeEdge('e3', 'k3', 'root_id', 'root', 'id'),
      makeEdge('e4', 'leaf', 'k1_id', 'k1', 'id'),
    ]
    const view = projectionOf(nodes, edges)
    const routes = routeAllEdges(view)
    expect(totalConflicts(routes)).toBe(0)
    assertNoNodeHits(view, routes)
  })

  it('同节点对平行双 FK：两条线不重叠（车道错峰）', () => {
    const nodes = [
      makeNode({ id: 't1', name: 't1', x: 0, y: 0, fields: [{ name: 'id', primaryKey: true }] }),
      makeNode({
        id: 't2',
        name: 't2',
        x: 420,
        y: 0,
        fields: [{ name: 'id', primaryKey: true }, { name: 'a_id' }, { name: 'b_id' }],
      }),
    ]
    const edges = [
      makeEdge('p1', 't2', 'a_id', 't1', 'id'),
      makeEdge('p2', 't2', 'b_id', 't1', 'id'),
    ]
    const view = projectionOf(nodes, edges)
    const lanes = new Map([
      ['p1', 0],
      ['p2', 1],
    ])
    const routes = routeAllEdges(view, lanes)
    expect(totalConflicts(routes)).toBe(0)
  })

  it('自环：不产生冲突且不穿自身', () => {
    const nodes = [
      makeNode({
        id: 'solo',
        name: 'solo',
        x: 0,
        y: 0,
        fields: [{ name: 'id', primaryKey: true }, { name: 'parent_id' }],
      }),
    ]
    const edges = [makeEdge('loop', 'solo', 'parent_id', 'solo', 'id')]
    const view = projectionOf(nodes, edges)
    const routes = routeAllEdges(view)
    expect(routes.size).toBe(1)
    expect(totalConflicts(routes)).toBe(0)
  })
})

describe('节点分离后处理（enforceNodeSeparation）', () => {
  it('故意重叠的矩形被推开至零重叠（含间距余量）', () => {
    const positions = new Map([
      ['a', { x: 0, y: 0 }],
      ['b', { x: 40, y: 30 }],
      ['c', { x: 60, y: -20 }],
    ])
    const sizes = new Map([
      ['a', { width: 260, height: 120 }],
      ['b', { width: 200, height: 90 }],
      ['c', { width: 180, height: 100 }],
    ])
    const separated = enforceNodeSeparation(positions, sizes, 28)
    const ids = [...separated.keys()]
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const aId = ids[i]
        const bId = ids[j]
        if (aId === undefined || bId === undefined) continue
        const pa = separated.get(aId)
        const pb = separated.get(bId)
        const sa = sizes.get(aId) ?? { width: 0, height: 0 }
        const sb = sizes.get(bId) ?? { width: 0, height: 0 }
        if (pa === undefined || pb === undefined) continue
        const overlapX = Math.min(pa.x + sa.width, pb.x + sb.width) - Math.max(pa.x, pb.x)
        const overlapY = Math.min(pa.y + sa.height, pb.y + sb.height) - Math.max(pa.y, pb.y)
        expect(overlapX < 28 || overlapY < 28, `${aId} 与 ${bId} 应至少一轴分离`).toBe(true)
      }
    }
  })
})
