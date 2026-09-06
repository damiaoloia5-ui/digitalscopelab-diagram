import { describe, expect, it } from 'vitest'

import {
  erModelToDocument,
  parseDocumentV2,
  parseSqlToErModel,
  positionOf,
  projectRelational,
  applyLayoutCommand,
  createCommandStack,
  type DiagramDocumentV2,
  type RelationalProjection,
} from '@digitalscopelab/diagram-core'

import { computeLayout } from '../../services/layout'
import {
  cardinalityLabels,
  createRouteContext,
  parsePathPoints,
  rectanglesOverlap,
  routeEdge,
  segmentIntersectsRect,
  type Rect,
} from './edge-routing'
import { measureEntityNode } from './measure'

/** R6 路由几何验收：避障 / 自环 / parallel / 基数标签 / 大图性能 */

const SQL = `
  CREATE TABLE teachers (id BIGINT PRIMARY KEY, name VARCHAR(40) NOT NULL);
  CREATE TABLE courses (
    id BIGINT PRIMARY KEY,
    teacher_id BIGINT,
    FOREIGN KEY (teacher_id) REFERENCES teachers (id)
  );
  CREATE TABLE students (id BIGINT PRIMARY KEY, name VARCHAR(40) NOT NULL);
  CREATE TABLE enrollments (
    id BIGINT PRIMARY KEY,
    student_id BIGINT,
    course_id BIGINT,
    FOREIGN KEY (student_id) REFERENCES students (id),
    FOREIGN KEY (course_id) REFERENCES courses (id)
  );
  CREATE TABLE departments (id BIGINT PRIMARY KEY, name VARCHAR(40));
  CREATE TABLE employees (
    id BIGINT PRIMARY KEY,
    dept_id BIGINT,
    manager_id BIGINT,
    FOREIGN KEY (dept_id) REFERENCES departments (id),
    FOREIGN KEY (manager_id) REFERENCES employees (id)
  );
`

function build(): { document: DiagramDocumentV2; view: RelationalProjection } {
  const document = parseDocumentV2(erModelToDocument(parseSqlToErModel(SQL).model))
  return { document, view: projectRelational(document) }
}

function nodeRect(view: RelationalProjection, nodeId: string): Rect {
  const node = view.nodes.find((item) => item.id === nodeId)
  if (node === undefined) throw new Error(`missing node ${nodeId}`)
  const metrics = measureEntityNode(node)
  return { x: node.position.x, y: node.position.y, width: metrics.width, height: metrics.height }
}

/** 全部边路径（自动布局后），对“无关节点”做穿越断言 */
function assertNoEdgeCrossesUnrelatedNodes(
  document: DiagramDocumentV2,
  view: RelationalProjection,
): void {
  const context = createRouteContext(view)
  const laneByKey = new Map<string, number>()
  const seen = new Map<string, number>()
  for (const edge of view.edges) {
    const key = [edge.source.nodeId, edge.target.nodeId].sort().join('::')
    const index = seen.get(key) ?? 0
    seen.set(key, index + 1)
    laneByKey.set(edge.id, index)
  }
  for (const edge of view.edges) {
    const route = routeEdge(view, edge, laneByKey.get(edge.id) ?? 0, context)
    expect(route).not.toBeNull()
    if (route === null) continue
    const points = parsePathPoints(route.path)
    expect(points.length).toBeGreaterThanOrEqual(2)
    for (let i = 1; i < points.length; i += 1) {
      const from = points[i - 1] as { x: number; y: number }
      const to = points[i] as { x: number; y: number }
      for (const node of view.nodes) {
        const isEndpoint = node.id === edge.source.nodeId || node.id === edge.target.nodeId
        if (isEndpoint) continue
        expect(segmentIntersectsRect(from, to, nodeRect(view, node.id))).toBe(false)
      }
    }
  }
  expect(document.version).toBe(2)
}

describe('edge routing geometry（布局后验收）', () => {
  it('LR 布局后：边不穿无关节点', async () => {
    const { document, view } = build()
    const { positions } = await computeLayout(view, 'LR')
    const stack = createCommandStack()
    const moved = stack.execute(
      applyLayoutCommand(
        'relational',
        view.nodes.map((node) => ({
          elementId: node.id,
          from: positionOf(document, node.id),
          to: positions.get(node.id) ?? positionOf(document, node.id),
        })),
      ),
      document,
    )
    assertNoEdgeCrossesUnrelatedNodes(moved, view)
  }, 20000)

  it('TB 布局后：边不穿无关节点', async () => {
    const { document, view } = build()
    const { positions } = await computeLayout(view, 'TB')
    const stack = createCommandStack()
    const moved = stack.execute(
      applyLayoutCommand(
        'relational',
        view.nodes.map((node) => ({
          elementId: node.id,
          from: positionOf(document, node.id),
          to: positions.get(node.id) ?? positionOf(document, node.id),
        })),
      ),
      document,
    )
    assertNoEdgeCrossesUnrelatedNodes(moved, view)
  }, 20000)

  it('布局后节点矩形不重叠', async () => {
    const { view } = build()
    const { positions } = await computeLayout(view, 'LR')
    const rects = view.nodes.map((node) => {
      const metrics = measureEntityNode(node)
      const position = positions.get(node.id) ?? node.position
      return { x: position.x, y: position.y, width: metrics.width, height: metrics.height }
    })
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        expect(rectanglesOverlap(rects[i] as Rect, rects[j] as Rect)).toBe(false)
      }
    }
  }, 20000)
})

describe('自环路由', () => {
  it('self FK（employees.manager_id → employees.id）生成绕外侧环', () => {
    const { view } = build()
    const selfEdge = view.edges.find((edge) => edge.source.nodeId === edge.target.nodeId)
    expect(selfEdge).toBeDefined()
    const route = routeEdge(view, selfEdge as never, 0)
    expect(route).not.toBeNull()
    if (route === null) return

    const points = parsePathPoints(route.path)
    const rect = view.nodes
      .filter((node) => node.id === (selfEdge as { source: { nodeId: string } }).source.nodeId)
      .map((node) => nodeRect(view, node.id))[0] as Rect

    // 环在外侧：所有折点 x 均在矩形右边界之外（direction=1 时）
    for (const point of points) {
      expect(point.x).toBeGreaterThanOrEqual(rect.x + rect.width)
    }
  })
})

describe('基数标签（语义驱动）', () => {
  it('cardinality/participation → 端点标签', () => {
    expect(
      cardinalityLabels({
        cardinality: '1:N',
        sourceParticipation: 'total',
        targetParticipation: 'partial',
      }),
    ).toEqual({ source: '1', target: '0..N' })
    expect(
      cardinalityLabels({
        cardinality: '1:1',
        sourceParticipation: 'partial',
        targetParticipation: 'total',
      }),
    ).toEqual({ source: '0..1', target: '1' })
  })
})

describe('性能（50/100/200 实体）', () => {
  function generateSql(count: number): string {
    let sql = 'CREATE TABLE t0 (id BIGINT PRIMARY KEY, name VARCHAR(40));\n'
    for (let index = 1; index < count; index += 1) {
      sql += `CREATE TABLE t${index} (id BIGINT PRIMARY KEY, t${index - 1}_id BIGINT, FOREIGN KEY (t${index - 1}_id) REFERENCES t${index - 1} (id));\n`
    }
    return sql
  }

  async function measureAt(
    count: number,
  ): Promise<{ parseMs: number; layoutMs: number; routeMs: number }> {
    const t0 = performance.now()
    const parsed = parseDocumentV2(erModelToDocument(parseSqlToErModel(generateSql(count)).model))
    const t1 = performance.now()
    const view = projectRelational(parsed)
    const { positions } = await computeLayout(view, 'LR')
    const t2 = performance.now()
    const context = createRouteContext(view)
    for (const edge of view.edges) routeEdge(view, edge, 0, context)
    const t3 = performance.now()
    expect(positions.size).toBe(count)
    return { parseMs: t1 - t0, layoutMs: t2 - t1, routeMs: t3 - t2 }
  }

  it('50 实体', async () => {
    const result = await measureAt(50 as number)
    console.log('50 entities:', JSON.stringify(result))
    expect(result.parseMs).toBeLessThan(2000)
    expect(result.routeMs).toBeLessThan(500)
  }, 60000)

  it('100 实体', async () => {
    const result = await measureAt(100)
    console.log('100 entities:', JSON.stringify(result))
    expect(result.parseMs).toBeLessThan(4000)
    expect(result.routeMs).toBeLessThan(1500)
  }, 120000)

  it('200 实体', async () => {
    const result = await measureAt(200 as number)
    console.log('200 entities:', JSON.stringify(result))
    expect(result.parseMs).toBeLessThan(10000)
    expect(result.routeMs).toBeLessThan(4000)
  }, 180000)
})

describe('ER 质量修复（Q1/Q2/Q3）', () => {
  const obstructed = {
    nodes: [
      {
        id: 'left',
        kind: 'er-entity' as const,
        position: { x: 0, y: 0 },
        data: {
          name: 'left',
          fields: [
            {
              id: 'f1',
              name: 'id',
              type: 'INT',
              nullable: false,
              primaryKey: true,
              unique: true,
              autoIncrement: true,
            },
          ],
        },
      },
      {
        id: 'blocker',
        kind: 'er-entity' as const,
        position: { x: 160, y: -60 },
        data: {
          name: 'blocker',
          fields: [
            {
              id: 'b1',
              name: 'id',
              type: 'INT',
              nullable: false,
              primaryKey: true,
              unique: true,
              autoIncrement: true,
            },
          ],
        },
      },
      {
        id: 'right',
        kind: 'er-entity' as const,
        position: { x: 340, y: 0 },
        data: {
          name: 'right',
          fields: [
            {
              id: 'r1',
              name: 'lid',
              type: 'INT',
              nullable: false,
              primaryKey: false,
              unique: false,
              autoIncrement: false,
            },
          ],
        },
      },
    ],
    edges: [
      {
        id: 'e1',
        source: { nodeId: 'left', fieldIds: ['f1'] },
        target: { nodeId: 'right', fieldIds: ['r1'] },
      },
    ],
  }

  it('Q1：水平段被障碍阻挡时绕行，全段不穿无关节点', () => {
    const route = routeEdge(obstructed as never, obstructed.edges[0] as never)
    expect(route).not.toBeNull()
    const points = parsePathPoints(route!.path)
    expect(points.length).toBeGreaterThanOrEqual(2)
    const blocker = { x: 160, y: -60, width: 140, height: 90 }
    for (let i = 1; i < points.length; i += 1) {
      expect(segmentIntersectsRect(points[i - 1]!, points[i]!, blocker)).toBe(false)
    }
  })

  it('Q2：同源扇出按目标 y 排序，锚点纵向错开', () => {
    const fanOut = {
      nodes: [
        ...obstructed.nodes,
        {
          id: 'right2',
          kind: 'er-entity' as const,
          position: { x: 340, y: 180 },
          data: {
            name: 'right2',
            fields: [
              {
                id: 'r2',
                name: 'lid',
                type: 'INT',
                nullable: false,
                primaryKey: false,
                unique: false,
                autoIncrement: false,
              },
            ],
          },
        },
      ],
      edges: [
        obstructed.edges[0]!,
        {
          id: 'e2',
          source: { nodeId: 'left', fieldIds: ['f1'] },
          target: { nodeId: 'right2', fieldIds: ['r2'] },
        },
      ],
    }
    const upper = routeEdge(fanOut as never, fanOut.edges[0] as never, 0, undefined, {
      sourceRank: 0,
      sourceCount: 2,
    })
    const lower = routeEdge(fanOut as never, fanOut.edges[1] as never, 0, undefined, {
      sourceRank: 1,
      sourceCount: 2,
    })
    // 锚点纵向错开（rank 0 在上、rank 1 在下）
    expect(lower!.source.y).toBeGreaterThan(upper!.source.y)
  })
})
