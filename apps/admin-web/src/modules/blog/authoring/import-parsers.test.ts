// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import {
  buildImportStats,
  detectScannedPdf,
  htmlToMarkdown,
  parseMarkdownFrontmatter,
  previewMatrix,
  rebuildPdfMarkdown,
  worksheetToMarkdown,
  type PdfPageText,
} from './import-parsers'

/* ---------------- Markdown frontmatter ---------------- */

describe('parseMarkdownFrontmatter（简易 YAML）', () => {
  it('解析已知字段（含行内 tags 列表）并剥离正文', () => {
    const raw = [
      '---',
      'title: 我的文章',
      'slug: my-post',
      'tags: [vue, testing]',
      'category: 前端',
      'series: server-series',
      'description: 一段描述',
      'locale: zh-CN',
      '---',
      '',
      '# 正文标题',
      '',
      '内容。',
    ].join('\n')

    const result = parseMarkdownFrontmatter(raw)
    expect(result.fields.title).toBe('我的文章')
    expect(result.fields.slug).toBe('my-post')
    expect(result.fields.tags).toEqual(['vue', 'testing'])
    expect(result.fields.category).toBe('前端')
    expect(result.fields.series).toBe('server-series')
    expect(result.fields.locale).toBe('zh-CN')
    expect(result.content.startsWith('# 正文标题')).toBe(true)
    expect(result.warnings).toHaveLength(0)
  })

  it('块列表 tags + 引号值 + 未知字段进 warnings 不丢', () => {
    const raw = [
      '---',
      'title: "Quoted Title"',
      'tags:',
      '  - alpha',
      '  - beta',
      'custom_field: 42',
      'date: 2024-01-01',
      '---',
      '正文',
    ].join('\n')

    const result = parseMarkdownFrontmatter(raw)
    expect(result.fields.title).toBe('Quoted Title')
    expect(result.fields.tags).toEqual(['alpha', 'beta'])
    expect(result.warnings.some((w) => w.includes('custom_field=42'))).toBe(true)
    expect(result.warnings.some((w) => w.includes('date=2024-01-01'))).toBe(true)
    expect(result.content).toBe('正文')
  })

  it('无 frontmatter / 未闭合 --- 的兜底', () => {
    expect(parseMarkdownFrontmatter('# 普通文档').content).toBe('# 普通文档')
    const unclosed = parseMarkdownFrontmatter('---\ntitle: x\n正文没有闭合')
    expect(unclosed.warnings.length).toBeGreaterThan(0)
    expect(unclosed.content).toContain('正文没有闭合')
  })
})

/* ---------------- HTML → Markdown（DOCX/HTML/URL 共用） ---------------- */

describe('htmlToMarkdown（mammoth/浏览器 HTML → markdown）', () => {
  it('基础语义映射：标题/段落/加粗/斜体/链接/图片', () => {
    const html = [
      '<h1>标题一</h1>',
      '<p>段落带<strong>加粗</strong>与<em>斜体</em>。</p>',
      '<p><a href="https://example.com">链接文字</a></p>',
      '<p><img src="/api/v1/media/abc.png" alt="截图" /></p>',
    ].join('')
    const { markdown } = htmlToMarkdown(html)
    expect(markdown).toContain('# 标题一')
    expect(markdown).toContain('**加粗**')
    expect(markdown).toContain('*斜体*')
    expect(markdown).toContain('[链接文字](https://example.com)')
    expect(markdown).toContain('![截图](/api/v1/media/abc.png)')
  })

  it('列表（含嵌套）、引用、代码块、表格', () => {
    const html = [
      '<ul><li>一项</li><li>二项<ul><li>嵌套</li></ul></li></ul>',
      '<ol><li>第一步</li><li>第二步</li></ol>',
      '<blockquote><p>引用内容</p></blockquote>',
      '<pre><code class="language-ts">const a = 1</code></pre>',
      '<table><tr><th>列A</th><th>列B</th></tr><tr><td>a|1</td><td>b</td></tr></table>',
    ].join('')
    const { markdown } = htmlToMarkdown(html)
    expect(markdown).toContain('- 一项')
    expect(markdown).toContain('  - 嵌套')
    expect(markdown).toContain('1. 第一步')
    expect(markdown).toContain('> 引用内容')
    expect(markdown).toContain('```ts\nconst a = 1\n```')
    expect(markdown).toContain('| 列A | 列B |')
    expect(markdown).toContain('| --- | --- |')
    expect(markdown).toContain('a\\|1')
  })

  it('script/style 与白名单外标签剥除，colspan 进 warnings', () => {
    const html = [
      '<script>alert(1)</script>',
      '<p>保留<span style="color:red">文字</span></p>',
      '<table><tr><td colspan="2">合并</td></tr></table>',
    ].join('')
    const { markdown, warnings } = htmlToMarkdown(html)
    expect(markdown).not.toContain('alert')
    expect(markdown).toContain('保留文字')
    expect(warnings.some((w) => w.includes('colspan'))).toBe(true)
  })
})

/* ---------------- XLSX 区域 → markdown 表格 ---------------- */

describe('worksheetToMarkdown / previewMatrix', () => {
  const rows = [
    ['名称', '数量', '备注'],
    ['苹果', '3', 'a|b'],
    ['香蕉', '5', 'ok'],
    ['樱桃', '7', 'x'],
  ]

  it('区域选择 + 竖线转义 + 表头分隔行', () => {
    const table = worksheetToMarkdown(rows, {
      fromRow: 0,
      toRow: 2,
      fromCol: 0,
      toCol: 1,
    })
    expect(table.split('\n')).toEqual([
      '| 名称 | 数量 |',
      '| --- | --- |',
      '| 苹果 | 3 |',
      '| 香蕉 | 5 |',
    ])
    expect(worksheetToMarkdown(rows, { fromRow: 0, toRow: 2, fromCol: 2, toCol: 2 })).toContain(
      'a\\|b',
    )
  })

  it('越界区域安全收敛；空区域返回空串', () => {
    expect(worksheetToMarkdown(rows, { fromRow: 10, toRow: 20, fromCol: 0, toCol: 2 })).toBe('')
    expect(worksheetToMarkdown([], { fromRow: 0, toRow: 5, fromCol: 0, toCol: 2 })).toBe('')
  })

  it('预览矩阵截取 20×20', () => {
    const wide = Array.from({ length: 30 }, (_, r) =>
      Array.from({ length: 30 }, (_, c) => `${r}-${c}`),
    )
    const preview = previewMatrix(wide)
    expect(preview).toHaveLength(20)
    expect(preview[0]).toHaveLength(20)
  })
})

/* ---------------- PDF 段落重建 ---------------- */

function page(
  items: Array<{ str: string; y: number; x?: number; h?: number }>,
  pageNumber = 1,
): PdfPageText {
  return {
    pageNumber,
    pieces: items.map((item) => ({
      str: item.str,
      y: item.y,
      x: item.x ?? 0,
      height: item.h ?? 10,
    })),
  }
}

describe('rebuildPdfMarkdown（字号启发式标题 + 段落重建）', () => {
  it('大字号行识别为标题，句号断段，跨行接续', () => {
    const pages = [
      page([
        { str: '第一章 基础', y: 700, h: 13 },
        { str: '这是第一段的开始，', y: 650 },
        { str: '并在句号结束。', y: 635 },
        { str: '第二段从这里开始。', y: 600 },
      ]),
    ]
    const markdown = rebuildPdfMarkdown(pages)
    expect(markdown).toContain('## 第一章 基础')
    expect(markdown).toContain('这是第一段的开始， 并在句号结束。')
    expect(markdown).toContain('第二段从这里开始。')
  })

  it('更大字号（>1.4×）识别为 H1；空内容返回空串', () => {
    const markdown = rebuildPdfMarkdown([
      page([
        { str: '书名', y: 700, h: 20 },
        { str: '正文。', y: 650, h: 10 },
      ]),
    ])
    expect(markdown).toContain('# 书名')
    expect(rebuildPdfMarkdown([page([])])).toBe('')
  })

  it('扫描检测：平均每页字符 < 100 → 提示；正常密度 → null', () => {
    const scanned = detectScannedPdf([page([{ str: ' ', y: 100 }])])
    expect(scanned).toContain('疑似扫描 PDF')
    const normal = detectScannedPdf([
      page(
        Array.from({ length: 20 }, (_, i) => ({
          str: `内容片段${i}文字文字文字`,
          y: 700 - i * 12,
        })),
      ),
    ])
    expect(normal).toBeNull()
  })
})

/* ---------------- 导入统计 ---------------- */

describe('buildImportStats', () => {
  it('首个 H1 作为标题候选 + 图片/表格/代码块计数', () => {
    const md = [
      '# 导入标题',
      '',
      '![图一](/a.png) ![图二](/b.png)',
      '',
      '| a | b |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '```ts',
      'const x = 1',
      '```',
    ].join('\n')
    const stats = buildImportStats(md)
    expect(stats.title).toBe('导入标题')
    expect(stats.images).toBe(2)
    expect(stats.tables).toBe(1)
    expect(stats.codeBlocks).toBe(1)
    expect(buildImportStats('无标题正文').title).toBeNull()
  })
})
