/**
 * Rich Text 模式纯函数层（Authoring v1 Phase F）：
 * - data-ds-* 受控 HTML 的 token 白名单（color/bg=#hex、size、font、align）；
 * - detectRichModeLoss：进入 Rich 模式前的「不可无损」语法检测器；
 * - 该模块不依赖 Tiptap / DOM，供编辑器组件与单测共用。
 */

/* ---------------- data-ds-* token 白名单 ---------------- */

export const DS_COLOR_RE = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/

export const DS_SIZES = ['S', 'N', 'L', 'XL'] as const
export const DS_FONTS = ['sans', 'serif', 'mono'] as const
export const DS_ALIGNS = ['left', 'center', 'right'] as const

export type DsSize = (typeof DS_SIZES)[number]
export type DsFont = (typeof DS_FONTS)[number]
export type DsAlign = (typeof DS_ALIGNS)[number]

export type DsAttrKind = 'color' | 'bg' | 'size' | 'font' | 'align'

export const DS_ATTRS: Record<DsAttrKind, string> = {
  color: 'data-ds-color',
  bg: 'data-ds-bg',
  size: 'data-ds-size',
  font: 'data-ds-font',
  align: 'data-ds-align',
}

export function isValidDsToken(kind: DsAttrKind, value: string | null | undefined): boolean {
  if (value === null || value === undefined) return false
  switch (kind) {
    case 'color':
    case 'bg':
      return DS_COLOR_RE.test(value)
    case 'size':
      return (DS_SIZES as readonly string[]).includes(value)
    case 'font':
      return (DS_FONTS as readonly string[]).includes(value)
    case 'align':
      return (DS_ALIGNS as readonly string[]).includes(value)
  }
}

/** span 上除 data-ds-* 外不得携带任何属性（禁止 style/class 注入） */
export function isCleanDsSpan(attrString: string): boolean {
  const attrs = parseTagAttrs(attrString)
  if (attrs.length === 0) return false
  return attrs.every(([name, value]) => {
    const dsMatch = name.match(/^data-ds-(color|bg|size|font|align)$/)
    if (dsMatch === null) return false
    return isValidDsToken(dsMatch[1] as DsAttrKind, value)
  })
}

/* ---------------- 不可无损检测器 ---------------- */

export interface RichLossyFinding {
  id: 'html-comment' | 'raw-html' | 'footnote' | 'container'
  label: string
  count: number
  sample: string
}

/** 富文本粘贴/Rich 模式可原样理解的行内 HTML 标签 */
const RAW_HTML_ALLOWED_TAGS = new Set([
  'u',
  'mark',
  'sub',
  'sup',
  'br',
  'hr',
  'b',
  'strong',
  'i',
  'em',
  's',
  'del',
  'strike',
  'a',
  'img',
  'code',
])

/** 掩掉 fenced code block / 行内 code，避免代码内容误报 */
function maskCode(markdown: string): string {
  return markdown
    .replace(/(```|~~~)[\s\S]*?\1/g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/`[^`\n]*`/g, (span) => span.replace(/[^ ]/g, ' '))
}

function toFinding(
  id: RichLossyFinding['id'],
  label: string,
  matches: RegExpMatchArray[],
): RichLossyFinding | null {
  if (matches.length === 0) return null
  const sample = (matches[0]?.[0] ?? '').replace(/\s+/g, ' ').slice(0, 60)
  return { id, label, count: matches.length, sample }
}

/**
 * 检测 markdown 中 tiptap-markdown 无法结构化表达的语法：
 * - HTML 注释（ProseMirror 解析时直接丢弃）；
 * - 白名单外的原始 HTML（div/span style 等被剥壳，属性丢失）；
 * - 脚注 [^1]（以纯文本形式保留但语义降级）；
 * - ::: 容器指令（以纯文本形式保留，Rich 内不可结构化编辑）。
 */
export function detectRichModeLoss(markdown: string): RichLossyFinding[] {
  const text = maskCode(markdown)
  const findings: RichLossyFinding[] = []

  const comment = toFinding('html-comment', 'HTML 注释', [...text.matchAll(/<!--[\s\S]*?-->/g)])
  if (comment !== null) findings.push(comment)

  const rawTagMatches: RegExpMatchArray[] = []
  for (const match of text.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:\s[^>]*)?)(\/?)>/g)) {
    const closing = match[1] === '/'
    const name = (match[2] ?? '').toLowerCase()
    if (name === 'span') {
      // 开标签仅允许携带合法 data-ds-* token；闭标签无属性、恒可配对
      if (!closing && !isCleanDsSpan(match[3] ?? '')) rawTagMatches.push(match)
      continue
    }
    if (!RAW_HTML_ALLOWED_TAGS.has(name) && !closing) rawTagMatches.push(match)
  }
  const rawHtml = toFinding('raw-html', '白名单外的原始 HTML', rawTagMatches)
  if (rawHtml !== null) findings.push(rawHtml)

  const footnote = toFinding('footnote', '脚注语法', [...text.matchAll(/\[\^[^\]\s]+\]/g)])
  if (footnote !== null) findings.push(footnote)

  const container = toFinding('container', '::: 容器指令', [...text.matchAll(/^:::.*$/gm)])
  if (container !== null) findings.push(container)

  return findings
}

/* ---------------- 内部工具 ---------------- */

function parseTagAttrs(attrString: string): Array<[string, string]> {
  const attrs: Array<[string, string]> = []
  for (const match of attrString.matchAll(
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g,
  )) {
    const name = (match[1] ?? '').toLowerCase()
    let value = match[2] ?? ''
    if (value.startsWith('"') || value.startsWith("'")) value = value.slice(1, -1)
    attrs.push([name, value])
  }
  return attrs
}
