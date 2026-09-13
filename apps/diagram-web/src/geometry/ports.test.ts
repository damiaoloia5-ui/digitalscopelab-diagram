import { describe, expect, it } from 'vitest'

import type { GraphConnection, GraphElement } from '@digitalscopelab/diagram-core'

import { routeGraphEdge } from '../services/graph-edge-routing'
import { distanceToShapeBoundary, portShapeOf, projectAnchorToShape } from './ports'

/**
 * T06 / D10 / A11 / A12 回归：
 * - 所有段严格正交（dx=0 或 dy=0，ε=0.01）；
 * - 近对齐（5px）不再产生斜线；
 * - 高并行边端点仍贴节点边界；
 * - 圆/椭圆/菱形端点落在真实形状边界。
 */

const EPS = 0.01

function element(id: string, kind: string, data: Record<string, unknown> = {}): GraphElement {
  return { id, kind, data } as GraphElement
}

function connection(id: string, source: string, target: string): GraphConnection {
  return {
    id,
    sourceElementId: source,
    targetElementId: target,
    kind: 'contains',
  } as unknown as GraphConnection
}

function positionsOf(
  list: Array<[string, number, number]>,
): Record<string, { x: number; y: number }> {
  const result: Record<string, { x: number; y: number }> = {}
  for (const [id, x, y] of list) result[id] = { x, y }
  return result
}

function assertOrthogonal(points: Array<{ x: number; y: number }>, label: string): void {
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const diagonal = Math.abs(a.x - b.x) > EPS && Math.abs(a.y - b.y) > EPS
    expect(diagonal, `${label} 第 ${index} 段出现斜线: (${a.x},${a.y})→(${b.x},${b.y})`).toBe(false)
  }
}

describe('routeGraphEdge 正交性（D10）', () => {
  it('审计反例：源盒 (0,0,150,56) 目标横移 5px 不产生斜线', () => {
    const source = element('s', 'module', { name: '源' })
    const target = element('t', 'module', { name: '目标' })
    const route = routeGraphEdge(
      'FUNCTIONAL_MODULE',
      new Map([
        ['s', source],
        ['t', target],
      ]),
      positionsOf([
        ['s', 0, 0],
        ['t', 5, 200],
      ]),
      connection('c1', 's', 't'),
    )
    expect(route).not.toBeNull()
    assertOrthogonal(route!.points, '近对齐反例')
  })

  it('10 条并行边端点全部贴在源/目标盒边界内', () => {
    const source = element('s', 'process', { name: 'A' })
    const target = element('t', 'process', { name: 'B' })
    const elements = new Map([
      ['s', source],
      ['t', target],
    ])
    const positions = positionsOf([
      ['s', 0, 0],
      ['t', 0, 300],
    ])
    for (let lane = 0; lane < 10; lane += 1) {
      const route = routeGraphEdge(
        'FLOWCHART',
        elements,
        positions,
        connection(`c${lane}`, 's', 't'),
        {
          parallelIndex: lane,
        },
      )
      expect(route).not.toBeNull()
      assertOrthogonal(route!.points, `并行 lane=${lane}`)
      for (const endpoint of [route!.points[0]!, route!.points.at(-1)!]) {
        const insideSource =
          endpoint.x >= 0 - 1 &&
          endpoint.x <= 150 + 1 &&
          endpoint.y >= 0 - 1 &&
          endpoint.y <= 56 + 1
        const insideTarget =
          endpoint.x >= 0 - 1 &&
          endpoint.x <= 150 + 1 &&
          endpoint.y >= 300 - 1 &&
          endpoint.y <= 356 + 1
        expect(
          insideSource || insideTarget,
          `lane=${lane} 端点 (${endpoint.x},${endpoint.y}) 离开两端盒`,
        ).toBe(true)
      }
    }
  })

  it('四方向 × 四形状组合全部正交且有限', () => {
    const shapes: Array<{ kind: string; type: Parameters<typeof routeGraphEdge>[0] }> = [
      { kind: 'process', type: 'FLOWCHART' },
      { kind: 'process', type: 'DFD' }, // 圆
      { kind: 'use-case', type: 'UML_USE_CASE' }, // 椭圆
      { kind: 'decision', type: 'FLOWCHART' }, // 菱形
    ]
    const offsets: Array<[number, number]> = [
      [0, 250],
      [0, -250],
      [250, 0],
      [-250, 0],
      [180, 180],
    ]
    for (const { kind, type } of shapes) {
      for (const [dx, dy] of offsets) {
        const elements = new Map([
          ['s', element('s', kind, { name: 'A' })],
          ['t', element('t', kind, { name: 'B' })],
        ])
        const positions = positionsOf([
          ['s', 300, 300],
          ['t', 300 + dx, 300 + dy],
        ])
        const route = routeGraphEdge(type, elements, positions, connection('c', 's', 't'))
        expect(route).not.toBeNull()
        assertOrthogonal(route!.points, `${type}/${kind} offset(${dx},${dy})`)
        for (const point of route!.points) {
          expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true)
        }
      }
    }
  })

  it('自环路由为正交回环', () => {
    const elements = new Map([['s', element('s', 'process', { name: 'A' })]])
    const route = routeGraphEdge(
      'FLOWCHART',
      elements,
      positionsOf([['s', 0, 0]]),
      connection('self', 's', 's'),
    )
    expect(route).not.toBeNull()
    assertOrthogonal(route!.points, '自环')
  })

  it('逆向（目标在上方）同样正交', () => {
    const elements = new Map([
      ['s', element('s', 'process', { name: 'A' })],
      ['t', element('t', 'process', { name: 'B' })],
    ])
    const route = routeGraphEdge(
      'FLOWCHART',
      elements,
      positionsOf([
        ['s', 0, 300],
        ['t', 3, 0],
      ]),
      connection('c', 's', 't'),
    )
    expect(route).not.toBeNull()
    assertOrthogonal(route!.points, '逆向')
  })

  it('障碍阻断穿盒：中间节点迫使绕行', () => {
    const elements = new Map([
      ['s', element('s', 'process', { name: 'A' })],
      ['m', element('m', 'process', { name: 'M' })],
      ['t', element('t', 'process', { name: 'B' })],
    ])
    const positions = positionsOf([
      ['s', 0, 0],
      ['m', 20, 100],
      ['t', 0, 260],
    ])
    const route = routeGraphEdge('FLOWCHART', elements, positions, connection('c', 's', 't'))
    expect(route).not.toBeNull()
    assertOrthogonal(route!.points, '绕障')
    // 不穿过中间障碍（外扩 CLEARANCE 6）
    const obstacle = { x: 20 - 6, y: 100 - 6, width: 150 + 12, height: 56 + 12 }
    for (let index = 1; index < route!.points.length; index += 1) {
      const a = route!.points[index - 1]!
      const b = route!.points[index]!
      const overlap =
        Math.max(a.x, b.x) >= obstacle.x &&
        Math.min(a.x, b.x) <= obstacle.x + obstacle.width &&
        Math.max(a.y, b.y) >= obstacle.y &&
        Math.min(a.y, b.y) <= obstacle.y + obstacle.height
      expect(overlap, `第 ${index} 段穿过障碍`).toBe(false)
    }
  })
})

describe('形状边界投影（ports）', () => {
  it('portShapeOf 分派正确', () => {
    expect(portShapeOf('DFD', element('p', 'process'))).toBe('circle')
    expect(portShapeOf('UML_USE_CASE', element('u', 'use-case'))).toBe('ellipse')
    expect(portShapeOf('FLOWCHART', element('d', 'decision'))).toBe('diamond')
    expect(portShapeOf('UML_CLASS', element('c', 'class'))).toBe('rect')
  })

  it('圆：矩形边锚点投影到圆周', () => {
    const rect = { x: 0, y: 0, width: 120, height: 100 }
    const anchor = { x: 60, y: 0 } // 顶边中点
    const projected = projectAnchorToShape(rect, 'circle', anchor)
    // r = 50，中心 (60,50)：(60,0) 距中心 50 = r → 已在圆上
    expect(distanceToShapeBoundary(rect, 'circle', projected)).toBeLessThanOrEqual(EPS)
  })

  it('非正方形盒的圆端点在圆上而非矩形角附近', () => {
    const rect = { x: 0, y: 0, width: 160, height: 100 }
    // 顶边非中点（中心 (80,50)、r=50，此点到中心 78 > r，必被投影回圆周）
    const anchor = { x: 140, y: 0 }
    const projected = projectAnchorToShape(rect, 'circle', anchor)
    expect(distanceToShapeBoundary(rect, 'circle', projected)).toBeLessThanOrEqual(EPS)
    expect(projected.y).toBeGreaterThan(0) // 圆内切：投影点在矩形顶边之下
  })

  it('椭圆与菱形投影落在各自边界', () => {
    const rect = { x: 0, y: 0, width: 160, height: 90 }
    const anchor = { x: 80, y: 0 }
    const ellipse = projectAnchorToShape(rect, 'ellipse', anchor)
    expect(distanceToShapeBoundary(rect, 'ellipse', ellipse)).toBeLessThanOrEqual(EPS)
    const diamond = projectAnchorToShape(rect, 'diamond', anchor)
    expect(distanceToShapeBoundary(rect, 'diamond', diamond)).toBeLessThanOrEqual(EPS)
  })
})
