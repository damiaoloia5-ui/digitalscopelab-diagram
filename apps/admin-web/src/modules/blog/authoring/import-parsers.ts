/**
 * Import Center 纯函数层（Blog Authoring v1 Phase G+H+I+J）：
 * - Markdown frontmatter 简易 YAML 解析（未知字段进 warnings 不丢）；
 * - 清洗后 HTML → Markdown 的 DOM 走访转换（DOCX/HTML/URL 导入共用）；
 * - XLSX 区域 → Markdown 表格；
 * - PDF text layer 段落重建（换行/字号启发式标题）；
 * - 导入统计（标题识别/图片/表格/代码块）。
 *
 * 依赖 DOMParser 的函数在浏览器与 happy-dom 测试环境均可用。
 */

import { cleanPastedHtml } from './richtext-paste'
import { computeStats } from './stats'

/* ---------------- Markdown frontmatter ---------------- */

/** 表单可承接的 frontmatter 字段 */
export interface FrontmatterFields {
  title?: string
  slug?: string
  tags?: string[]
  category?: string
  series?: string
  description?: string
  locale?: string
}

export interface FrontmatterParseResult {
  fields: FrontmatterFields
  /** 已识别但无表单承接（date/updated 等）与未知字段的提示，全部不丢信息 */
  warnings: string[]
  /** 剥离 frontmatter 后的正文 markdown */
  content: string
}

const KNOWN_KEYS = new Set([
  'title',
  'slug',
  'date',
  'updated',
  'tags',
  'category',
  'series',
  'description',
  'locale',
])

function stripQuotes(value: string): string {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function parseInlineList(value: string): string[] | null {
  const trimmed = value.trim()
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((item) => stripQuotes(item))
      .filter((item) => item.length > 0)
  }
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((item) => stripQuotes(item))
      .filter((item) => item.length > 0)
  }
  return null
}

/**
 * 简易 YAML frontmatter 解析：
 * - `---` 开场、独立行 `---` 收束；
 * - 支持 key: value、tags 的 `[a, b]` / `a, b` / `- item` 块列表；
 * - 未知字段与已识别但未映射的字段（date/updated）写入 warnings，内容不丢。
 */
export function parseMarkdownFrontmatter(raw: string): FrontmatterParseResult {
  const normalized = raw.replace(/\r\n?/g, '\n')
  if (!normalized.startsWith('---\n')) {
    return { fields: {}, warnings: [], content: raw }
  }

  const endMatch = normalized.slice(4).match(/\n---\s*(?:\n|$)/)
  if (endMatch === null) {
    return {
      fields: {},
      warnings: ['文档以 --- 开头但未找到闭合 ---，按正文处理'],
      content: raw,
    }
  }

  const block = normalized.slice(4, 4 + (endMatch.index ?? 0))
  const content = normalized.slice(4 + (endMatch.index ?? 0) + (endMatch[0]?.length ?? 0))

  const fields: FrontmatterFields = {}
  const warnings: string[] = []
  let pendingListKey: 'tags' | null = null

  for (const rawLine of block.split('\n')) {
    const line = rawLine.trim()
    if (line.length === 0 || line.startsWith('#')) continue

    const listItem = line.match(/^-\s+(.+)$/)
    if (listItem !== null && pendingListKey !== null) {
      const value = stripQuotes(listItem[1] ?? '')
      if (value.length > 0) fields.tags?.push(value)
      continue
    }

    const entry = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
    if (entry === null) {
      warnings.push(`无法解析的 frontmatter 行：「${line}」`)
      continue
    }
    const key = (entry[1] ?? '').toLowerCase()
    const value = stripQuotes(entry[2] ?? '')
    pendingListKey = null

    if (!KNOWN_KEYS.has(key)) {
      warnings.push(`未识别字段 ${key}=${value}（已保留在导入提示中，不写入表单）`)
      continue
    }

    switch (key) {
      case 'title':
        if (value.length > 0) fields.title = value
        break
      case 'slug':
        if (value.length > 0) fields.slug = value
        break
      case 'tags': {
        const list = parseInlineList(value)
        if (list !== null) {
          fields.tags = list
        } else if (value.length > 0) {
          fields.tags = [value]
        } else {
          fields.tags = []
          pendingListKey = 'tags'
        }
        break
      }
      case 'category':
        if (value.length > 0) fields.category = value
        break
      case 'series':
        if (value.length > 0) fields.series = value
        break
      case 'description':
        if (value.length > 0) fields.description = value
        break
      case 'locale':
        if (value.length > 0) fields.locale = value
        break
      case 'date':
      case 'updated':
        if (value.length > 0) {
          warnings.push(`已识别 ${key}=${value}，发布/更新时间由系统管理，未自动回填`)
        }
        break
    }
  }

  return { fields, warnings, content: content.replace(/^\n+/, '') }
}

/* ---------------- HTML → Markdown ---------------- */

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'table',
  'hr',
])

interface HtmlToMarkdownContext {
  warnings: string[]
}

function escapeCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

function inlineText(node: Node, ctx: HtmlToMarkdownContext): string {
  if (node.nodeType === 3 /* TEXT_NODE */) return (node.textContent ?? '').replace(/\s+/g, ' ')
  if (node.nodeType !== 1 /* ELEMENT_NODE */) return ''

  const el = node as Element
  const tag = el.tagName.toLowerCase()
  const inner = (): string => [...el.childNodes].map((child) => inlineText(child, ctx)).join('')

  switch (tag) {
    case 'br':
      return '\n'
    case 'strong':
    case 'b': {
      const text = inner().trim()
      return text.length > 0 ? `**${text}**` : ''
    }
    case 'em':
    case 'i': {
      const text = inner().trim()
      return text.length > 0 ? `*${text}*` : ''
    }
    case 'u':
      return `<u>${inner()}</u>`
    case 's':
    case 'del':
    case 'strike': {
      const text = inner().trim()
      return text.length > 0 ? `~~${text}~~` : ''
    }
    case 'code':
      return `\`${inner().replace(/`/g, "'")}\``
    case 'a': {
      const href = el.getAttribute('href') ?? ''
      const text = inner().trim()
      if (href.length === 0 || text.length === 0) return text
      return `[${text}](${href})`
    }
    case 'img': {
      const src = el.getAttribute('src') ?? ''
      const alt = el.getAttribute('alt') ?? ''
      return src.length > 0 ? `![${alt}](${src})` : ''
    }
    default:
      return inner()
  }
}

function codeLanguageOf(el: Element): string {
  const code = el.querySelector('code')
  const fromClass = (className: string | null): string => {
    const match = className?.match(/(?:^|\s)(?:language|lang)-([\w+-]+)/)
    return match?.[1] ?? ''
  }
  return fromClass(code?.className ?? '') || fromClass(el.className)
}

function tableToMarkdown(table: Element, ctx: HtmlToMarkdownContext): string {
  const rows = [...table.querySelectorAll('tr')]
  if (rows.length === 0) return ''

  const matrix: string[][] = []
  for (const row of rows) {
    const cells = [...row.querySelectorAll('th,td')]
    if (cells.length === 0) continue
    matrix.push(
      cells.map((cell) =>
        escapeCell([...cell.childNodes].map((n) => inlineText(n, ctx)).join('')).trim(),
      ),
    )
    if (cells.some((cell) => cell.tagName.toLowerCase() === 'td' && cell.hasAttribute('colspan'))) {
      ctx.warnings.push('表格含合并单元格（colspan），已按独立单元格导入')
    }
  }
  if (matrix.length === 0) return ''

  const width = Math.max(...matrix.map((row) => row.length))
  const toLine = (row: string[]): string =>
    `| ${Array.from({ length: width }, (_, index) => row[index] ?? '').join(' | ')} |`
  const delimiter = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`
  return [toLine(matrix[0]!), delimiter, ...matrix.slice(1).map(toLine)].join('\n')
}

function blockMarkdown(el: Element, ctx: HtmlToMarkdownContext, listDepth = 0): string[] {
  const tag = el.tagName.toLowerCase()
  const indent = '  '.repeat(listDepth)

  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(tag[1])
      const text = inlineText(el, ctx).trim()
      return text.length > 0 ? [`${'#'.repeat(level)} ${text}`] : []
    }
    case 'p': {
      const text = inlineText(el, ctx).trim()
      return text.length > 0 ? [text] : []
    }
    case 'blockquote': {
      const inner = [...el.childNodes]
        .flatMap((child) => (child.nodeType === 1 ? blockMarkdown(child as Element, ctx) : []))
        .join('\n\n')
      return inner.length > 0 ? inner.split('\n').map((line) => `> ${line}`) : []
    }
    case 'pre': {
      const text = el.textContent ?? ''
      const language = codeLanguageOf(el)
      const fence = '```'
      return text.trim().length > 0
        ? [[fence + language, text.replace(/\n+$/, ''), fence].join('\n')]
        : []
    }
    case 'ul':
    case 'ol': {
      const lines: string[] = []
      let index = 1
      for (const child of [...el.children]) {
        const childTag = child.tagName.toLowerCase()
        if (childTag === 'li') {
          const own = [...child.childNodes]
            .filter(
              (node) =>
                !(node.nodeType === 1 && BLOCK_TAGS.has((node as Element).tagName.toLowerCase())),
            )
            .map((node) => inlineText(node, ctx))
            .join('')
            .trim()
          lines.push(`${indent}${tag === 'ol' ? `${index++}.` : '-'} ${own.length > 0 ? own : '…'}`)
          for (const nested of [...child.children]) {
            if (nested.tagName.toLowerCase() === 'ul' || nested.tagName.toLowerCase() === 'ol') {
              lines.push(...blockMarkdown(nested, ctx, listDepth + 1))
            } else if (BLOCK_TAGS.has(nested.tagName.toLowerCase())) {
              for (const line of blockMarkdown(nested, ctx, listDepth + 1)) {
                lines.push(`${indent}${line}`)
              }
            }
          }
        } else if (childTag === 'ul' || childTag === 'ol') {
          lines.push(...blockMarkdown(child, ctx, listDepth))
        }
      }
      return lines
    }
    case 'table': {
      const table = tableToMarkdown(el, ctx)
      return table.length > 0 ? [table] : []
    }
    case 'hr':
      return ['---']
    default: {
      // div / article / main / body 等容器：递归子块
      return [...el.children].flatMap((child) => blockMarkdown(child, ctx, listDepth))
    }
  }
}

export interface HtmlToMarkdownResult {
  markdown: string
  warnings: string[]
}

/**
 * 清洗后的 HTML → Markdown（DOCX（mammoth 输出）/ HTML 文件 / URL 导入共用）。
 * 先经 cleanPastedHtml 白名单清洗（与编辑器粘贴同口径），再按块走访转换。
 */
export function htmlToMarkdown(html: string): HtmlToMarkdownResult {
  const ctx: HtmlToMarkdownContext = { warnings: [] }
  const cleaned = cleanPastedHtml(html)

  let root: Element
  try {
    const doc = new DOMParser().parseFromString(cleaned, 'text/html')
    root = doc.body ?? doc.documentElement
  } catch {
    const container = document.createElement('div')
    container.innerHTML = cleaned
    root = container
  }

  const blocks = [...root.childNodes].flatMap((node) => {
    if (node.nodeType === 3) {
      const text = (node.textContent ?? '').trim()
      return text.length > 0 ? [text] : []
    }
    if (node.nodeType === 1) return blockMarkdown(node as Element, ctx)
    return []
  })
  return {
    markdown: blocks
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    warnings: ctx.warnings,
  }
}

/* ---------------- XLSX 区域 → Markdown 表格 ---------------- */

export interface WorksheetRange {
  /** 含表头，0-based [row][col] */
  fromRow: number
  toRow: number
  fromCol: number
  toCol: number
}

/** 预览矩阵：截取前 limit×limit（默认 20×20） */
export function previewMatrix(rows: string[][], limit = 20): string[][] {
  return rows.slice(0, limit).map((row) => row.slice(0, limit))
}

/** 区域选择 → markdown 表格（首行为表头；单元格转义 | 与换行） */
export function worksheetToMarkdown(rows: string[][], range: WorksheetRange): string {
  const selected: string[][] = []
  for (let r = range.fromRow; r <= Math.min(range.toRow, rows.length - 1); r += 1) {
    const source = rows[r] ?? []
    const cells: string[] = []
    for (let c = range.fromCol; c <= range.toCol; c += 1) {
      cells.push((source[c] ?? '').trim())
    }
    selected.push(cells)
  }
  if (selected.length === 0) return ''

  const width = Math.max(...selected.map((row) => row.length))
  const escape = (cell: string): string => cell.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const toLine = (row: string[]): string =>
    `| ${Array.from({ length: width }, (_, index) => escape(row[index] ?? '')).join(' | ')} |`
  const delimiter = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`
  return [toLine(selected[0]!), delimiter, ...selected.slice(1).map(toLine)].join('\n')
}

/* ---------------- PDF text layer 段落重建 ---------------- */

export interface PdfTextPiece {
  str: string
  /** 同一行判定用 y（transform[5]） */
  y: number
  /** x 排序用 */
  x: number
  /** 字号（transform[3]，无缩放时即 pt） */
  height: number
}

export interface PdfPageText {
  pageNumber: number
  pieces: PdfTextPiece[]
}

/** 按行聚合：同一 y（±1.5pt）内按 x 排序拼接 */
export function piecesToLines(
  pieces: PdfTextPiece[],
): Array<{ text: string; height: number; y: number }> {
  const sorted = [...pieces].sort((a, b) => (Math.abs(a.y - b.y) > 1.5 ? b.y - a.y : a.x - b.x))
  const lines: Array<{ text: string; height: number; y: number }> = []
  for (const piece of sorted) {
    if (piece.str.length === 0) continue
    const last = lines[lines.length - 1]
    if (last !== undefined && Math.abs(last.y - piece.y) <= 1.5) {
      last.text =
        last.text.endsWith(' ') || piece.str.startsWith(' ')
          ? last.text + piece.str
          : `${last.text} ${piece.str}`
      last.height = Math.max(last.height, piece.height)
    } else {
      lines.push({ text: piece.str, height: piece.height, y: piece.y })
    }
  }
  return lines
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

const SENTENCE_END_RE = /[。！？；.!?;:]$/

/**
 * PDF 段落重建：字号启发式标题（>1.15× 正文字号 → ##，>1.4× → #）；
 * 空行间距或句末标点缺失 → 断段。只处理 text layer，不做 OCR。
 */
export function rebuildPdfMarkdown(pages: PdfPageText[]): string {
  const allLines = pages.flatMap((page) => piecesToLines(page.pieces))
  if (allLines.length === 0) return ''
  const bodyHeight = median(allLines.map((line) => line.height))

  const blocks: string[] = []
  let paragraph = ''

  const flush = (): void => {
    const text = paragraph.trim()
    if (text.length > 0) blocks.push(text)
    paragraph = ''
  }

  for (const line of allLines) {
    const text = line.text.trim()
    if (text.length === 0) continue

    const isHeading = bodyHeight > 0 && line.height > bodyHeight * 1.15
    if (isHeading) {
      flush()
      blocks.push(line.height > bodyHeight * 1.4 ? `# ${text}` : `## ${text}`)
      continue
    }

    if (paragraph.length === 0) {
      paragraph = text
    } else if (SENTENCE_END_RE.test(paragraph)) {
      flush()
      paragraph = text
    } else {
      paragraph = `${paragraph}${paragraph.endsWith('-') ? '' : ' '}${text}`
    }
  }
  flush()
  return blocks.join('\n\n')
}

/** 扫描版检测：平均每页字符 < 100 → 疑似无文字层（诚实提示，不做假 OCR） */
export function detectScannedPdf(pages: PdfPageText[]): string | null {
  if (pages.length === 0) return null
  const totalChars = pages.reduce(
    (sum, page) => sum + page.pieces.reduce((inner, piece) => inner + piece.str.length, 0),
    0,
  )
  return totalChars / pages.length < 100
    ? '疑似扫描 PDF：未检测到文字层（平均每页字符过少）。OCR 未安装，无法提取其中的文字，请改用 DOCX/HTML/MD 或先在本地做 OCR。'
    : null
}

/** PDF 页数上限（超过直接拒绝，避免浏览器卡死） */
export const PDF_MAX_PAGES = 100

/* ---------------- 导入统计 ---------------- */

export interface ImportStats {
  title: string | null
  images: number
  tables: number
  codeBlocks: number
  headings: number
  totalChars: number
}

/** 首个 H1 作为标题候选；图片/表格/代码块计数复用 computeStats 口径 */
export function buildImportStats(markdown: string): ImportStats {
  const stats = computeStats(markdown)
  const h1 = markdown.match(/^# (.+)$/m)
  return {
    title: h1 !== null ? (h1[1] ?? '').trim() : null,
    images: stats.images,
    tables: stats.tables,
    codeBlocks: stats.codeBlocks,
    headings: stats.headings,
    totalChars: stats.totalChars,
  }
}
