import { describe, expect, it } from 'vitest'

import {
  erModelToDocument,
  parseDocument,
  parseSqlToErModel,
  serializeDocument,
} from '@digitalscopelab/diagram-core'

import { buildSvg, computeBounds, xmlEscape } from './export'

function sampleDocument() {
  return parseDocument(
    erModelToDocument(
      parseSqlToErModel(`
      CREATE TABLE users (id BIGINT PRIMARY KEY, name VARCHAR(50) NOT NULL);
      CREATE TABLE orders (
        id BIGINT PRIMARY KEY,
        user_id BIGINT,
        FOREIGN KEY (user_id) REFERENCES users (id)
      );
    `).model,
      { name: '用户订单' },
    ),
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
    const svg = buildSvg(sampleDocument())
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg).toContain('>users<')
    expect(svg).toContain('>orders<')
    expect(svg).toContain('PK</text>')
    expect(svg).toContain('FK</text>')
    expect(svg).toContain('<path d="M')
    expect(svg.endsWith('</svg>')).toBe(true)
  })

  it('用户内容被转义（防 SVG 注入）', () => {
    const document = parseDocument(
      erModelToDocument({
        entities: [
          {
            name: 'evil<script>',
            fields: [
              {
                name: 'x"onload="bad',
                type: 'INT',
                nullable: false,
                primaryKey: true,
                unique: false,
                autoIncrement: false,
              },
            ],
          },
        ],
        relations: [],
      }),
    )
    const svg = buildSvg(document)
    expect(svg).not.toContain('<script>')
    expect(svg).not.toContain('onload="bad')
    expect(svg).toContain('&lt;script&gt;')
  })

  it('导出后重新导入（JSON 往返语义）不受影响', () => {
    const document = sampleDocument()
    const roundtrip = parseDocument(JSON.parse(serializeDocument(document)))
    expect(roundtrip.nodes).toHaveLength(document.nodes.length)
  })
})

describe('computeBounds', () => {
  it('边界包含全部节点并留白', () => {
    const bounds = computeBounds(sampleDocument())
    expect(bounds.width).toBeGreaterThan(300)
    expect(bounds.height).toBeGreaterThan(100)
  })

  it('空文档返回安全缺省', () => {
    const bounds = computeBounds({
      ...sampleDocument(),
      nodes: [],
      edges: [],
    })
    expect(bounds.width).toBeGreaterThan(0)
  })
})
