import { describe, expect, it } from 'vitest'

import type { GraphConnection, GraphElement } from '@digitalscopelab/diagram-core'

import { elementRect, routeGraphEdge } from '../services/graph-edge-routing'

/**
 * T10 / A17 回归：UML 类图六关系 × 四方向。
 * - 端点落在两端类盒边界（≤1px）；
 * - 语义标记方向正确：继承/实现三角在 target（父）端，
 *   聚合/组合菱形在 source（整体）端，依赖/定向关联箭头在 target 端；
 * - 全部段正交。
 */

const SIX_RELATIONS = [
  'association',
  'directed-association',
  'dependency',
  'inheritance',
  'realization',
  'aggregation',
  'composition',
] as const

type RelationKind = (typeof SIX_RELATIONS)[number]

const CLASS_A: GraphElement = {
  id: 'class-a',
  kind: 'class',
  data: {
    name: 'OrderService',
    attributes: [{ name: 'id', type: 'UUID' }],
    methods: [{ name: 'placeOrder', returnType: 'Order' }],
  },
} as GraphElement

const CLASS_B: GraphElement = {
  id: 'class-b',
  kind: 'class',
  data: {
    name: 'OrderRepository',
    attributes: [{ name: 'db', type: 'Database' }],
    methods: [{ name: 'save', parameters: [{ name: 'order', type: 'Order' }] }],
  },
} as GraphElement

function connectionOf(kind: RelationKind): GraphConnection {
  return {
    id: `conn-${kind}`,
    sourceElementId: 'class-a',
    targetElementId: 'class-b',
    kind,
    data: {},
  } as unknown as GraphConnection
}

/** 方向偏移：下/上/右/左 */
const DIRECTIONS: Array<{ name: string; offset: [number, number] }> = [
  { name: '向下', offset: [0, 320] },
  { name: '向上', offset: [0, -320] },
  { name: '向右', offset: [420, 0] },
  { name: '向左', offset: [-420, 0] },
]

function distanceToRectBoundary(
  point: { x: number; y: number },
  rect: { x: number; y: number; width: number; height: number },
): number {
  const insideX = point.x >= rect.x - 1 && point.x <= rect.x + rect.width + 1
  const insideY = point.y >= rect.y - 1 && point.y <= rect.y + rect.height + 1
  if (insideX && insideY) {
    // 在盒内（或 1px 容差带）：贴边距离
    const distanceLeft = Math.abs(point.x - rect.x)
    const distanceRight = Math.abs(point.x - (rect.x + rect.width))
    const distanceTop = Math.abs(point.y - rect.y)
    const distanceBottom = Math.abs(point.y - (rect.y + rect.height))
    return Math.min(distanceLeft, distanceRight, distanceTop, distanceBottom)
  }
  return Number.POSITIVE_INFINITY
}

describe('UML 类图六关系几何（T10 / A17）', () => {
  for (const kind of SIX_RELATIONS) {
    describe(`关系 ${kind}`, () => {
      for (const direction of DIRECTIONS) {
        it(`${direction.name}：端点贴边 + 正交 + 标记方向`, () => {
          const elements = new Map<string, GraphElement>([
            ['class-a', CLASS_A],
            ['class-b', CLASS_B],
          ])
          const positions = {
            'class-a': { x: 400, y: 400 },
            'class-b': { x: 400 + direction.offset[0], y: 400 + direction.offset[1] },
          }
          const geometry = routeGraphEdge('UML_CLASS', elements, positions, connectionOf(kind))
          expect(geometry).not.toBeNull()

          const sourceRect = elementRect('UML_CLASS', CLASS_A, positions['class-a']!)
          const targetRect = elementRect('UML_CLASS', CLASS_B, positions['class-b']!)

          const first = geometry!.points[0]!
          const last = geometry!.points.at(-1)!
          expect(distanceToRectBoundary(first, sourceRect)).toBeLessThanOrEqual(1.01)
          expect(distanceToRectBoundary(last, targetRect)).toBeLessThanOrEqual(1.01)

          for (let i = 1; i < geometry!.points.length; i += 1) {
            const a = geometry!.points[i - 1]!
            const b = geometry!.points[i]!
            const diagonal = Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01
            expect(diagonal, `${kind} ${direction.name} 第 ${i} 段斜线`).toBe(false)
          }

          // 标记语义（sourceMarker / targetMarker）
          switch (kind) {
            case 'inheritance':
            case 'realization':
              expect(geometry!.sourceMarker).toBe('none')
              expect(geometry!.targetMarker).toBe('triangle')
              expect(geometry!.dashed).toBe(kind === 'realization')
              break
            case 'aggregation':
              expect(geometry!.sourceMarker).toBe('diamond')
              expect(geometry!.targetMarker).toBe('none')
              break
            case 'composition':
              expect(geometry!.sourceMarker).toBe('filled-diamond')
              expect(geometry!.targetMarker).toBe('none')
              break
            case 'dependency':
              expect(geometry!.sourceMarker).toBe('none')
              expect(geometry!.targetMarker).toBe('arrow')
              expect(geometry!.dashed).toBe(true)
              break
            case 'directed-association':
              expect(geometry!.sourceMarker).toBe('none')
              expect(geometry!.targetMarker).toBe('arrow')
              expect(geometry!.dashed).toBe(false)
              break
            default:
              expect(geometry!.sourceMarker).toBe('none')
              expect(geometry!.targetMarker).toBe('none')
          }
        })
      }
    })
  }

  it('长成员类盒三段完整（名称/属性/方法行全部参与宽度计算）', () => {
    const wide: GraphElement = {
      id: 'class-wide',
      kind: 'class',
      data: {
        name: 'VeryLongClassNameHere',
        attributes: [{ name: 'extremelyLongFieldName', type: 'Map<String, List<Integer>>' }],
        methods: [
          {
            name: 'extremelyLongMethodName',
            parameters: [
              { name: 'first', type: 'String' },
              { name: 'second', type: 'Integer' },
            ],
            returnType: 'CompletableFuture<List<String>>',
          },
        ],
      },
    } as GraphElement
    const rect = elementRect('UML_CLASS', wide, { x: 0, y: 0 })
    expect(rect.width).toBeGreaterThan(300)
    expect(rect.height).toBeGreaterThan(70)
  })
})
