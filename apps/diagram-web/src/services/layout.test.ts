import { describe, expect, it } from 'vitest'

import {
  erModelToDocument,
  parseDocument,
  parseSqlToErModel,
  type DiagramDocument,
} from '@digitalscopelab/diagram-core'

import { measureEntityNode } from '../components/er/measure'
import { computeLayout } from './layout'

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
`

function buildDocument(): DiagramDocument {
  return parseDocument(erModelToDocument(parseSqlToErModel(SQL).model))
}

function hasOverlaps(
  document: DiagramDocument,
  positions: Map<string, { x: number; y: number }>,
): boolean {
  const boxes = document.nodes.map((node) => {
    const metrics = measureEntityNode(node)
    const position = positions.get(node.id) ?? node.position
    return { x: position.x, y: position.y, width: metrics.width, height: metrics.height }
  })

  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]
      const b = boxes[j]
      if (a === undefined || b === undefined) continue
      const overlapX = a.x < b.x + b.width && b.x < a.x + a.width
      const overlapY = a.y < b.y + b.height && b.y < a.y + a.height
      if (overlapX && overlapY) return true
    }
  }
  return false
}

describe('computeLayout', () => {
  it('所有节点获得有限坐标且互不重叠（LR）', async () => {
    const document = buildDocument()
    const { positions } = await computeLayout(document, 'LR')

    expect(positions.size).toBe(document.nodes.length)
    for (const node of document.nodes) {
      const position = positions.get(node.id)
      expect(position).toBeDefined()
      expect(Number.isFinite(position?.x)).toBe(true)
      expect(Number.isFinite(position?.y)).toBe(true)
    }
    expect(hasOverlaps(document, positions)).toBe(false)
  })

  it('LR 方向：被引用表位于引用表左侧（层级正确）', async () => {
    const document = buildDocument()
    const { positions } = await computeLayout(document, 'LR')
    const teachers = positions.get('entity-teachers')
    const courses = positions.get('entity-courses')
    expect(teachers).toBeDefined()
    expect(courses).toBeDefined()
    expect((teachers?.x ?? 0) + 100).toBeLessThanOrEqual(courses?.x ?? 0)
  })

  it('TB 方向：层级沿 y 轴展开', async () => {
    const document = buildDocument()
    const { positions } = await computeLayout(document, 'TB')
    const teachers = positions.get('entity-teachers')
    const courses = positions.get('entity-courses')
    expect((teachers?.y ?? 0) + 60).toBeLessThanOrEqual(courses?.y ?? 0)
  })

  it('布局结果写回后仍是合法文档', async () => {
    const document = buildDocument()
    const { positions } = await computeLayout(document, 'LR')
    const next: DiagramDocument = {
      ...document,
      nodes: document.nodes.map((node) => ({
        ...node,
        position: positions.get(node.id) ?? node.position,
      })),
    }
    expect(() => parseDocument(next)).not.toThrow()
  })

  it('较大图（12 实体）布局稳定完成', async () => {
    let sql = ''
    for (let index = 0; index < 12; index += 1) {
      const fk =
        index > 0
          ? `, t${index - 1}_id INT, FOREIGN KEY (t${index - 1}_id) REFERENCES t${index - 1} (id)`
          : ''
      sql += `CREATE TABLE t${index} (id BIGINT PRIMARY KEY, name VARCHAR(40)${fk});\n`
    }
    const document = parseDocument(erModelToDocument(parseSqlToErModel(sql).model))
    const { positions } = await computeLayout(document, 'LR')
    expect(positions.size).toBe(12)
    expect(hasOverlaps(document, positions)).toBe(false)
  }, 20000)
})
