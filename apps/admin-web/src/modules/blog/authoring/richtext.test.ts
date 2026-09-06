import { describe, expect, it } from 'vitest'

import { detectRichModeLoss, isCleanDsSpan, isValidDsToken } from './richtext'

describe('isValidDsToken（data-ds-* 白名单）', () => {
  it('color/bg 仅接受 #hex（3/6 位）', () => {
    expect(isValidDsToken('color', '#e03131')).toBe(true)
    expect(isValidDsToken('bg', '#fff')).toBe(true)
    expect(isValidDsToken('color', 'red')).toBe(false)
    expect(isValidDsToken('color', 'javascript:alert(1)')).toBe(false)
    expect(isValidDsToken('bg', '#12345')).toBe(false)
    expect(isValidDsToken('color', null)).toBe(false)
  })

  it('size/font/align 仅接受枚举 token', () => {
    expect(isValidDsToken('size', 'L')).toBe(true)
    expect(isValidDsToken('size', 'XXL')).toBe(false)
    expect(isValidDsToken('font', 'mono')).toBe(true)
    expect(isValidDsToken('font', 'Comic Sans')).toBe(false)
    expect(isValidDsToken('align', 'center')).toBe(true)
    expect(isValidDsToken('align', 'justify')).toBe(false)
  })
})

describe('isCleanDsSpan（禁止 style/class 注入）', () => {
  it('仅含合法 data-ds-* 属性的 span 通过', () => {
    expect(isCleanDsSpan('data-ds-color="#e03131"')).toBe(true)
    expect(isCleanDsSpan('data-ds-color="#e03131" data-ds-size="L"')).toBe(true)
  })

  it('style/class/非法 token 拒绝', () => {
    expect(isCleanDsSpan('style="color:red"')).toBe(false)
    expect(isCleanDsSpan('class="x" data-ds-color="#e03131"')).toBe(false)
    expect(isCleanDsSpan('data-ds-color="javascript:x"')).toBe(false)
    expect(isCleanDsSpan('')).toBe(false)
  })
})

describe('detectRichModeLoss（不可无损检测器）', () => {
  it('常规 markdown（含代码块/表格/受控 HTML）不报警', () => {
    const md = [
      '# 标题',
      '',
      '**粗体** *斜体* [链接](https://example.com) <u>下划线</u> <mark>高亮</mark>',
      '',
      '- 列表',
      '',
      '```html',
      '<div>代码块里的 HTML 不算</div>',
      '```',
      '',
      '<span data-ds-color="#e03131">红字</span>',
      '',
      '`<div>行内代码里的 HTML 不算</div>`',
    ].join('\n')
    expect(detectRichModeLoss(md)).toEqual([])
  })

  it('HTML 注释被检出', () => {
    const findings = detectRichModeLoss('段落\n\n<!-- draft note -->\n\n后续')
    expect(findings.map((f) => f.id)).toEqual(['html-comment'])
    expect(findings[0]?.count).toBe(1)
  })

  it('白名单外原始 HTML 被检出（div / span style / details）', () => {
    const findings = detectRichModeLoss(
      '<div class="card">卡片</div>\n\n<span style="color:red">红</span>',
    )
    const raw = findings.find((f) => f.id === 'raw-html')
    expect(raw?.count).toBe(2)
    expect(raw?.sample).toContain('div')
  })

  it('脚注与 ::: 容器被检出', () => {
    const findings = detectRichModeLoss('正文[^1]\n\n[^1]: 脚注\n\n:::note 提示\n内容\n:::')
    const ids = findings.map((f) => f.id)
    expect(ids).toContain('footnote')
    expect(ids).toContain('container')
  })
})
