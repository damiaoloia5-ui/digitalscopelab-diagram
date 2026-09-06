import { describe, expect, it } from 'vitest'

import {
  suggestOutlineText,
  suggestSeoDescription,
  suggestSummary,
  suggestTags,
  suggestTitles,
} from './local-suggestions'

describe('本地建议（AI 面板，Phase J 纯函数）', () => {
  const doc = [
    '# 主标题',
    '',
    '第一段：这篇文章介绍 Nginx 反向代理的实践，覆盖安装、配置与排障。',
    '',
    '第二段：我们先从安装 nginx 开始，然后讨论 upstream 配置。',
    '',
    '## 安装 Nginx',
    '',
    '安装说明正文。',
    '',
    '## 配置反代',
    '',
    '配置说明正文。',
    '',
    '### 进阶调优',
    '',
    '调优正文。',
  ].join('\n')

  it('摘要取首段并截断 160 字符', () => {
    const summary = suggestSummary(doc)
    expect(summary).toContain('第一段')
    expect(summary!.length).toBeLessThanOrEqual(160)

    const long = `首段${'很长的内容'.repeat(60)}。`
    expect(suggestSummary(long)!.length).toBeLessThanOrEqual(160)
    expect(suggestSummary(long)!.endsWith('…')).toBe(true)
    expect(suggestSummary('# 只有标题')).toBeNull()
  })

  it('SEO Description 压缩前两段', () => {
    const seo = suggestSeoDescription(doc)
    expect(seo).toContain('第一段')
    expect(seo).toContain('第二段')
    expect(seo!.length).toBeLessThanOrEqual(160)
  })

  it('标题建议来自 H2 聚合', () => {
    const titles = suggestTitles(doc)
    expect(titles.length).toBeGreaterThan(0)
    expect(titles.some((t) => t.includes('安装 Nginx'))).toBe(true)
    expect(suggestTitles('无二级标题的文档')).toEqual([])
  })

  it('Tags 建议为高频词且过滤停用词（≤5）', () => {
    const text = [
      'Nginx nginx NGINX 反向代理 反向代理 upstream upstream upstream',
      '配置 配置 the and 我们 可以 这个',
    ].join('\n\n')
    const tags = suggestTags(text)
    expect(tags.length).toBeGreaterThan(0)
    expect(tags.length).toBeLessThanOrEqual(5)
    expect(tags).toContain('nginx')
    expect(tags).not.toContain('the')
    expect(tags).not.toContain('我们')
  })

  it('大纲为 H2/H3 缩进列表', () => {
    const outline = suggestOutlineText(doc)
    expect(outline).toContain('- 安装 Nginx')
    expect(outline).toContain('  - 进阶调优')
    expect(suggestOutlineText('无结构文本')).toBeNull()
  })
})
