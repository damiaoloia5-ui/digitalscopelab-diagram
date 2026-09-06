import { pinyin } from 'pinyin-pro'

/**
 * 本地 Slug 建议（Phase F）：中文标题 → 拼音候选 + 英文关键词保留。
 * 与服务端 /slug-suggest 同口径（跨端一致性由测试保障）；无 AI 依赖。
 */

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export interface SlugSuggestion {
  slug: string
  source: 'pinyin' | 'pinyin-abbr' | 'en' | 'fallback'
}

/** 中文 → 拼音全拼（按词分连字符） */
function pinyinWords(title: string): string[] {
  const text = title.replace(/[（）：，。！？、""''\s]+/g, ' ').trim()
  const result = pinyin(text, { toneType: 'none', type: 'string', nonZh: 'consecutive' })
  return result
    .split(/\s+/)
    .map((word) => word.toLowerCase())
    .flatMap((word) => word.match(/[a-z0-9]+/g) ?? [])
}

/** 提取标题中的英文词（保留原样，如 Nginx、PM2 → nginx/pm2） */
function englishWords(title: string): string[] {
  return [...title.matchAll(/[A-Za-z][A-Za-z0-9.+-]*/g)].map((m) =>
    m[0].toLowerCase().replace(/\.$/, ''),
  )
}

export function suggestSlugs(title: string, takenSlugs: string[] = []): SlugSuggestion[] {
  const taken = new Set(takenSlugs)
  const suggestions: SlugSuggestion[] = []
  const push = (raw: string, source: SlugSuggestion['source']): void => {
    const slug = normalizeSlug(raw)
    if (slug.length > 0 && !taken.has(slug) && !suggestions.some((s) => s.slug === slug)) {
      suggestions.push({ slug, source })
    }
  }

  const zhCount = (title.match(/[一-鿿]/g) ?? []).length
  const en = englishWords(title)

  // 1) 全拼（中文词全拼 + 英文词原样）
  const words = pinyinWords(title)
  if (words.length > 0) {
    push(words.join('-'), zhCount > 0 ? 'pinyin' : 'en')
  }

  // 2) 首字母缩写（仅当中文词较多时，避免过短无意义）
  if (zhCount > 0 && words.length > 1) {
    push(words.map((w) => w[0]).join(''), 'pinyin-abbr')
  }

  // 3) 英文关键词（技术标题常见：Nginx 配置 → nginx-setup）
  if (en.length > 0 && zhCount > 0) push(en.join('-'), 'en')

  // 4) 兜底：日期型（保证永远有可用建议）
  if (suggestions.length === 0) {
    const date = new Date()
    const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
    push(`post-${stamp}`, 'fallback')
    push(`post-${stamp}-${en.join('-')}`, 'fallback')
  }

  return suggestions.slice(0, 5)
}
