import type { ErEntityNode } from '@digitalscopelab/diagram-core'

/**
 * ER 节点几何度量（确定性估算，无 DOM 依赖）。
 *
 * 渲染与布局共用同一套度量，保证：所见即所排、布局结果可复现。
 * 字符宽度按拉丁/全宽两档估算（与实际渲染字体的误差由截断兜底）。
 */

const FONT_SIZE_NAME = 12.5
const FONT_SIZE_TYPE = 11.5
const LATIN_WIDTH = 0.62
const FULLWIDTH_WIDTH = 1.0

export const NODE_HEADER_HEIGHT = 36
export const NODE_ROW_HEIGHT = 25
export const NODE_PADDING_Y = 10
export const NODE_MIN_WIDTH = 200
export const NODE_MAX_WIDTH = 470
/** 名称列 + 类型列之间的保留间隙 */
const COLUMN_GAP = 24
const BADGE_WIDTH = 20

export function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    const fullwidth =
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    width += fullwidth ? FULLWIDTH_WIDTH : LATIN_WIDTH
  }
  return width * fontSize
}

export function truncateText(text: string, maxWidth: number, fontSize: number): string {
  if (estimateTextWidth(text, fontSize) <= maxWidth) return text
  let result = ''
  let width = estimateTextWidth('…', fontSize)
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    const fullwidth =
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff00 && code <= 0xffef)
    const charWidth = (fullwidth ? FULLWIDTH_WIDTH : LATIN_WIDTH) * fontSize
    if (width + charWidth > maxWidth) break
    result += char
    width += charWidth
  }
  return `${result}…`
}

export interface EntityMetrics {
  width: number
  height: number
  /** 字段行中心相对节点顶部的 y 坐标 */
  fieldCenterY: (fieldIndex: number) => number
}

export function measureEntityNode(node: ErEntityNode): EntityMetrics {
  const nameWidth = estimateTextWidth(node.data.name, FONT_SIZE_NAME + 1.5)
  let fieldsWidth = 0
  for (const field of node.data.fields) {
    const rowWidth =
      BADGE_WIDTH +
      estimateTextWidth(field.name, FONT_SIZE_NAME) +
      COLUMN_GAP +
      estimateTextWidth(field.type, FONT_SIZE_TYPE)
    fieldsWidth = Math.max(fieldsWidth, rowWidth)
  }
  const contentWidth = Math.max(nameWidth + 28, fieldsWidth + 24)
  const width = Math.min(NODE_MAX_WIDTH, Math.max(NODE_MIN_WIDTH, Math.ceil(contentWidth)))

  const height = NODE_HEADER_HEIGHT + node.data.fields.length * NODE_ROW_HEIGHT + NODE_PADDING_Y

  return {
    width,
    height,
    fieldCenterY: (fieldIndex: number) =>
      NODE_HEADER_HEIGHT + fieldIndex * NODE_ROW_HEIGHT + NODE_ROW_HEIGHT / 2 + 4,
  }
}
