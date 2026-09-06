import { pinyin } from 'pinyin-pro'

import { SLUG_FILLER_WORDS, SLUG_GLOSSARY_MAP, SLUG_GLOSSARY_MAX_ZH_LENGTH } from './glossary'

/**
 * 本地 Slug 建议（Phase F + v1.1 升级）：
 * 中文标题 → 技术词表映射优先（服务器→server、部署→deploy…），
 * 未命中词表的中文短片段（≤3 字）取整段全拼，>3 字碎片丢弃（防整句拼音）。
 * 与服务端 /slug-suggest 同策略同词表（跨端一致性由双侧测试保障）；无 AI 依赖。
 */

export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
}

export interface SlugSuggestion {
  slug: string
  source: 'pinyin' | 'en' | 'fallback'
}

/** 未命中词表的中文片段允许的最大长度（>3 字的碎片直接丢弃，避免整句拼音） */
const PINYIN_SEGMENT_MAX_ZH_LENGTH = 3
/** 每个候选最多保留的拼音段数（超出的碎片丢弃） */
const PINYIN_SEGMENT_MAX_COUNT = 2

interface SlugToken {
  /** 参与候选的 slug 词（英文原词 / 词表映射 / 拼音） */
  word: string
  /** 标题里本来就是英文的词（候选③ english-first 重排用） */
  fromTitle: boolean
}

/** 中文串贪心最长匹配词表：命中的转英文，未命中的短碎片（≤3 字）取整段全拼 */
function tokenizeZhSegment(segment: string, out: SlugToken[]): void {
  let buffer = ''
  let pinyinCount = 0

  const flush = (): void => {
    if (buffer.length === 0) return
    if (buffer.length <= PINYIN_SEGMENT_MAX_ZH_LENGTH && pinyinCount < PINYIN_SEGMENT_MAX_COUNT) {
      const word = pinyin(buffer, { toneType: 'none', type: 'string' }).replace(/[^a-z]/g, '')
      if (word.length > 0) {
        out.push({ word, fromTitle: false })
        pinyinCount += 1
      }
    }
    buffer = ''
  }

  let pos = 0
  while (pos < segment.length) {
    let matched: string | null = null
    const maxLength = Math.min(SLUG_GLOSSARY_MAX_ZH_LENGTH, segment.length - pos)
    for (let length = maxLength; length >= 1; length -= 1) {
      const piece = segment.slice(pos, pos + length)
      const mapped = SLUG_GLOSSARY_MAP.get(piece)
      if (mapped !== undefined && mapped.length > 0) {
        matched = mapped
        pos += length
        break
      }
    }
    if (matched !== null) {
      flush()
      out.push({ word: matched, fromTitle: false })
    } else {
      buffer += segment[pos]
      pos += 1
    }
  }
  flush()
}

/**
 * 标题切词：英文/数字词原样保留；中文段经词表贪心匹配（命中→英文），
 * 未命中的 ≤3 字碎片取整段全拼（不按字缩写），>3 字碎片丢弃（防整句拼音）。
 */
function tokenizeTitle(title: string): SlugToken[] {
  const tokens: SlugToken[] = []
  const segments = title.match(/[A-Za-z0-9]+|[\u4e00-\u9fff]+/g) ?? []
  for (const segment of segments) {
    if (/^[\u4e00-\u9fff]+$/.test(segment)) {
      tokenizeZhSegment(segment, tokens)
    } else {
      tokens.push({ word: segment.toLowerCase(), fromTitle: true })
    }
  }
  return tokens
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

  const tokens = tokenizeTitle(title)
  const hasZh = tokens.some((token) => !token.fromTitle)
  const baseSource: SlugSuggestion['source'] = hasZh ? 'pinyin' : 'en'

  // 候选 ①：全部映射词 + 英文词，按标题原顺序
  const full = tokens.map((token) => token.word).join('-')
  if (full.length > 0) push(full, baseSource)

  // 候选 ②：同 ① 但去掉 from-scratch/intro 等虚词映射
  const withoutFiller = tokens
    .filter((token) => !SLUG_FILLER_WORDS.includes(token.word))
    .map((token) => token.word)
    .join('-')
  if (withoutFiller.length > 0) push(withoutFiller, baseSource)

  // 候选 ③：英文词优先重排（标题英文词在前，词表/拼音词随后）
  const enFirst = [
    ...tokens.filter((token) => token.fromTitle),
    ...tokens.filter((token) => !token.fromTitle),
  ]
    .map((token) => token.word)
    .join('-')
  if (enFirst !== full && enFirst.length > 0) push(enFirst, baseSource)

  // 兜底：日期型（保证永远有可用建议）
  if (suggestions.length === 0) {
    const date = new Date()
    const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`
    push(`post-${stamp}`, 'fallback')
    const en = tokens.filter((token) => token.fromTitle).map((token) => token.word)
    if (en.length > 0) push(`post-${stamp}-${en.join('-')}`, 'fallback')
  }

  return suggestions.slice(0, 5)
}
