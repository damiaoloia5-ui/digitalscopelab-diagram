/**
 * Rich Text 粘贴清洗纯函数层（Authoring v1 Phase F）：
 * - 富文本粘贴（Word/Excel/浏览器）：保留语义标签（b/i/u/a/列表/表格…），
 *   剥掉 span style / class / mso 垃圾 / script 等（禁止 style 注入）；
 * - Excel 无 text/html 时 TSV → markdown 表格；
 * - 纯文本多行「代码样」粘贴 → 建议转代码块。
 *
 * cleanPastedHtml 依赖 DOMParser（浏览器/happy-dom 均可用）。
 */

/* ---------------- 剪贴板 HTML 清洗 ---------------- */

/** 整体丢弃的标签（连同内容） */
const DROP_TAGS = new Set([
  'script',
  'style',
  'meta',
  'link',
  'title',
  'head',
  'noscript',
  'template',
  'object',
  'iframe',
  'svg',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'canvas',
  'video',
  'audio',
  'o:p',
])

/** 允许保留的标签（其余一律剥壳保留子节点） */
const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'hr',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'del',
  'strike',
  'code',
  'pre',
  'a',
  'img',
  'mark',
  'sub',
  'sup',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'span',
])

const SAFE_PROTOCOL_RE = /^(https?:|mailto:|tel:|\/|#|\.\/|\.\.\/)/i

/** href/src 净化：仅放行 http(s)/mailto/tel/相对路径/锚点 */
export function sanitizeUrl(url: string | null | undefined): string | null {
  if (url === null || url === undefined) return null
  const trimmed = url.trim().replace(/[\r\n\t]/g, '')
  if (trimmed.length === 0) return null
  if (!SAFE_PROTOCOL_RE.test(trimmed)) return null
  return trimmed
}

function isSafeDsAttr(name: string, value: string): boolean {
  const match = name.match(/^data-ds-(color|bg|size|font|align)$/)
  if (match === null) return false
  if (match[1] === 'color' || match[1] === 'bg')
    return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(value)
  if (match[1] === 'size') return ['S', 'N', 'L', 'XL'].includes(value)
  if (match[1] === 'font') return ['sans', 'serif', 'mono'].includes(value)
  return ['left', 'center', 'right'].includes(value)
}

function cleanAttributes(el: Element): void {
  const tag = el.tagName.toLowerCase()
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLowerCase()
    const keep = (() => {
      if (tag === 'a' && name === 'href') {
        const safe = sanitizeUrl(attr.value)
        if (safe !== null) el.setAttribute('href', safe)
        return safe !== null
      }
      if (tag === 'img' && (name === 'src' || name === 'srcset')) {
        const safe = sanitizeUrl(attr.value)
        if (safe !== null) el.setAttribute('src', safe)
        return safe !== null
      }
      if ((tag === 'a' || tag === 'img') && name === 'title') return true
      if (tag === 'img' && name === 'alt') return true
      if ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) {
        return /^\d{1,3}$/.test(attr.value)
      }
      if ((tag === 'code' || tag === 'pre') && name === 'class') {
        // 代码块语言标注（language-*/lang-*）保留：粘贴与导入转 markdown 时还原围栏语言
        return /^(?:language|lang)-[\w+-]+$/i.test(attr.value.trim())
      }
      if (tag === 'span' && isSafeDsAttr(name, attr.value)) return true
      return false
    })()
    if (!keep) el.removeAttribute(attr.name)
  }
}

function unwrap(el: Element): void {
  const parent = el.parentNode
  if (parent === null) return
  while (el.firstChild !== null) parent.insertBefore(el.firstChild, el)
  parent.removeChild(el)
}

/** 深度清洗（仅处理 root 的子树，root 本身不动） */
function walkClean(root: Element): void {
  for (const child of [...root.children]) {
    cleanTree(child)
  }
}

function cleanTree(el: Element): void {
  for (const child of [...el.children]) {
    cleanTree(child)
  }
  const tag = el.tagName.toLowerCase()
  if (DROP_TAGS.has(tag)) {
    el.remove()
    return
  }
  if (!ALLOWED_TAGS.has(tag)) {
    unwrap(el)
    return
  }
  cleanAttributes(el)
  // span 清洗后无任何 data-ds-* 属性 → 剥壳（防裸 span 垃圾）
  if (tag === 'span' && el.attributes.length === 0) {
    unwrap(el)
  }
}

function dropEmptyParagraphs(root: Element): void {
  for (const p of [...root.querySelectorAll('p')]) {
    if (p.textContent === null || p.textContent.trim().length === 0) {
      if (p.querySelector('img') === null) p.remove()
    }
  }
}

/**
 * 清洗粘贴的富文本 HTML：返回可安全交给 Tiptap 的 HTML 字符串。
 * - 注释先行正则剥离（DOM 树中注释节点遍历各端行为不一）；
 * - 非法标签剥壳保文本；垃圾标签整删；属性白名单过滤（无 style/class/id）；
 * - body 解析兜底：个别 DOM 实现（如 happy-dom 全局 DOMParser）不建 body，
 *   退化用 div 容器 innerHTML 解析。
 */
export function cleanPastedHtml(html: string): string {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, '')
  let root: Element | null = null
  try {
    const doc = new DOMParser().parseFromString(withoutComments, 'text/html')
    root = doc.body ?? doc.documentElement ?? null
  } catch {
    root = null
  }
  if (root === null || root === undefined) {
    const container = document.createElement('div')
    container.innerHTML = withoutComments
    root = container
  }
  walkClean(root)
  dropEmptyParagraphs(root)
  return root.innerHTML
}

/** Word/Excel 粘贴标记识别（mso 命名空间 / Office XML） */
export function isOfficeHtml(html: string): boolean {
  return /mso-|class=["']?Mso|<o:|<v:|urn:schemas-microsoft-com|<st1:|Microsoft Excel/i.test(html)
}

export function htmlContainsTable(html: string): boolean {
  return /<table[\s>]/i.test(html)
}

/* ---------------- 纯文本粘贴分类 ---------------- */

/**
 * TSV → markdown 表格：所有非空行都含制表符时转换（首行为表头）；
 * 单元格内的 `|` 与换行转义，否则返回 null（不适用）。
 */
export function tsvToMarkdownTable(text: string): string | null {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0)
  if (lines.length < 2) return null
  if (!lines.every((line) => line.includes('\t'))) return null

  const rows = lines.map((line) => line.split('\t').map((cell) => cell.trim()))
  const width = Math.max(...rows.map((row) => row.length))
  const escape = (cell: string): string => cell.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const toLine = (row: string[]): string => `| ${row.map((cell) => escape(cell)).join(' | ')} |`
  const header = toLine([...rows[0]!])
  const delimiter = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`
  const body = rows.slice(1).map(toLine).join('\n')
  return [header, delimiter, body].join('\n')
}

const CODE_SIGNAL_RE =
  /;|\{|\}|=>|::|\(\)|\bfunction\b|\bimport\b|\bconst\b|\blet\b|\bvar\b|\breturn\b|\bclass\b|\bdef\b|#include|<\/?[a-z][a-z0-9-]*>/

/**
 * 「代码样」纯文本判定：多行 + 代码信号 ≥2（缩进 / 符号 / 函数形态），
 * 且中文占比低（中文正文列表粘贴不应误判为代码）。
 */
export function looksLikeCodeText(text: string): boolean {
  if (!text.includes('\n')) return false
  const lines = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0)
  if (lines.length < 2) return false

  let signals = 0
  if (lines.some((line) => /^[ \t]{2,}\S/.test(line))) signals += 1
  if (CODE_SIGNAL_RE.test(text)) signals += 1
  if (/^[a-z_$][\w$]*\s*\(/im.test(text)) signals += 1

  const compact = text.replace(/\s/g, '')
  if (compact.length === 0) return false
  const cjk = (compact.match(/[\u3400-\u9fff\uF900-\uFAFF]/g) ?? []).length
  if (cjk / compact.length > 0.3) return false

  return signals >= 2
}
