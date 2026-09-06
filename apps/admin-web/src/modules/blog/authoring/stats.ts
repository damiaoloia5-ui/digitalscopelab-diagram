/**
 * Authoring 内容统计（Phase 8 遗留的 48 号需求的编辑器侧实现）：
 * 中英文分别合理的字数与阅读时间、段落/标题/代码块/图片/表格计数。
 * 纯函数，无依赖；与 blog 渲染端算法口径对齐（CJK ~500 字/分钟）。
 */

export interface ContentStats {
  /** 拉丁词数（空格分词） */
  words: number
  /** 中日韩字符数 */
  cjkChars: number
  /** 总字数（中文按字符、英文按词的加权合计） */
  totalChars: number
  paragraphs: number
  headings: number
  codeBlocks: number
  images: number
  tables: number
  links: number
  /** 阅读分钟（向上取整，最小 1） */
  readingMinutes: number
}

const CJK_RE = /[\u3400-\u9fff\uF900-\uFAFF\u3040-\u30ff\uac00-\ud7af]/g
const LATIN_WORD_RE = /[A-Za-z0-9][A-Za-z0-9'’\-_]*/g

/** 剥离语法标记后的可见文本（用于统计；非渲染） */
function visibleText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/[^\n]/g, '')) // 代码块按行保留（计入行数但不计词）
    .replace(/`[^`\n]*`/g, (inline) => inline)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // 图片不算词
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // 链接取文字
    .replace(/^[>#\-+\d.]+ /gm, '')
    .replace(/[*_~|]+/g, ' ')
}

export function computeStats(markdown: string): ContentStats {
  const text = visibleText(markdown)
  const cjkChars = (text.match(CJK_RE) ?? []).length
  const words = (text.match(LATIN_WORD_RE) ?? []).length

  const codeBlocks = (markdown.match(/^```\w*/gm) ?? []).length / 2
  const images = (markdown.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length
  const links = (markdown.match(/(?<!!)\[[^\]]+\]\([^)]+\)/g) ?? []).length
  const headings = (markdown.match(/^#{1,6} /gm) ?? []).length
  const tables =
    (markdown.match(/^\|[^\n]+\|\s*$/gm) ?? []).length > 0
      ? (markdown.match(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm) ?? []).length
      : 0
  const paragraphs = markdown
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(
      (block) =>
        block.length > 0 &&
        !block.startsWith('#') &&
        !block.startsWith('```') &&
        !block.startsWith('|') &&
        !block.startsWith(':::') &&
        !block.startsWith('!['),
    ).length

  // 阅读时间：中文 500 字/分钟 + 拉丁词 1.6 词/字折算后的 220 词/分钟
  const minutes = cjkChars / 500 + words / 220

  return {
    words,
    cjkChars,
    totalChars: cjkChars + Math.round(words * 1.6),
    paragraphs,
    headings,
    codeBlocks: Math.round(codeBlocks),
    images,
    tables,
    links,
    readingMinutes: Math.max(1, Math.ceil(minutes)),
  }
}

/** 大标题定位：光标行往上最近的 heading（Continue Writing「编辑至 §…」） */
export function currentSection(markdown: string, cursorOffset: number): string | null {
  const before = markdown.slice(0, cursorOffset)
  const matches = [...before.matchAll(/^(#{1,6}) (.+)$/gm)]
  return matches.length > 0 ? (matches[matches.length - 1]?.[2] ?? null) : null
}
