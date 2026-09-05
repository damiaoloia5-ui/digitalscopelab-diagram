import type { DiagramDocument } from '@digitalscopelab/diagram-core'

import { measureEntityNode, truncateText } from '../components/er/measure'
import { crowFootPath, oneTickPath, routeEdge } from '../components/er/edge-routing'

/**
 * 导出服务（全部在客户端生成，符合"云端只存 JSON"的存储策略）。
 *
 * - SVG：从 DiagramDocument 独立构建（复用渲染层几何函数），文本一律 XML 转义；
 * - PNG：SVG → Image → canvas（2x）；
 * - JSON：直接序列化文档。
 */

const PADDING = 48
const PNG_SCALE = 2

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export interface ExportBounds {
  minX: number
  minY: number
  width: number
  height: number
}

export function computeBounds(document: DiagramDocument): ExportBounds {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const node of document.nodes) {
    const metrics = measureEntityNode(node)
    minX = Math.min(minX, node.position.x)
    minY = Math.min(minY, node.position.y)
    maxX = Math.max(maxX, node.position.x + metrics.width)
    maxY = Math.max(maxY, node.position.y + metrics.height)
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, width: PADDING * 2, height: PADDING * 2 }
  return {
    minX: minX - PADDING,
    minY: minY - PADDING,
    width: maxX - minX + PADDING * 2,
    height: maxY - minY + PADDING * 2,
  }
}

/** 从文档构建独立 SVG 文本（视觉与画布渲染一致，内容全部转义） */
export function buildSvg(document: DiagramDocument): string {
  const bounds = computeBounds(document)
  const parts: string[] = []

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(bounds.width)}" height="${Math.ceil(bounds.height)}" viewBox="${bounds.minX} ${bounds.minY} ${Math.ceil(bounds.width)} ${Math.ceil(bounds.height)}" font-family="Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif">`,
  )
  parts.push(`<title>${xmlEscape(document.metadata.name)}</title>`)
  parts.push(
    `<rect x="${bounds.minX}" y="${bounds.minY}" width="${Math.ceil(bounds.width)}" height="${Math.ceil(bounds.height)}" fill="#ffffff"/>`,
  )

  // 边
  for (const edge of document.edges) {
    const route = routeEdge(document, edge)
    if (route === null) continue
    parts.push(
      `<path d="${route.path}" fill="none" stroke="#6f7b90" stroke-width="1.6"/>`,
      `<path d="${crowFootPath(route.source)}" fill="none" stroke="#6f7b90" stroke-width="1.6"/>`,
      `<path d="${oneTickPath(route.target)}" fill="none" stroke="#6f7b90" stroke-width="1.6"/>`,
    )
  }

  // 节点
  for (const node of document.nodes) {
    const metrics = measureEntityNode(node)
    const { x, y } = node.position
    const width = metrics.width
    const height = metrics.height

    parts.push(
      `<g transform="translate(${x} ${y})">`,
      `<rect width="${width}" height="${height}" rx="10" fill="#ffffff" stroke="#e4e7ee"/>`,
      `<path d="M 0 10 a 10 10 0 0 1 10 -10 h ${width - 20} a 10 10 0 0 1 10 10 v 26 h -${width} z" fill="#eef2fb" stroke="#e4e7ee"/>`,
    )

    const titleText = truncateText(node.data.name, width - 60, 14)
    parts.push(
      `<text x="14" y="23.5" font-size="14" font-weight="650" fill="#101830">${xmlEscape(titleText)}</text>`,
    )

    node.data.fields.forEach((field, index) => {
      const centerY = metrics.fieldCenterY(index)
      if (field.primaryKey) {
        parts.push(
          `<text x="12" y="${centerY + 4}" font-size="9.5" font-weight="700" fill="#b8860b" font-family="ui-monospace, Consolas, monospace">PK</text>`,
        )
      } else if (field.foreignKey !== undefined) {
        parts.push(
          `<text x="12" y="${centerY + 4}" font-size="9.5" font-weight="700" fill="#2456e6" font-family="ui-monospace, Consolas, monospace">FK</text>`,
        )
      } else if (field.unique) {
        parts.push(
          `<text x="12" y="${centerY + 4}" font-size="9.5" font-weight="700" fill="#0e9f8a" font-family="ui-monospace, Consolas, monospace">UQ</text>`,
        )
      }
      const nameWeight = !field.nullable && !field.primaryKey ? '600' : '400'
      parts.push(
        `<text x="34" y="${centerY + 4}" font-size="12.5" font-weight="${nameWeight}" fill="#232b3d">${xmlEscape(truncateText(field.name, width * 0.46, 12.5))}</text>`,
        `<text x="${width - 12}" y="${centerY + 4}" font-size="11.5" fill="#5b6879" text-anchor="end" font-family="ui-monospace, Consolas, monospace">${xmlEscape(truncateText(field.type, width * 0.42, 11.5))}</text>`,
      )
    })

    parts.push('</g>')
  }

  parts.push('</svg>')
  return parts.join('\n')
}

export function downloadBlob(content: BlobPart, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

export function exportSvg(document: DiagramDocument): void {
  downloadBlob(buildSvg(document), `${safeFileName(document.metadata.name)}.svg`, 'image/svg+xml')
}

export async function exportPng(target: DiagramDocument): Promise<void> {
  const svg = buildSvg(target)
  const bounds = computeBounds(target)
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('SVG 光栅化失败'))
      element.src = url
    })

    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(bounds.width * PNG_SCALE)
    canvas.height = Math.ceil(bounds.height * PNG_SCALE)
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('Canvas 不可用')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.scale(PNG_SCALE, PNG_SCALE)
    context.drawImage(image, 0, 0, bounds.width, bounds.height)

    const blobPng = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (blobPng !== null) {
      downloadBlob(blobPng, `${safeFileName(target.metadata.name)}.png`, 'image/png')
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function exportJson(document: DiagramDocument): void {
  downloadBlob(
    JSON.stringify({ ...document, viewport: { ...document.viewport } }, null, 2),
    `${safeFileName(document.metadata.name)}.json`,
    'application/json',
  )
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'diagram'
}
