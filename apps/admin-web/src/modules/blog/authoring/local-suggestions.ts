/**
 * 本地写作建议纯函数层（Blog Authoring v1 Phase J，AI 面板「本地」能力）：
 * 摘要 / SEO Description / 标题建议（H2 聚合）/ Tags 建议（词频 + 停用词）/
 * 大纲（H2/H3 列表）。全部无模型依赖：只在用户确认后写入表单。
 */

import { parseOutline } from './outline'
import { computeStats } from './stats'

/** 摘要 / SEO 截断上限（字符） */
const SUMMARY_LIMIT = 160
const SEO_LIMIT = 160

const CODE_FENCE_RE = /(```[\s\S]*?```|~~~[\s\S]*?~~~)/g

/** 剥离 markdown 语法后的可见正文段落（非标题、非空） */
function visibleParagraphs(markdown: string): string[] {
  const withoutCode = markdown.replace(CODE_FENCE_RE, '')
  return withoutCode
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0 && !block.startsWith('#'))
    .map((block) =>
      block
        .replace(/^>\s?/gm, '')
        .replace(/^[-*+]\s+(\[[ xX]\]\s+)?/gm, '')
        .replace(/^\d+[.)]\s+/gm, '')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*_~`]+/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((block) => block.length > 0)
}

function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text
  return `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`
}

/** 摘要：首段（+字数超限截断） */
export function suggestSummary(markdown: string): string | null {
  const paragraphs = visibleParagraphs(markdown)
  if (paragraphs.length === 0) return null
  return truncate(paragraphs[0]!, SUMMARY_LIMIT)
}

/** SEO Description：前两段压缩合并后截断 */
export function suggestSeoDescription(markdown: string): string | null {
  const paragraphs = visibleParagraphs(markdown)
  if (paragraphs.length === 0) return null
  return truncate(paragraphs.slice(0, 2).join(' '), SEO_LIMIT)
}

/** 标题建议：H2 聚合（前 2-3 个 H2 组合出候选） */
export function suggestTitles(markdown: string): string[] {
  const headings = parseOutline(markdown)
    .nodes.filter((node) => node.level === 2)
    .map((node) => node.text.trim())
    .filter((text) => text.length > 0)
  if (headings.length === 0) return []

  const suggestions: string[] = []
  const [first, second, third] = headings
  if (first !== undefined && second !== undefined) {
    suggestions.push(`${first}与${second}`)
  }
  if (first !== undefined) {
    suggestions.push(`${first}：实践与取舍`)
  }
  if (second !== undefined && third !== undefined) {
    suggestions.push(`${second}与${third}`)
  }
  if (first !== undefined) {
    suggestions.push(`聊聊${first}`)
  }
  return suggestions.slice(0, 5)
}

/* ---------------- Tags 建议（词频 + 停用词） ---------------- */

const STOPWORDS = new Set([
  // en
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'you',
  'are',
  'was',
  'will',
  'can',
  'not',
  'but',
  'how',
  'what',
  'when',
  'why',
  'who',
  'all',
  'any',
  'use',
  'using',
  'used',
  'get',
  'set',
  'one',
  'two',
  'new',
  'via',
  'about',
  // zh（常见虚词/泛词）
  '我们',
  '可以',
  '一个',
  '这个',
  '那个',
  '没有',
  '以及',
  '如果',
  '但是',
  '因为',
  '所以',
  '或者',
  '还是',
  '已经',
  '进行',
  '使用',
  '实现',
  '问题',
  '内容',
  '一下',
  '时候',
  '方式',
  '情况',
  '直接',
  '需要',
  '支持',
  '提供',
  '包括',
])

const LATIN_WORD_RE = /[A-Za-z][A-Za-z0-9.+#-]*/g
const CJK_RUN_RE = /[\u3400-\u9fff][\u3400-\u9fff\s]{1,14}[\u3400-\u9fff]/g

/**
 * Tags 建议：英文词频（≥2 次）+ 中文词段频次（长度 2-6），过滤停用词，取 top5。
 */
export function suggestTags(markdown: string, limit = 5): string[] {
  const text = markdown
    .replace(CODE_FENCE_RE, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[>#\-*+\d.]+ /gm, '')
    .replace(/[*_~`|]+/g, ' ')

  const counter = new Map<string, number>()
  const bump = (raw: string, weight = 1): void => {
    const key = raw.trim().toLowerCase()
    if (key.length < 2 || STOPWORDS.has(key)) return
    counter.set(key, (counter.get(key) ?? 0) + weight)
  }

  for (const match of text.matchAll(LATIN_WORD_RE)) {
    bump(match[0])
  }
  for (const run of text.matchAll(CJK_RUN_RE)) {
    const phrase = (run[0] ?? '').replace(/\s+/g, '')
    // 中文按 2-4 字滑窗粗分词：高频窗口即主题词的近似
    for (let size = 2; size <= 4; size += 1) {
      for (let start = 0; start + size <= phrase.length; start += 1) {
        bump(phrase.slice(start, start + size), 0.5)
      }
    }
  }

  return [...counter.entries()]
    .filter(([key, count]) => count >= 1 && (count >= 2 || key.length >= 4))
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([key]) => key)
}

/** 大纲：H2/H3 缩进列表文本（复制用） */
export function suggestOutlineText(markdown: string): string | null {
  const nodes = parseOutline(markdown).nodes.filter((node) => node.level <= 3)
  if (nodes.length === 0) return null
  return nodes.map((node) => `${node.level === 2 ? '' : '  '}- ${node.text}`).join('\n')
}

/** 面板展示用的字数统计（复用 stats 口径） */
export function suggestionStats(markdown: string): { totalChars: number; readingMinutes: number } {
  const stats = computeStats(markdown)
  return { totalChars: stats.totalChars, readingMinutes: stats.readingMinutes }
}
