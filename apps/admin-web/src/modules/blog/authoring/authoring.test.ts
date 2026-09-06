import { describe, expect, it } from 'vitest'

import { computeStats, currentSection } from './stats'
import { normalizeSlug, suggestSlugs } from './slug'
import { diffLines, diffStats } from './diff'

describe('computeStats（中英文统计）', () => {
  it('中英文分别计数并折算阅读时间', () => {
    const md = [
      '# 标题',
      '',
      '这是中文段落，共十个字。',
      '',
      'English words count separately.',
      '',
      '```ts',
      'const a = 1',
      '```',
      '',
      '![图片](/img.png)',
      '',
      '[链接](https://example.com)',
    ].join('\n')
    const stats = computeStats(md)
    expect(stats.cjkChars).toBe(14) // 段落 10 + 标题「标题」2 + 链接文字「链接」2
    expect(stats.words).toBeGreaterThanOrEqual(4) // English words count separately.
    expect(stats.headings).toBe(1)
    expect(stats.codeBlocks).toBe(1)
    expect(stats.images).toBe(1)
    expect(stats.links).toBe(1)
    expect(stats.paragraphs).toBe(3)
    expect(stats.readingMinutes).toBeGreaterThanOrEqual(1)
  })

  it('currentSection 返回光标前最近标题', () => {
    const md = '## 一\n内容\n\n## 二\n更多内容'
    expect(currentSection(md, md.length)).toBe('二')
    expect(currentSection(md, 5)).toBe('一')
    expect(currentSection('无标题', 3)).toBeNull()
  })
})

describe('suggestSlugs（本地建议：词表映射 + 拼音短片段）', () => {
  it('中英混合技术标题：词表映射优先，候选与验收样例对齐', () => {
    const result = suggestSlugs('Ubuntu服务器部署Nginx完整教程', [])
    expect(result.length).toBeGreaterThan(0)
    expect(result[0]?.slug).toBe('ubuntu-server-deploy-nginx-full-tutorial')
    expect(result[0]?.source).toBe('pinyin')
    for (const item of result) {
      expect(item.slug.length).toBeLessThanOrEqual(48)
      expect(item.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    }
    // 候选②去虚词 / 候选③英文优先重排（与 api-server 同契约）
    expect(result.some((s) => s.slug.startsWith('ubuntu-nginx'))).toBe(true)
  })

  it('「从零」虚词候选一保留、候选二剔除；未命中词表短片段取全拼', () => {
    const result = suggestSlugs('从零搭建个人服务器', [])
    expect(result[0]?.slug).toBe('from-scratch-build-geren-server')
    expect(result[1]?.slug).toBe('build-geren-server')
    expect(result.some((s) => !s.slug.includes('from-scratch'))).toBe(true)
    // 无整句拼音：每个候选都保留 server 关键词
    expect(result.every((s) => s.slug.includes('server'))).toBe(true)
  })

  it('排除已占用 slug；全英文标题走 en 源', () => {
    const taken = ['nginx-setup']
    const result = suggestSlugs('Nginx Setup Guide', taken)
    expect(result.every((s) => !taken.includes(s.slug))).toBe(true)
    expect(result.some((s) => s.source === 'en')).toBe(true)
  })

  it('纯符号标题回退 fallback', () => {
    const result = suggestSlugs('！！？？', [])
    expect(result.length).toBeGreaterThan(0)
    expect(result[0]?.source).toBe('fallback')
  })

  it('normalizeSlug 清理连字符与非法字符（≤48）', () => {
    expect(normalizeSlug('Hello -- World! 2026 ')).toBe('hello-world-2026')
    expect(normalizeSlug('---')).toBe('')
    expect(normalizeSlug('a'.repeat(60)).length).toBe(48)
  })
})

describe('diffLines（行级 diff）', () => {
  it('识别新增/删除并压缩上下文', () => {
    const mid = ['d', 'e', 'f', 'g', 'h', 'i', 'j', 'k']
    const from = ['a', 'b', 'c', ...mid, 'l', 'm'].join('\n')
    const to = ['a', 'b', 'X', ...mid, 'Y'].join('\n')
    const rows = diffLines(from, to)
    expect(rows.some((r) => r.type === 'del' && r.text === 'c')).toBe(true)
    expect(rows.some((r) => r.type === 'add' && r.text === 'X')).toBe(true)
    expect(rows.some((r) => r.text === '⋯')).toBe(true) // 上下文被压缩
    expect(diffStats(rows)).toEqual({ added: 2, deleted: 3 })
    expect(rows.some((r) => r.type === 'ctx' && r.text === 'k')).toBe(true) // 变更附近上下文保留
  })

  it('完全一致时无变更', () => {
    const rows = diffLines('x\ny', 'x\ny')
    expect(diffStats(rows)).toEqual({ added: 0, deleted: 0 })
  })
})
