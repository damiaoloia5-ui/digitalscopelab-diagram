import { describe, expect, it } from 'vitest'

import {
  erModelToDocument,
  parseDocumentV2,
  parseSqlToErModel,
  projectChen,
  type ChenGraph,
} from '@digitalscopelab/diagram-core'

import {
  chenComponents,
  computeChenFallbackLayout,
  computeChenLayout,
  packBlocks,
} from './chen-layout'

/**
 * V0.14 DEFERRED #2：Chen 布局增强（属性压缩 / 边排序 / 连通分量分块）。
 * 断言布局关键性质：分量不重叠、属性不离实体过远（紧凑）、输出确定性（两次运行同结果）。
 */

const ISLANDS_SQL = `
  CREATE TABLE a (id INT PRIMARY KEY, name VARCHAR(40));
  CREATE TABLE b (id INT PRIMARY KEY, aid INT, FOREIGN KEY (aid) REFERENCES a (id));
  CREATE TABLE c (id INT PRIMARY KEY, bid INT, FOREIGN KEY (bid) REFERENCES b (id));
  CREATE TABLE p (id INT PRIMARY KEY, name VARCHAR(40));
  CREATE TABLE q (id INT PRIMARY KEY, pid INT, FOREIGN KEY (pid) REFERENCES p (id));
  CREATE TABLE solo (id INT PRIMARY KEY, name VARCHAR(40));
`

const MANY_ATTRS_SQL = `
  CREATE TABLE big (
    id INT PRIMARY KEY,
    f01 INT, f02 INT, f03 INT, f04 INT, f05 INT, f06 INT,
    f07 INT, f08 INT, f09 INT, f10 INT, f11 INT
  );
`

const SELF_REF_SQL = `
  CREATE TABLE t (id INT PRIMARY KEY, pid INT, FOREIGN KEY (pid) REFERENCES t (id));
`

function buildGraph(sql: string): ChenGraph {
  return projectChen(parseDocumentV2(erModelToDocument(parseSqlToErModel(sql).model)))
}

/** 分量形状包围盒（实体/菱形/属性，半径与 chenBounds 同源） */
function componentBox(
  graph: ChenGraph,
  entityIds: string[],
  positions: Record<string, { x: number; y: number }>,
): { minX: number; minY: number; maxX: number; maxY: number } {
  const memberEntities = new Set(entityIds)
  const memberRelationships = new Set(
    graph.relationships
      .filter(
        (relationship) =>
          memberEntities.has(relationship.source.entityId) &&
          memberEntities.has(relationship.target.entityId),
      )
      .map((relationship) => relationship.id),
  )
  const memberAttributes = new Set(
    graph.attributes
      .filter((attribute) => {
        const owner = attribute.compositeParentId ?? attribute.ownerElementId
        return memberEntities.has(owner) || memberRelationships.has(owner)
      })
      .map((attribute) => attribute.id),
  )
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  const consider = (id: string, rx: number, ry: number): void => {
    const position = positions[id]
    if (position === undefined) return
    minX = Math.min(minX, position.x - rx)
    minY = Math.min(minY, position.y - ry)
    maxX = Math.max(maxX, position.x + rx)
    maxY = Math.max(maxY, position.y + ry)
  }
  for (const entity of graph.entities) {
    if (memberEntities.has(entity.id)) consider(entity.id, 110, 40)
  }
  for (const relationship of graph.relationships) {
    if (memberRelationships.has(relationship.id)) consider(relationship.id, 80, 46)
  }
  for (const attribute of graph.attributes) {
    if (memberAttributes.has(attribute.id)) consider(attribute.id, 86, 42)
  }
  return { minX, minY, maxX, maxY }
}

function boxesDisjoint(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  b: { minX: number; minY: number; maxX: number; maxY: number },
): boolean {
  return a.maxX <= b.minX || b.maxX <= a.minX || a.maxY <= b.minY || b.maxY <= a.minY
}

describe('chenComponents（连通分量）', () => {
  it('非连通子图按关联关系正确划分（自环跟随实体）', () => {
    const graph = buildGraph(ISLANDS_SQL + SELF_REF_SQL)
    const components = chenComponents(graph)
    expect(components.map((component) => component.entityIds.length)).toEqual([3, 2, 1, 1])
    const abc = components[0]?.entityIds
    expect(abc).toContain('entity-a')
    expect(abc).toContain('entity-b')
    expect(abc).toContain('entity-c')
    const pq = components[1]?.entityIds
    expect(pq).toContain('entity-p')
    expect(pq).toContain('entity-q')
  })

  it('同输入同输出（顺序稳定：实体数降序、首 id 升序）', () => {
    const graph = buildGraph(ISLANDS_SQL)
    expect(chenComponents(graph)).toEqual(chenComponents(buildGraph(ISLANDS_SQL)))
  })
})

describe('packBlocks（shelf 装箱）', () => {
  it('行内排布尊重间距，超预算换行且行高推进', () => {
    const offsets = packBlocks(
      [
        { width: 150, height: 50 },
        { width: 100, height: 60 },
        { width: 120, height: 40 },
      ],
      10,
      12,
      200,
    )
    expect(offsets).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 62 }, // 160+100 > 200 → 换行，行高 50 + gap 12
      { x: 0, y: 134 }, // 110+120 > 200 → 再换行，行高 60 + gap 12
    ])
  })

  it('空输入与单块', () => {
    expect(packBlocks([], 10, 10, 100)).toEqual([])
    expect(packBlocks([{ width: 80, height: 40 }], 10, 10, 100)).toEqual([{ x: 0, y: 0 }])
  })
})

describe('computeChenFallbackLayout（回退布局：分块 + 属性压缩 + 边排序）', () => {
  it('非连通分量各自分块，包围盒互不重叠', () => {
    const graph = buildGraph(ISLANDS_SQL)
    const { positions } = computeChenFallbackLayout(
      parseDocumentV2(erModelToDocument(parseSqlToErModel(ISLANDS_SQL).model)),
    )
    const components = chenComponents(graph)
    for (let i = 0; i < components.length; i += 1) {
      for (let j = i + 1; j < components.length; j += 1) {
        const a = componentBox(graph, components[i]?.entityIds ?? [], positions)
        const b = componentBox(graph, components[j]?.entityIds ?? [], positions)
        expect(boxesDisjoint(a, b)).toBe(true)
      }
    }
  })

  it('多属性实体：属性不离实体过远（紧凑环绕）且属性间不重叠', () => {
    const document = parseDocumentV2(erModelToDocument(parseSqlToErModel(MANY_ATTRS_SQL).model))
    const graph = projectChen(document)
    const { positions } = computeChenFallbackLayout(document)
    const owner = positions['entity-big'] as { x: number; y: number }
    expect(positions['entity-big']).toBeDefined()
    // 12 属性 → planRings [5, 7]：内环 R=116（轨道 x≈194）、外环 R=228（轨道 x≈306）；
    // 避让外扩兜底最多 24 步 ×34px，但正常空旷场景远小于此——上界 430 覆盖少量避让。
    const distances = graph.attributes.map(
      (attribute) => positions[attribute.id] as { x: number; y: number },
    )
    expect(distances).toHaveLength(12)
    const dxAll = distances.map((position) => Math.abs(position.x - owner.x))
    const dyAll = distances.map((position) => Math.abs(position.y - owner.y))
    // 属性压缩：存在内环属性（单环外扩的旧行为会把全部属性放到 ≥368 处）
    expect(Math.min(...dxAll)).toBeLessThanOrEqual(250)
    // 不离实体过远：全部属性在紧凑上界内
    expect(Math.max(...dxAll)).toBeLessThanOrEqual(430)
    expect(Math.max(...dyAll)).toBeLessThanOrEqual(340)
    // 属性椭圆两两不重叠（近似盒 2*rx=156、2*ry=68，留 4px 误差）
    for (let i = 0; i < distances.length; i += 1) {
      for (let j = i + 1; j < distances.length; j += 1) {
        const a = distances[i] as { x: number; y: number }
        const b = distances[j] as { x: number; y: number }
        const overlapX = Math.abs(a.x - b.x) < 152
        const overlapY = Math.abs(a.y - b.y) < 64
        expect(overlapX && overlapY).toBe(false)
      }
    }
    // 属性不压实体（碰撞模型与实现同源：实体 95/40 + 椭圆 78/34）
    for (const position of distances) {
      expect(
        Math.abs(position.x - owner.x) < 95 + 78 && Math.abs(position.y - owner.y) < 40 + 34,
      ).toBe(false)
    }
  })

  it('自环关系菱形不压实体（确定性中点退化的修复）', () => {
    const document = parseDocumentV2(erModelToDocument(parseSqlToErModel(SELF_REF_SQL).model))
    const { positions } = computeChenFallbackLayout(document)
    const entity = positions['entity-t'] as { x: number; y: number }
    const diamondKey =
      Object.keys(positions).find(
        (id) => id.includes('relation') || id.startsWith('chen-relation'),
      ) ?? ''
    const diamond = positions[diamondKey] as { x: number; y: number }
    expect(positions['entity-t']).toBeDefined()
    expect(positions[diamondKey]).toBeDefined()
    const separated =
      Math.abs(diamond.x - entity.x) >= 95 + 104 || Math.abs(diamond.y - entity.y) >= 40 + 60
    expect(separated).toBe(true)
  })

  it('输出确定性：两次运行结果完全一致', () => {
    const document = parseDocumentV2(erModelToDocument(parseSqlToErModel(ISLANDS_SQL).model))
    expect(computeChenFallbackLayout(document)).toEqual(computeChenFallbackLayout(document))
  })
})

describe('computeChenLayout（ELK 主路径：分块布局）', () => {
  it('非连通分量分块后互不重叠，全部形状获得有限坐标', async () => {
    const document = parseDocumentV2(erModelToDocument(parseSqlToErModel(ISLANDS_SQL).model))
    const graph = projectChen(document)
    const { positions } = await computeChenLayout(document)
    for (const id of [
      ...graph.entities.map((entity) => entity.id),
      ...graph.relationships.map((relationship) => relationship.id),
      ...graph.attributes.map((attribute) => attribute.id),
    ]) {
      const position = positions[id] as { x: number; y: number }
      expect(position).toBeDefined()
      expect(Number.isFinite(position.x)).toBe(true)
      expect(Number.isFinite(position.y)).toBe(true)
    }
    const components = chenComponents(graph)
    for (let i = 0; i < components.length; i += 1) {
      for (let j = i + 1; j < components.length; j += 1) {
        const a = componentBox(graph, components[i]?.entityIds ?? [], positions)
        const b = componentBox(graph, components[j]?.entityIds ?? [], positions)
        expect(boxesDisjoint(a, b)).toBe(true)
      }
    }
  }, 30000)

  it('输出确定性：两次运行同结果', async () => {
    const document = parseDocumentV2(erModelToDocument(parseSqlToErModel(ISLANDS_SQL).model))
    const first = await computeChenLayout(document)
    const second = await computeChenLayout(document)
    expect(first).toEqual(second)
  }, 30000)
})
