import { describe, expect, it } from 'vitest'

import {
  createGraphDocument,
  newGraphConnection,
  newGraphElement,
  parseDocumentV2,
  sampleClassDocument,
  type GraphDocumentV2,
} from '@digitalscopelab/diagram-core'

import { elementRect, routeGraphEdge } from './graph-edge-routing'
import { measureClassElement, measureFlowchartElement } from './graph-measure'
import { computeGraphLayout, sequenceMessageY, sequenceParticipantOrder } from './graph-layout'

describe('graph-measure', () => {
  it('类盒：宽度随最长成员行增长，高度按行数叠加', () => {
    const narrow = newGraphElement(
      'class',
      {
        name: 'A',
        attributes: [{ id: 'a', name: 'x', type: 'int', visibility: 'public', isStatic: false }],
        methods: [],
      },
      'e1',
    )
    const wide = newGraphElement(
      'class',
      {
        name: 'Repository',
        attributes: [
          {
            id: 'a',
            name: 'configuration',
            type: 'DataSourceConfiguration',
            visibility: 'private',
            isStatic: false,
          },
        ],
        methods: [],
      },
      'e2',
    )
    const threeRows = newGraphElement(
      'class',
      {
        name: 'B',
        attributes: [
          { id: 'a1', name: 'x', type: 'int', visibility: 'public', isStatic: false },
          { id: 'a2', name: 'y', type: 'int', visibility: 'public', isStatic: false },
        ],
        methods: [
          {
            id: 'm',
            name: 'run',
            returnType: 'void',
            visibility: 'public',
            isStatic: false,
            isAbstract: false,
            parameters: [],
          },
        ],
      },
      'e3',
    )
    expect(measureClassElement(wide).width).toBeGreaterThan(measureClassElement(narrow).width)
    expect(measureClassElement(threeRows).height).toBeGreaterThan(
      measureClassElement(narrow).height,
    )
  })

  it('流程图：决策给更大的外接盒，起止为胶囊', () => {
    const decision = measureFlowchartElement(
      newGraphElement('decision', { name: '是否通过？' }, 'd'),
    )
    const process = measureFlowchartElement(newGraphElement('process', { name: '是否通过？' }, 'p'))
    expect(decision.height).toBeGreaterThan(process.height)
    expect(
      measureFlowchartElement(newGraphElement('start', { name: '开始' }, 's')).width,
    ).toBeGreaterThan(0)
  })
})

describe('graph-edge-routing', () => {
  const doc = sampleClassDocument()
  const elements = new Map(doc.semantic.elements.map((element) => [element.id, element]))
  const positions = {
    'shape-flyable': { x: 500, y: 40 },
    animal: { x: 60, y: 40 },
    bird: { x: 60, y: 260 },
    sparrow: { x: 60, y: 480 },
  }

  it('继承：实线 + 空心三角；实现：虚线 + 空心三角', () => {
    const inheritance = routeGraphEdge('UML_CLASS', elements, positions, {
      id: 'rel-1',
      kind: 'inheritance',
      sourceElementId: 'bird',
      targetElementId: 'animal',
      data: {},
    })
    expect(inheritance?.dashed).toBe(false)
    expect(inheritance?.targetMarker).toBe('triangle')

    const realization = routeGraphEdge('UML_CLASS', elements, positions, {
      id: 'rel-2',
      kind: 'realization',
      sourceElementId: 'bird',
      targetElementId: 'shape-flyable',
      data: {},
    })
    expect(realization?.dashed).toBe(true)
    expect(realization?.targetMarker).toBe('triangle')
  })

  it('组合：source 端实心菱形', () => {
    const composition = routeGraphEdge('UML_CLASS', elements, positions, {
      id: 'rel-3',
      kind: 'composition',
      sourceElementId: 'sparrow',
      targetElementId: 'bird',
      data: {},
    })
    expect(composition?.sourceMarker).toBe('filled-diamond')
  })

  it('折线为正交段（相邻点仅一个坐标变化）', () => {
    const geometry = routeGraphEdge('UML_CLASS', elements, positions, {
      id: 'rel-4',
      kind: 'inheritance',
      sourceElementId: 'sparrow',
      targetElementId: 'bird',
      data: {},
    })
    const points = geometry?.points ?? []
    expect(points.length).toBeGreaterThanOrEqual(2)
    for (let index = 1; index < points.length; index += 1) {
      const prev = points[index - 1]!
      const current = points[index]!
      const movedX = Math.abs(prev.x - current.x) > 0.01
      const movedY = Math.abs(prev.y - current.y) > 0.01
      expect(movedX === movedY).toBe(false) // 恰好一个方向移动
    }
  })

  it('自环不与自身盒重叠且至少 4 点', () => {
    const rect = elementRect('UML_CLASS', elements.get('bird')!, { x: 60, y: 260 })
    const loop = routeGraphEdge(
      'UML_CLASS',
      elements,
      { ...positions, self: { x: 0, y: 0 } },
      {
        id: 'rel-5',
        kind: 'dependency',
        sourceElementId: 'bird',
        targetElementId: 'bird',
        data: {},
      },
    )
    expect(loop?.points.length).toBeGreaterThanOrEqual(4)
    for (const point of loop?.points ?? []) {
      const inside =
        point.x > rect.x &&
        point.x < rect.x + rect.width &&
        point.y > rect.y &&
        point.y < rect.y + rect.height
      expect(inside).toBe(false)
    }
  })
})

describe('computeGraphLayout', () => {
  it('规模夹具：50 个类的分层布局返回全部有限且互不重叠的位置', async () => {
    const document: GraphDocumentV2 = {
      ...createGraphDocument('UML_CLASS'),
      semantic: { kind: 'graph', elements: [], connections: [] },
    }
    for (let index = 0; index < 50; index += 1) {
      document.semantic.elements.push(
        newGraphElement(
          index % 10 === 0 ? 'interface' : 'class',
          {
            name: `Type${index}`,
            attributes: [
              {
                id: `a-${index}`,
                name: 'id',
                type: 'long',
                visibility: 'private',
                isStatic: false,
              },
            ],
            methods: [
              {
                id: `m-${index}`,
                name: 'run',
                returnType: 'void',
                visibility: 'public',
                isStatic: false,
                isAbstract: false,
                parameters: [],
              },
            ],
          },
          `t${index}`,
        ),
      )
      if (index > 0) {
        document.semantic.connections.push(
          newGraphConnection(
            index % 5 === 0 ? 'realization' : 'inheritance',
            `t${index}`,
            `t${Math.floor(index / 2)}`,
            {},
            `rel-${index}`,
          ),
        )
      }
    }
    const { positions } = await computeGraphLayout(document)
    expect(Object.keys(positions)).toHaveLength(50)
    const rects = document.semantic.elements.map((element) =>
      elementRect('UML_CLASS', element, positions[element.id]!),
    )
    for (const rect of rects) {
      expect(Number.isFinite(rect.x)).toBe(true)
      expect(Number.isFinite(rect.y)).toBe(true)
    }
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!
        const b = rects[j]!
        const overlaps =
          a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
        expect(overlaps).toBe(false)
      }
    }
    // 序列化合法（文档本体可经 schema 校验）
    expect(() => parseDocumentV2(document)).not.toThrow()
  }, 30000)

  it('时序：100 条消息按 order 严格递增排布，参与者全覆盖', () => {
    const document: GraphDocumentV2 = {
      ...createGraphDocument('UML_SEQUENCE'),
      semantic: { kind: 'graph', elements: [], connections: [] },
    }
    for (let index = 0; index < 6; index += 1) {
      document.semantic.elements.push(
        newGraphElement('participant', { name: `服务${index}` }, `p${index}`),
      )
    }
    for (let index = 0; index < 100; index += 1) {
      document.semantic.connections.push(
        newGraphConnection(
          index % 3 === 2 ? 'return' : 'message',
          `p${index % 6}`,
          `p${(index + 1) % 6}`,
          { label: `消息${index}`, order: index },
          `rel-${index}`,
        ),
      )
    }
    const order = sequenceParticipantOrder(document)
    expect(order).toHaveLength(6)
    const ys = document.semantic.connections.map((connection) =>
      sequenceMessageY(connection.data.order as number),
    )
    for (let index = 1; index < ys.length; index += 1) {
      expect(ys[index]).toBeGreaterThan(ys[index - 1]!)
    }
  })
})
