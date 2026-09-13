import { describe, expect, it } from 'vitest'

import {
  parseJavaToClassDiagram,
  parseFlowchartScript,
  parseSqlToErModel,
} from '@digitalscopelab/diagram-core'

import { FLOWCHART_EXAMPLES, JAVA_EXAMPLES, SQL_EXAMPLES } from './examples'

/** Phase 6.4.3：示例库契约——每条示例必须能被对应解析器真实解析出内容 */

describe('examples library parses for real', () => {
  it.each(SQL_EXAMPLES)('SQL 示例 $id 解析出实体与关系', ({ id, source }) => {
    const result = parseSqlToErModel(source)
    expect(result.model.entities.length, `SQL ${id} entities`).toBeGreaterThanOrEqual(3)
    expect(result.model.relations.length, `SQL ${id} relationships`).toBeGreaterThanOrEqual(2)
    expect(result.parseIssues, `SQL ${id} fully parsed（无被跳过语句）`).toHaveLength(0)
  })

  it.each(JAVA_EXAMPLES)('Java 示例 $id 解析出类图元素', ({ id, source }) => {
    const parsed = parseJavaToClassDiagram(source)
    expect(parsed.elements.length, `Java ${id} elements`).toBeGreaterThanOrEqual(3)
    expect(parsed.connections.length, `Java ${id} connections`).toBeGreaterThanOrEqual(2)
  })

  it.each(FLOWCHART_EXAMPLES)('流程脚本示例 $id 解析出节点与连线', ({ id, source }) => {
    const parsed = parseFlowchartScript(source)
    expect(parsed.elements.length, `flowchart ${id} elements`).toBeGreaterThanOrEqual(5)
    expect(parsed.connections.length, `flowchart ${id} connections`).toBeGreaterThanOrEqual(5)
  })
})
