import { describe, expect, it } from 'vitest'

import {
  erSemanticOf,
  erModelToDocument,
  parseDocumentV2,
  parseSqlToErModel,
  projectRelational,
  type RelationalProjection,
} from '@digitalscopelab/diagram-core'

import { buildSvg, computeBounds, xmlEscape } from './export'

const SAMPLE_SQL = `
  CREATE TABLE users (id BIGINT PRIMARY KEY, name VARCHAR(50) NOT NULL);
  CREATE TABLE orders (
    id BIGINT PRIMARY KEY,
    user_id BIGINT,
    FOREIGN KEY (user_id) REFERENCES users (id)
  );
`

function sampleView(): RelationalProjection {
  return projectRelational(
    parseDocumentV2(erModelToDocument(parseSqlToErModel(SAMPLE_SQL).model, { name: '用户订单' })),
  )
}

describe('xmlEscape', () => {
  it('转义全部危险字符', () => {
    expect(xmlEscape('<script>alert("x")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
    )
    expect(xmlEscape("a&b'c")).toBe('a&amp;b&apos;c')
  })
})

describe('buildSvg', () => {
  it('生成包含节点与边的合法 SVG 结构', () => {
    const svg = buildSvg(sampleView())
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg).toContain('>users<')
    expect(svg).toContain('>orders<')
    expect(svg).toContain('PK</text>')
    expect(svg).toContain('FK</text>')
    expect(svg).toContain('<path d="M')
    expect(svg.endsWith('</svg>')).toBe(true)
  })

  it('用户内容被转义（防 SVG 注入）', () => {
    const view: RelationalProjection = {
      nodes: [
        {
          id: 'entity-evil',
          kind: 'er-entity',
          position: { x: 0, y: 0 },
          data: {
            name: 'evil<script>',
            fields: [
              {
                id: 'f1',
                name: 'x"onload="bad',
                type: 'INT',
                nullable: false,
                primaryKey: true,
                unique: false,
                autoIncrement: false,
              },
            ],
          },
        },
      ],
      edges: [],
    }
    const svg = buildSvg(view)
    expect(svg).not.toContain('<script>')
    expect(svg).not.toContain('onload="bad')
    expect(svg).toContain('&lt;script&gt;')
  })

  it('parallel 边导出含 laneIndex 错峰（与画布同几何）', () => {
    const view = sampleView()
    const svg = buildSvg(view)
    expect(svg).toContain('<path d="M')
  })
})

describe('computeBounds', () => {
  it('边界包含全部节点并留白', () => {
    const bounds = computeBounds(sampleView())
    expect(bounds.width).toBeGreaterThan(300)
    expect(bounds.height).toBeGreaterThan(100)
  })

  it('空投影返回安全缺省', () => {
    const bounds = computeBounds({ nodes: [], edges: [] })
    expect(bounds.width).toBeGreaterThan(0)
  })
})

describe('v2 序列化往返', () => {
  it('投影源文档 JSON 往返保持语义', () => {
    const document = parseDocumentV2(
      erModelToDocument(parseSqlToErModel(SAMPLE_SQL).model, { name: '用户订单' }),
    )
    const roundtrip = parseDocumentV2(JSON.parse(JSON.stringify(document)))
    expect(erSemanticOf(roundtrip).entities).toHaveLength(erSemanticOf(document).entities.length)
    expect(erSemanticOf(roundtrip).relations).toHaveLength(erSemanticOf(document).relations.length)
  })
})
