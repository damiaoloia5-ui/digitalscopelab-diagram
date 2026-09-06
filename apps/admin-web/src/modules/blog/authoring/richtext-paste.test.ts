// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import {
  cleanPastedHtml,
  htmlContainsTable,
  isOfficeHtml,
  looksLikeCodeText,
  sanitizeUrl,
  tsvToMarkdownTable,
} from './richtext-paste'

/**
 * 粘贴清洗测试：cleanPastedHtml 依赖 DOMParser（happy-dom 提供），
 * TSV/代码判定与 URL 净化为纯函数。
 */

describe('cleanPastedHtml（富文本粘贴白名单清洗）', () => {
  it('保留 b/i/u/a/列表语义，剥 span style 与 class', () => {
    const html =
      `<p class="MsoNormal" style="margin:0"><b>粗</b> <i>斜</i> <u>下划线</u> ` +
      `<span style="color:red;background:yellow">垃圾 span</span> ` +
      `<a href="https://example.com" class="link" style="font-size:12px">链接</a></p>`
    const cleaned = cleanPastedHtml(html)
    expect(cleaned).toContain('<b>粗</b>')
    expect(cleaned).toContain('<i>斜</i>')
    expect(cleaned).toContain('<u>下划线</u>')
    expect(cleaned).toContain('href="https://example.com"')
    expect(cleaned).not.toContain('style=')
    expect(cleaned).not.toContain('class=')
    expect(cleaned).toContain('垃圾 span')
  })

  it('表格语义保留（th/td/colspan），script/style 整删', () => {
    const html = [
      '<table><thead><tr><th>名称</th><th colspan="2">值</th></tr></thead>',
      '<tbody><tr><td>a</td><td colspan="2">1</td></tr></tbody></table>',
      '<script>alert(1)</script>',
      '<style>.x{}</style>',
    ].join('')
    const cleaned = cleanPastedHtml(html)
    expect(cleaned).toContain('<table>')
    expect(cleaned).toContain('<th>名称</th>')
    expect(cleaned).toContain('colspan="2"')
    expect(cleaned).not.toContain('script')
    expect(cleaned).not.toContain('<style')
    expect(cleaned).not.toContain('alert(1)')
  })

  it('未知标签剥壳保文本；注释剥除；data-ds-* 白名单属性保留', () => {
    const html =
      '<div><section>正文<!-- note --><font color="red">旧字体</font></section>' +
      '<span data-ds-color="#e03131" class="c">红</span></div>'
    const cleaned = cleanPastedHtml(html)
    expect(cleaned).toContain('正文')
    expect(cleaned).toContain('旧字体')
    expect(cleaned).not.toContain('<!--')
    expect(cleaned).toContain('data-ds-color="#e03131"')
    expect(cleaned).not.toContain('class=')
    expect(cleaned).not.toContain('<div')
    expect(cleaned).not.toContain('<section')
    expect(cleaned).not.toContain('<font')
  })

  it('javascript: 链接与图片 src 被剥离', () => {
    const cleaned = cleanPastedHtml(
      '<p><a href="javascript:alert(1)">点我</a><img src="javascript:x" alt="图"></p>',
    )
    expect(cleaned).not.toContain('javascript:')
    expect(cleaned).toContain('点我')
    expect(cleaned).toContain('alt="图"')
  })
})

describe('sanitizeUrl', () => {
  it('放行 http/https/相对路径/锚点', () => {
    expect(sanitizeUrl('https://a.com')).toBe('https://a.com')
    expect(sanitizeUrl('/img.png')).toBe('/img.png')
    expect(sanitizeUrl('#anchor')).toBe('#anchor')
    expect(sanitizeUrl('mailto:a@b.c')).toBe('mailto:a@b.c')
  })

  it('拦截 javascript: 与 data:', () => {
    expect(sanitizeUrl('javascript:alert(1)')).toBeNull()
    expect(sanitizeUrl('data:text/html,<x>')).toBeNull()
    expect(sanitizeUrl('  jav&#x09;ascript:alert(1)')).toBeNull()
    expect(sanitizeUrl(null)).toBeNull()
  })
})

describe('tsvToMarkdownTable（Excel 粘贴 fallback）', () => {
  it('TSV 转 markdown 表格，首行为表头，转义管道符', () => {
    const tsv = '名称\t数量\n苹果\t3\na|b\t2'
    expect(tsvToMarkdownTable(tsv)).toBe(
      ['| 名称 | 数量 |', '| --- | --- |', '| 苹果 | 3 |', '| a\\|b | 2 |'].join('\n'),
    )
  })

  it('非 TSV（无制表符或单行）返回 null', () => {
    expect(tsvToMarkdownTable('普通文本\n第二行')).toBeNull()
    expect(tsvToMarkdownTable('只有一行\t表格')).toBeNull()
    expect(tsvToMarkdownTable('')).toBeNull()
  })
})

describe('looksLikeCodeText（代码样纯文本判定）', () => {
  it('缩进 + 符号特征的多行代码判定为代码', () => {
    const code = ['function hello() {', '  const a = 1;', '  return a;', '}'].join('\n')
    expect(looksLikeCodeText(code)).toBe(true)
  })

  it('中文多行文本不误判', () => {
    const prose = [
      '这是一段中文正文，包含几行文字。',
      '第二行也是普通句子，没有代码特征。',
      '第三行继续正常叙述。',
    ].join('\n')
    expect(looksLikeCodeText(prose)).toBe(false)
  })

  it('单行文本不转代码块', () => {
    expect(looksLikeCodeText('const a = 1;')).toBe(false)
  })
})

describe('Office 粘贴识别', () => {
  it('Word/Excel HTML 标记', () => {
    expect(isOfficeHtml('<p class=MsoNormal>x</p>')).toBe(true)
    expect(isOfficeHtml('<table><tr><td>x</td></tr></table>')).toBe(false)
    expect(htmlContainsTable('<table><tr><td>1</td></tr></table>')).toBe(true)
    expect(htmlContainsTable('<p>1</p>')).toBe(false)
  })
})
