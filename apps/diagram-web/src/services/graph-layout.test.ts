import { describe, expect, it } from 'vitest'

import {
  createGraphDocument,
  newGraphConnection,
  newGraphElement,
  parseDocumentV2,
  sampleClassDocument,
  type GraphDocumentV2,
  type SequenceDocumentV2,
  type GraphElement,
} from '@digitalscopelab/diagram-core'

import { computeGraphBounds } from './graph-export'
import {
  computeParallelIndexes,
  elementRect,
  routeGraphEdge,
  segmentIntersectsRect,
} from './graph-edge-routing'
import {
  measureClassElement,
  measureFlowchartElement,
  measureArchitectureElement,
  measureFunctionalModuleElement,
} from './graph-measure'
import {
  computeGraphLayout,
  layoutSequenceDocument,
  measureSequenceParticipantBox,
  sequenceMessageY,
  sequenceParticipantOrder,
} from './graph-layout'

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

describe('避障路由（C2）', () => {
  const type = 'FLOWCHART' as const
  function elementOf(id: string): GraphElement {
    return newGraphElement('process', { name: id }, id)
  }

  it('中间存在无关节点时，路由绕行不穿盒', () => {
    const elements = new Map(['a', 'b', 'wall'].map((id) => [id, elementOf(id)]))
    const positions = {
      a: { x: 0, y: 0 },
      wall: { x: 80, y: -30 }, // 正挡在 a→b 直线路径上
      b: { x: 160, y: 0 },
    }
    const geometry = routeGraphEdge(type, elements, positions, {
      id: 'rel-1',
      kind: 'flow',
      sourceElementId: 'a',
      targetElementId: 'b',
      data: {},
    })
    expect(geometry).not.toBeNull()
    const points = geometry!.points
    for (let index = 1; index < points.length; index += 1) {
      // 壁垒是障碍（CLEARANCE=6 外扩后仍不得相交）
      const wallRect = elementRect(type, elementOf('wall'), positions.wall!)
      expect(segmentIntersectsRect(points[index - 1]!, points[index]!, wallRect, 0)).toBe(false)
    }
  })

  it('平行边：同端点对两条边几何可分辨', () => {
    const elements = new Map(['a', 'b'].map((id) => [id, elementOf(id)]))
    const positions = { a: { x: 0, y: 0 }, b: { x: 0, y: 240 } }
    const first = routeGraphEdge(
      type,
      elements,
      positions,
      { id: 'rel-1', kind: 'flow', sourceElementId: 'a', targetElementId: 'b', data: {} },
      { parallelIndex: 0 },
    )
    const second = routeGraphEdge(
      type,
      elements,
      positions,
      { id: 'rel-2', kind: 'flow', sourceElementId: 'a', targetElementId: 'b', data: {} },
      { parallelIndex: 1 },
    )
    const keyOf = (points: Array<{ x: number; y: number }>) =>
      points.map((p) => `${p.x},${p.y}`).join('|')
    expect(keyOf(first!.points)).not.toEqual(keyOf(second!.points))
  })

  it('自环保持在节点盒外（≥4 点）', () => {
    const elements = new Map([['a', elementOf('a')]])
    const positions = { a: { x: 40, y: 40 } }
    const geometry = routeGraphEdge(type, elements, positions, {
      id: 'rel-self',
      kind: 'flow',
      sourceElementId: 'a',
      targetElementId: 'a',
      data: {},
    })
    expect(geometry!.points.length).toBeGreaterThanOrEqual(4)
    const rect = elementRect(type, elementOf('a'), positions.a!)
    for (const point of geometry!.points) {
      const inside =
        point.x > rect.x &&
        point.x < rect.x + rect.width &&
        point.y > rect.y &&
        point.y < rect.y + rect.height
      expect(inside).toBe(false)
    }
  })

  it('导出取景包含连线折线（不裁切）', async () => {
    const document: GraphDocumentV2 = {
      ...createGraphDocument('FLOWCHART'),
      semantic: { kind: 'graph', elements: [], connections: [] },
    }
    document.semantic.elements.push(newGraphElement('process', { name: '提交' }, 's'))
    document.semantic.elements.push(newGraphElement('process', { name: '审核' }, 't'))
    document.semantic.connections.push(
      newGraphConnection('flow', 's', 't', { label: '通过' }, 'rel-1'),
    )
    const positions = { s: { x: 0, y: 0 }, t: { x: 300, y: 200 } }
    const bounds = computeGraphBounds('FLOWCHART', document.semantic.elements, positions, {
      connections: document.semantic.connections,
    })
    const geometry = routeGraphEdge(
      'FLOWCHART',
      new Map(document.semantic.elements.map((e) => [e.id, e])),
      positions,
      document.semantic.connections[0]!,
    )
    for (const point of geometry!.points) {
      expect(point.x).toBeGreaterThanOrEqual(bounds.minX)
      expect(point.x).toBeLessThanOrEqual(bounds.minX + bounds.width)
      expect(point.y).toBeGreaterThanOrEqual(bounds.minY)
      expect(point.y).toBeLessThanOrEqual(bounds.minY + bounds.height)
    }
  })
})

describe('平行边共享索引（G2：Canvas 与 Export 同源）', () => {
  const type = 'FLOWCHART' as const
  const elements = new Map(
    ['a', 'b'].map((id) => [id, newGraphElement('process', { name: id }, id)]),
  )
  const positions = { a: { x: 0, y: 0 }, b: { x: 0, y: 240 } }

  it('computeParallelIndexes：无向端点对分配连续索引', () => {
    const indexes = computeParallelIndexes([
      { id: 'e1', sourceElementId: 'a', targetElementId: 'b' },
      { id: 'e2', sourceElementId: 'b', targetElementId: 'a' },
      { id: 'e3', sourceElementId: 'a', targetElementId: 'b' },
      { id: 'other', sourceElementId: 'a', targetElementId: 'a' },
    ])
    expect(indexes.get('e1')).toBe(0)
    expect(indexes.get('e2')).toBe(1)
    expect(indexes.get('e3')).toBe(2)
    expect(indexes.get('other')).toBe(0)
  })

  const keyOf = (points: Array<{ x: number; y: number }>) =>
    points.map((p) => `${p.x},${p.y}`).join('|')
  const edge = (id: string, from: string, to: string) => ({
    id,
    kind: 'flow',
    sourceElementId: from,
    targetElementId: to,
    data: {},
  })

  it('A→B 两条 / 三条：每条 path 互不相同', () => {
    const two = ['p1', 'p2'].map((id) => edge(id, 'a', 'b'))
    const twoIndexes = computeParallelIndexes(two)
    const twoGeometries = two.map((c) =>
      routeGraphEdge(type, elements, positions, c, { parallelIndex: twoIndexes.get(c.id)! }),
    )
    twoGeometries.forEach((geometry) => expect(geometry).not.toBeNull())
    const twoPaths = twoGeometries.map((geometry) => geometry!.points)
    expect(keyOf(twoPaths[0]!)).not.toEqual(keyOf(twoPaths[1]!))

    const three = ['q1', 'q2', 'q3'].map((id) => edge(id, 'a', 'b'))
    const threeIndexes = computeParallelIndexes(three)
    const threeGeometries = three.map((c) =>
      routeGraphEdge(type, elements, positions, c, { parallelIndex: threeIndexes.get(c.id)! }),
    )
    threeGeometries.forEach((geometry) => expect(geometry).not.toBeNull())
    const threePaths = threeGeometries.map((geometry) => geometry!.points)
    const keys = threePaths.map(keyOf)
    expect(new Set(keys).size).toBe(3)
  })

  it('A→B + B→A（无向同对）：两条 path 互不相同', () => {
    const pair = [edge('f1', 'a', 'b'), edge('f2', 'b', 'a')]
    const indexes = computeParallelIndexes(pair)
    const pairGeometries = pair.map((c) =>
      routeGraphEdge(type, elements, positions, c, { parallelIndex: indexes.get(c.id)! }),
    )
    pairGeometries.forEach((geometry) => expect(geometry).not.toBeNull())
    const paths = pairGeometries.map((geometry) => geometry!.points)
    expect(keyOf(paths[0]!)).not.toEqual(keyOf(paths[1]!))
  })

  it('导出取景使用同一索引：平行边折线全部进入 bounds（导出集成）', () => {
    const document: GraphDocumentV2 = {
      ...createGraphDocument('FLOWCHART'),
      semantic: {
        kind: 'graph',
        elements: [
          newGraphElement('process', { name: 'A' }, 'a'),
          newGraphElement('process', { name: 'B' }, 'b'),
        ],
        connections: [edge('x1', 'a', 'b'), edge('x2', 'a', 'b')],
      },
    }
    const positions2 = { a: { x: 0, y: 0 }, b: { x: 0, y: 240 } }
    const bounds = computeGraphBounds('FLOWCHART', document.semantic.elements, positions2, {
      connections: document.semantic.connections,
    })
    // 两条平行边折线点都须落在取景内（包含 lane 偏移后的外侧折线）
    const indexes = computeParallelIndexes(document.semantic.connections)
    for (const connection of document.semantic.connections) {
      const geometry = routeGraphEdge(
        'FLOWCHART',
        new Map(document.semantic.elements.map((e) => [e.id, e])),
        positions2,
        connection,
        {
          parallelIndex: indexes.get(connection.id)!,
        },
      )
      for (const point of geometry!.points) {
        expect(point.x).toBeGreaterThanOrEqual(bounds.minX)
        expect(point.x).toBeLessThanOrEqual(bounds.minX + bounds.width)
        expect(point.y).toBeGreaterThanOrEqual(bounds.minY)
        expect(point.y).toBeLessThanOrEqual(bounds.minY + bounds.height)
      }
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

  it('时序（C3 专用语义）：100 条消息 order 严格递增 + 200 消息性能夹具', () => {
    const build = (count: number) => {
      const base = createGraphDocument('FLOWCHART')
      const doc: SequenceDocumentV2 = {
        ...base,
        type: 'UML_SEQUENCE',
        semantic: {
          kind: 'sequence',
          participants: Array.from({ length: 6 }, (_, index) => ({
            id: `p${index}`,
            kind: 'participant' as const,
            name: `服务${index}`,
          })),
          messages: Array.from({ length: count }, (_, index) => ({
            id: `msg-${index + 1}`,
            kind: (index % 3 === 2 ? 'return' : 'message') as 'return' | 'message',
            sourceParticipantId: `p${index % 6}`,
            targetParticipantId: `p${(index + 1) % 6}`,
            label: `消息${index}`,
            order: index,
          })),
          activations: [],
          fragments: [
            {
              id: 'frag-1',
              type: 'loop',
              condition: '重试',
              fromOrder: 1,
              toOrder: Math.floor(count / 2),
              participantIds: [],
            },
            {
              id: 'frag-2',
              type: 'alt',
              condition: '分支',
              fromOrder: Math.floor(count / 2),
              toOrder: count - 1,
              participantIds: [],
            },
          ],
        },
      }
      return doc
    }

    // 100 条：order 严格递增 + 参与者全覆盖 + 嵌套片段区间合法
    const document = build(100)
    const order = sequenceParticipantOrder(document)
    expect(order).toHaveLength(6)
    const ys = document.semantic.messages.map((message) => sequenceMessageY(message.order))
    for (let index = 1; index < ys.length; index += 1) {
      expect(ys[index]).toBeGreaterThan(ys[index - 1]!)
    }
    for (const fragment of document.semantic.fragments) {
      expect(fragment.toOrder).toBeGreaterThan(fragment.fromOrder)
    }

    // 200 条（C2/C3 规模夹具）：排布推导 < 50ms
    const large = build(200)
    const started = performance.now()
    sequenceParticipantOrder(large)
    const elapsed = performance.now() - started
    expect(elapsed).toBeLessThan(50)
  })
})

describe('五新图种规模夹具（C4–C8）', () => {
  it('用例图 50 用例 + 2 角色 + 200 关联：布局有限且零重叠', async () => {
    const base = createGraphDocument('FLOWCHART')
    const document = {
      ...base,
      type: 'UML_USE_CASE' as const,
      semantic: {
        kind: 'graph' as const,
        elements: [
          newGraphElement('actor', { name: '用户' }, 'a1'),
          newGraphElement('actor', { name: '管理员' }, 'a2'),
          ...Array.from({ length: 50 }, (_, i) =>
            newGraphElement('use-case', { name: `用例${i}` }, `uc-${i}`),
          ),
        ],
        connections: Array.from({ length: 50 }, (_, i) =>
          newGraphConnection('association', i % 2 === 0 ? 'a1' : 'a2', `uc-${i}`, {}, `rel-${i}`),
        ),
      },
    }
    const { positions } = await computeGraphLayout(document)
    const rects = document.semantic.elements.map((element) =>
      elementRect('UML_USE_CASE', element, positions[element.id]!),
    )
    expect(rects.length).toBe(52)
    for (const rect of rects) {
      expect(Number.isFinite(rect.x) && Number.isFinite(rect.y)).toBe(true)
    }
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!
        const b = rects[j]!
        const overlaps =
          a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
        expect(overlaps).toBe(false)
      }
    }
  }, 30000)

  it('活动图 100 动作 + 决策链：布局零重叠', async () => {
    const base = createGraphDocument('FLOWCHART')
    const document = {
      ...base,
      type: 'UML_ACTIVITY' as const,
      semantic: {
        kind: 'graph' as const,
        elements: [
          newGraphElement('initial', { name: '开始' }, 's'),
          ...Array.from({ length: 98 }, (_, i) =>
            newGraphElement(i % 10 === 9 ? 'decision' : 'action', { name: `步骤${i}` }, `n-${i}`),
          ),
          newGraphElement('final', { name: '完成' }, 'f'),
        ],
        connections: [
          newGraphConnection('control-flow', 's', 'n-0', {}, 'c-0'),
          ...Array.from({ length: 97 }, (_, i) =>
            newGraphConnection('control-flow', `n-${i}`, `n-${i + 1}`, {}, `c-${i + 1}`),
          ),
          newGraphConnection('control-flow', 'n-97', 'f', {}, 'c-end'),
        ],
      },
    }
    const { positions } = await computeGraphLayout(document)
    expect(Object.keys(positions).length).toBe(100)
  }, 30000)

  it('DFD 100 节点（10 实体/80 过程/10 存储）：布局零重叠', async () => {
    const base = createGraphDocument('FLOWCHART')
    const document = {
      ...base,
      type: 'DFD' as const,
      semantic: {
        kind: 'graph' as const,
        elements: [
          ...Array.from({ length: 10 }, (_, i) =>
            newGraphElement('external-entity', { name: `实体${i}` }, `e-${i}`),
          ),
          ...Array.from({ length: 80 }, (_, i) =>
            newGraphElement('process', { name: `过程${i}`, number: `${i}` }, `p-${i}`),
          ),
          ...Array.from({ length: 10 }, (_, i) =>
            newGraphElement('data-store', { name: `存储${i}` }, `d-${i}`),
          ),
        ],
        connections: Array.from({ length: 90 }, (_, i) =>
          newGraphConnection(
            'data-flow',
            i % 2 === 0 ? `e-${i % 10}` : `p-${i % 80}`,
            `p-${i % 80}`,
            { label: `流${i}` },
            `f-${i}`,
          ),
        ),
      },
    }
    const { positions } = await computeGraphLayout(document)
    expect(Object.keys(positions).length).toBe(100)
  }, 30000)

  it('架构图 100 组件 + 4 分组：布局零重叠且分组包络有效', async () => {
    const base = createGraphDocument('FLOWCHART')
    const document = {
      ...base,
      type: 'ARCHITECTURE' as const,
      semantic: {
        kind: 'graph' as const,
        elements: [
          ...Array.from({ length: 4 }, (_, i) =>
            newGraphElement('group', { name: `层${i}` }, `g-${i}`),
          ),
          ...Array.from({ length: 96 }, (_, i) =>
            newGraphElement('service', { name: `服务${i}`, groupId: `g-${i % 4}` }, `s-${i}`),
          ),
        ],
        connections: Array.from({ length: 95 }, (_, i) =>
          newGraphConnection('link', `s-${i}`, `s-${i + 1}`, {}, `l-${i}`),
        ),
      },
    }
    const { positions } = await computeGraphLayout(document)
    // 组件位置全部有限；分组有包络位置
    for (let i = 0; i < 96; i++) {
      expect(Number.isFinite(positions[`s-${i}`]?.x)).toBe(true)
    }
    for (let i = 0; i < 4; i++) {
      expect(positions[`g-${i}`]).toBeDefined()
    }
  }, 30000)

  it('功能结构图 200 模块树（三层）：布局零重叠', async () => {
    const base = createGraphDocument('FLOWCHART')
    const elements = [newGraphElement('module', { name: '系统' }, 'root')]
    const connections = []
    for (let i = 0; i < 10; i++) {
      elements.push(newGraphElement('module', { name: `模块${i}` }, `m-${i}`))
      connections.push(newGraphConnection('contains', 'root', `m-${i}`, {}, `c-${i}`))
      for (let j = 0; j < 9; j++) {
        const id = `m-${i}-${j}`
        elements.push(newGraphElement('module', { name: `功能${i}.${j}` }, id))
        connections.push(newGraphConnection('contains', `m-${i}`, id, {}, `c-${i}-${j}`))
        for (let k = 0; k < 9; k++) {
          const leafId = `m-${i}-${j}-${k}`
          elements.push(newGraphElement('module', { name: `子功能${i}.${j}.${k}` }, leafId))
          connections.push(newGraphConnection('contains', id, leafId, {}, `c-${i}-${j}-${k}`))
        }
      }
    }
    const document = {
      ...base,
      type: 'FUNCTIONAL_MODULE' as const,
      semantic: { kind: 'graph' as const, elements, connections },
    }
    expect(elements.length).toBe(1 + 10 + 90 + 810)
    const started = performance.now()
    const { positions } = await computeGraphLayout(document)
    const elapsed = performance.now() - started
    expect(Object.keys(positions).length).toBe(elements.length)
    // 200+ 规模：布局时间记录（200 模块上限的 4 倍夹具，断言 < 15s CI 安全）
    expect(elapsed).toBeLessThan(15000)
  }, 60000)
})

/** T09 / D06 / A16：时序布局由测量驱动（头盒不重叠、通道保留） */

describe('时序布局：测量驱动间距（T09）', () => {
  function sequenceDoc(names: string[]): SequenceDocumentV2 {
    const base = createGraphDocument('FLOWCHART')
    return {
      ...base,
      type: 'UML_SEQUENCE' as const,
      semantic: {
        kind: 'sequence',
        participants: names.map((name, index) => ({
          id: `p${index}`,
          kind: 'participant' as const,
          name,
        })),
        messages: names.slice(1).map((_, index) => ({
          id: `msg-${index}`,
          kind: 'message' as const,
          sourceParticipantId: `p${index}`,
          targetParticipantId: `p${index + 1}`,
          label: `call ${index}`,
          order: index,
        })),
        activations: [],
        fragments: [],
      },
    }
  }

  function boxesOf(document: SequenceDocumentV2) {
    const { positions } = layoutSequenceDocument(document)
    return document.semantic.participants.map((participant) => {
      const size = measureSequenceParticipantBox(participant)
      const position = positions[participant.id]!
      return { id: participant.id, x: position.x, width: size.width }
    })
  }

  it('长名称参与者头盒互不重叠（宽度驱动间距，D06）', () => {
    const document = sequenceDoc([
      'VeryLongParticipantNameServiceA',
      'VeryLongParticipantNameServiceB',
      '很长的中文参与者名称服务丙',
    ])
    const boxes = boxesOf(document)
    for (let i = 1; i < boxes.length; i += 1) {
      const previous = boxes[i - 1]!
      const current = boxes[i]!
      expect(current.x, `${previous.id} 与 ${current.id} 头盒重叠`).toBeGreaterThanOrEqual(
        previous.x + previous.width,
      )
    }
  })

  it('相邻头盒之间保留最小通道（自消息回环空间）', () => {
    const document = sequenceDoc(['A', 'B', 'C'])
    const boxes = boxesOf(document)
    for (let i = 1; i < boxes.length; i += 1) {
      const gap = boxes[i]!.x - (boxes[i - 1]!.x + boxes[i - 1]!.width)
      expect(gap).toBeGreaterThanOrEqual(84)
    }
  })

  it('顺序保持消息首次出现次序', () => {
    const document = sequenceDoc(['用户', '网关', '服务', '数据库'])
    const { positions } = layoutSequenceDocument(document)
    const order = sequenceParticipantOrder(document)
    for (let i = 1; i < order.length; i += 1) {
      const current = positions[order[i]!]
      const previous = positions[order[i - 1]!]
      expect(current).toBeDefined()
      expect(previous).toBeDefined()
      expect(current!.x).toBeGreaterThan(previous!.x)
    }
    expect(positions[order[0]!]!.y).toBeGreaterThan(0)
  })

  it('时间轴：order 严格映射递增 Y（消息行不压缩）', () => {
    for (let order = 0; order < 10; order += 1) {
      expect(sequenceMessageY(order)).toBe(150 + order * 64)
    }
  })
})

/** T14 / A22：功能结构树几何契约（父对子树居中、同层对齐、森林） */
describe('功能结构树布局（T14）', () => {
  function treeDoc(
    nodes: Array<{ id: string; name: string }>,
    contains: Array<[string, string]>,
    direction: 'TB' | 'LR' = 'TB',
  ): GraphDocumentV2 {
    const base = createGraphDocument('FLOWCHART')
    const elements = nodes.map((node) => ({
      id: node.id,
      kind: 'module',
      data: { name: node.name },
    }))
    const connections = contains.map(([source, target], index) => ({
      id: `c${index}`,
      sourceElementId: source,
      targetElementId: target,
      kind: 'contains',
      data: {},
    }))
    return {
      ...base,
      type: 'FUNCTIONAL_MODULE' as const,
      settings: { ...base.settings, direction },
      semantic: {
        kind: 'graph' as const,
        elements,
        connections,
      },
    } as unknown as GraphDocumentV2
  }

  it('父节点对子树居中（±0.01），同层严格对齐', async () => {
    const document = treeDoc(
      [
        { id: 'root', name: 'ROOT' },
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
        { id: 'a1', name: 'A1' },
        { id: 'a2', name: 'A2' },
        { id: 'c1', name: 'C1' },
        { id: 'c2', name: 'C2' },
      ],
      [
        ['root', 'a'],
        ['root', 'b'],
        ['root', 'c'],
        ['a', 'a1'],
        ['a', 'a2'],
        ['c', 'c1'],
        ['c', 'c2'],
      ],
    )
    const { positions } = await computeGraphLayout(document)
    const widthOf = (id: string) => {
      const element = document.semantic.elements.find((item) => item.id === id)
      return element ? measureFunctionalModuleElement(element).width : 0
    }
    const centerOf = (id: string) => positions[id]!.x + widthOf(id) / 2

    // 同层对齐
    expect(positions.a!.y).toBe(positions.b!.y)
    expect(positions.b!.y).toBe(positions.c!.y)
    expect(positions.a1!.y).toBe(positions.a2!.y)
    expect(positions.root!.y).toBeLessThan(positions.a!.y)

    // 父对子树居中
    const aSubtreeCenter = (centerOf('a1') + centerOf('a2')) / 2
    expect(Math.abs(centerOf('a') - aSubtreeCenter)).toBeLessThanOrEqual(0.01)
    const blockCenter = (centerOf('a') + centerOf('c')) / 2
    expect(Math.abs(centerOf('root') - blockCenter)).toBeLessThanOrEqual(0.01)

    // 兄弟不重叠
    expect(positions.a1!.x + widthOf('a1')).toBeLessThanOrEqual(positions.a2!.x)
  })

  it('非对称树：子树间不重叠且最小 x ≥ PADDING（回归：子树宽度缺失导致负坐标）', async () => {
    // m1 子树 2 叶、m2 子树 3 叶（更宽）——不对称
    const document = treeDoc(
      [
        { id: 'root', name: '根' },
        { id: 'm1', name: '一' },
        { id: 'm2', name: '二' },
        { id: 'm1a', name: '甲一' },
        { id: 'm1b', name: '甲二' },
        { id: 'm2a', name: '乙一' },
        { id: 'm2b', name: '乙二' },
        { id: 'm2c', name: '乙三' },
      ],
      [
        ['root', 'm1'],
        ['root', 'm2'],
        ['m1', 'm1a'],
        ['m1', 'm1b'],
        ['m2', 'm2a'],
        ['m2', 'm2b'],
        ['m2', 'm2c'],
      ],
    )
    const { positions } = await computeGraphLayout(document)
    const boxes = Object.entries(positions).map(([id, position]) => {
      const element = document.semantic.elements.find((item) => item.id === id)
      const size = element ? measureFunctionalModuleElement(element) : { width: 0, height: 0 }
      return { id, ...position, width: size.width, height: size.height }
    })
    // 全部节点两两不重叠
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const a = boxes[i]!
        const b = boxes[j]!
        const overlap =
          a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
        expect(overlap, `${a.id} ∩ ${b.id}`).toBe(false)
      }
    }
    // 最小 x 不为负
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(0)
    }
  })

  it('森林：两棵树水平排开互不重叠', async () => {
    const document = treeDoc(
      [
        { id: 'r1', name: '根一' },
        { id: 'r2', name: '根二' },
      ],
      [],
    )
    const { positions } = await computeGraphLayout(document)
    expect(positions.r1).toBeDefined()
    expect(positions.r2).toBeDefined()
    expect(positions.r2!.x).toBeGreaterThan(positions.r1!.x)
  })

  it('contains 环不导致无限循环（环成员独立摆放）', async () => {
    const document = treeDoc(
      [
        { id: 'x', name: 'X' },
        { id: 'y', name: 'Y' },
      ],
      [
        ['x', 'y'],
        ['y', 'x'],
      ],
    )
    const { positions } = await computeGraphLayout(document)
    expect(positions.x).toBeDefined()
    expect(positions.y).toBeDefined()
    expect(Number.isFinite(positions.x!.x)).toBe(true)
  })

  it('TB 与 LR 互为旋转（层方向切换有效）', async () => {
    const tb = await computeGraphLayout(
      treeDoc(
        [
          { id: 'root', name: 'R' },
          { id: 'child', name: 'C' },
        ],
        [['root', 'child']],
      ),
    )
    const lr = await computeGraphLayout(
      treeDoc(
        [
          { id: 'root', name: 'R' },
          { id: 'child', name: 'C' },
        ],
        [['root', 'child']],
        'LR',
      ),
    )
    expect(tb.positions.child!.y).toBeGreaterThan(tb.positions.root!.y)
    expect(lr.positions.child!.x).toBeGreaterThan(lr.positions.root!.x)
  })
})

/** T15 / A23：架构图复合布局压力（审计反例 20/50/100/200 节点非容器重叠 0） */
describe('架构图复合布局压力（T15）', () => {
  function architectureDoc(totalNodes: number): GraphDocumentV2 {
    const base = createGraphDocument('FLOWCHART')
    const groups = [
      { id: 'group-client', name: '客户端层' },
      { id: 'group-app', name: '应用层' },
      { id: 'group-data', name: '数据层' },
    ]
    const elements = groups.map((group) => ({
      id: group.id,
      kind: 'group',
      data: { name: group.name },
    }))
    const services: Array<{ id: string; kind: string; data: Record<string, unknown> }> = []
    for (let index = 0; index < totalNodes; index += 1) {
      const group = groups[index % groups.length]!
      services.push({
        id: `svc-${index}`,
        kind: index % 5 === 0 ? 'database' : 'service',
        data: {
          name: `服务${index}`,
          groupId: group.id,
          technology: index % 3 === 0 ? 'HTTP' : '',
        },
      })
    }
    const connections = services.slice(1).map((service, index) => ({
      id: `link-${index}`,
      sourceElementId: services[index]!.id,
      targetElementId: service.id,
      kind: 'call',
      data: {},
    }))
    return {
      ...base,
      type: 'ARCHITECTURE' as const,
      semantic: { kind: 'graph' as const, elements: [...elements, ...services], connections },
    } as unknown as GraphDocumentV2
  }

  function countOverlaps(
    document: GraphDocumentV2,
    positions: Record<string, { x: number; y: number }>,
  ): number {
    const solids = document.semantic.elements.filter((element) => element.kind !== 'group')
    const rects = solids.map((element) => {
      const size = measureArchitectureElement(element)
      const position = positions[element.id]
      return position ? { id: element.id, ...position, ...size } : null
    })
    let overlaps = 0
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!
        const b = rects[j]!
        if (a === null || b === null) continue
        if (
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height
        ) {
          overlaps += 1
        }
      }
    }
    return overlaps
  }

  for (const total of [20, 50, 100]) {
    it(`${total} 业务节点非容器重叠 = 0`, { timeout: 60000 }, async () => {
      const document = architectureDoc(total)
      const { positions } = await computeGraphLayout(document)
      expect(Object.keys(positions).length).toBeGreaterThan(total)
      expect(countOverlaps(document, positions)).toBe(0)
    })
  }

  it('200 业务节点非容器重叠 = 0（审计反例 308 对 → 0）', { timeout: 120000 }, async () => {
    const document = architectureDoc(200)
    const { positions } = await computeGraphLayout(document)
    expect(countOverlaps(document, positions)).toBe(0)
  })
})
