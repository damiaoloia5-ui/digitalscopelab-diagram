import type {
  DiagramDocumentV2,
  RelationalProjection,
  ViewportState,
} from '@digitalscopelab/diagram-core'

import {
  cardinalityLabels,
  crowFootPath,
  groupEdgesByPair,
  oneTickPath,
  routeEdge,
} from '../components/er/edge-routing'
import { measureEntityNode, truncateText } from '../components/er/measure'

/**
 * 导出服务（全部在客户端生成，符合"云端只存 JSON"的存储策略）。
 *
 * - SVG：从 relational 投影独立构建（与画布同一路由几何，含 parallel 错峰），文本一律 XML 转义；
 * - PNG：SVG → Image → canvas（2x）；
 * - JSON：序列化 v2 文档（写回当前 notation 视口）。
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

export function computeBounds(view: RelationalProjection): ExportBounds {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const node of view.nodes) {
    const metrics = measureEntityNode(node)
    const position = node.position
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x + metrics.width)
    maxY = Math.max(maxY, position.y + metrics.height)
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, width: PADDING * 2, height: PADDING * 2 }
  return {
    minX: minX - PADDING,
    minY: minY - PADDING,
    width: maxX - minX + PADDING * 2,
    height: maxY - minY + PADDING * 2,
  }
}

/** 从投影构建独立 SVG 文本（视觉与画布一致；内容全部转义） */
export interface SvgSemanticsInput {
  relations: Array<{
    id: string
    cardinality: '1:1' | '1:N' | 'M:N'
    sourceParticipation: 'total' | 'partial'
    targetParticipation: 'total' | 'partial'
  }>
}

export function buildSvg(view: RelationalProjection, semantics?: SvgSemanticsInput): string {
  const bounds = computeBounds(view)
  const parts: string[] = []

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(bounds.width)}" height="${Math.ceil(bounds.height)}" viewBox="${bounds.minX} ${bounds.minY} ${Math.ceil(bounds.width)} ${Math.ceil(bounds.height)}" font-family="Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif">`,
  )
  parts.push(
    `<rect x="${bounds.minX}" y="${bounds.minY}" width="${Math.ceil(bounds.width)}" height="${Math.ceil(bounds.height)}" fill="#ffffff"/>`,
  )

  // 边（laneIndex 与画布一致，导出不丢 parallel 错峰）
  const laneById = laneIndexByEdgePair(view)
  const semanticsById = new Map((semantics?.relations ?? []).map((item) => [item.id, item]))
  for (const edge of view.edges) {
    const route = routeEdge(view, edge, laneById.get(edge.id) ?? 0)
    if (route === null) continue
    parts.push(
      `<path d="${route.path}" fill="none" stroke="#6f7b90" stroke-width="1.6"/>`,
      `<path d="${crowFootPath(route.source)}" fill="none" stroke="#6f7b90" stroke-width="1.6"/>`,
      `<path d="${oneTickPath(route.target)}" fill="none" stroke="#6f7b90" stroke-width="1.6"/>`,
    )
    const relation = semanticsById.get(edge.id)
    if (relation !== undefined) {
      const labels = cardinalityLabels(relation)
      parts.push(
        `<text x="${route.source.x + route.source.direction * 34}" y="${route.source.y - 8}" font-size="10.5" fill="#6f7b90" text-anchor="${route.source.direction === 1 ? 'start' : 'end'}" font-family="ui-monospace, Consolas, monospace">${labels.source}</text>`,
        `<text x="${route.target.x + route.target.direction * 34}" y="${route.target.y - 8}" font-size="10.5" fill="#6f7b90" text-anchor="${route.target.direction === 1 ? 'start' : 'end'}" font-family="ui-monospace, Consolas, monospace">${labels.target}</text>`,
      )
    }
  }

  // 节点
  for (const node of view.nodes) {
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

    node.data.fields.forEach((field: (typeof node.data.fields)[number], index: number) => {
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

export function exportSvg(
  view: RelationalProjection,
  name: string,
  semantics?: SvgSemanticsInput,
): void {
  downloadBlob(buildSvg(view, semantics), `${safeFileName(name)}.svg`, 'image/svg+xml')
}

export async function exportPng(
  view: RelationalProjection,
  name: string,
  semantics?: SvgSemanticsInput,
): Promise<void> {
  const svg = buildSvg(view, semantics)
  const bounds = computeBounds(view)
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
      downloadBlob(blobPng, `${safeFileName(name)}.png`, 'image/png')
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function exportJson(document: DiagramDocumentV2, viewport: ViewportState): void {
  const notation = document.settings.notation
  const exported: DiagramDocumentV2 = {
    ...document,
    views: {
      ...document.views,
      [notation]: { ...document.views[notation], viewport },
    },
  }
  downloadBlob(
    JSON.stringify(exported, null, 2),
    `${safeFileName(document.metadata.name)}.json`,
    'application/json',
  )
}

function laneIndexByEdgePair(view: RelationalProjection): Map<string, number> {
  const lanes = new Map<string, number>()
  for (const list of groupEdgesByPair(view).values()) {
    list.forEach((edge, index) => lanes.set(edge.id, index))
  }
  return lanes
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'diagram'
}
