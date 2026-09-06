import { describe, expect, it } from 'vitest'

import { POST_TEMPLATES, renderTemplate, templatesForKind } from './templates'

describe('Quick Create 模板（Phase H）', () => {
  it('每种 kind 至少有「空白」+ 一个结构模板', () => {
    for (const kind of ['ARTICLE', 'NOTE', 'DEVLOG'] as const) {
      const templates = templatesForKind(kind)
      expect(templates.some((t) => t.id === 'blank')).toBe(true)
      expect(templates.length).toBeGreaterThanOrEqual(2)
    }
    expect(templatesForKind('ARTICLE').some((t) => t.id === 'series-entry')).toBe(true)
    expect(templatesForKind('NOTE').some((t) => t.id === 'note')).toBe(true)
    expect(POST_TEMPLATES.length).toBe(7)
  })

  it('Devlog 模板含 做了什么/为什么/下一步 三段', () => {
    const md = renderTemplate('devlog')
    expect(md).toContain('## 做了什么')
    expect(md).toContain('## 为什么')
    expect(md).toContain('## 下一步')
  })

  it('Series Entry 预填系列名与序号', () => {
    const md = renderTemplate('series-entry', { seriesTitle: '从零搭建服务器', seriesOrder: 3 })
    expect(md).toContain('《从零搭建服务器》系列第 3 篇')
    expect(md).toContain('## 背景')
  })

  it('Tutorial / Bug Fix / Note 骨架结构', () => {
    expect(renderTemplate('tutorial')).toContain('## 步骤')
    expect(renderTemplate('tutorial')).toContain('## 常见问题')
    expect(renderTemplate('bug-fix')).toContain('## 根因')
    expect(renderTemplate('bug-fix')).toContain('## 复盘')
    expect(renderTemplate('note')).toContain(':::note')
    expect(renderTemplate('technical-article')).toContain('## 取舍')
  })

  it('空白模板为空串（不预填）', () => {
    expect(renderTemplate('blank')).toBe('')
  })
})
