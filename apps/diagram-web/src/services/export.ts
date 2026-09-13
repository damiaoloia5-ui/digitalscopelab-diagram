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
import { currentDictionary } from '../locales'
import { PNG_BASE_SCALE, pngScaleFor } from './png-scale'

/**
 * 导出服务（全部在客户端生成，符合"云端只存 JSON"的存储策略）。
 *
 * - SVG：从 relational 投影独立构建（与画布同一路由几何，含 parallel 错峰），文本一律 XML 转义；
 * - PNG：SVG → Image → canvas（常规 2x，超大画布按浏览器上限自动降档）；
 * - JSON：序列化 v2 文档（写回当前 notation 视口）。
 */

const PADDING = 48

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

export function buildSvg(
  view: RelationalProjection,
  semantics?: SvgSemanticsInput,
  options?: { transparent?: boolean },
): string {
  const bounds = computeBounds(view)
  const parts: string[] = []

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(bounds.width)}" height="${Math.ceil(bounds.height)}" viewBox="${bounds.minX} ${bounds.minY} ${Math.ceil(bounds.width)} ${Math.ceil(bounds.height)}" font-family="Inter, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif">`,
  )
  // Phase 6.4.4：默认白底；transparent 时不画背景矩形（浅色文字由描边兜底可读性）
  if (options?.transparent !== true) {
    parts.push(
      `<rect x="${bounds.minX}" y="${bounds.minY}" width="${Math.ceil(bounds.width)}" height="${Math.ceil(bounds.height)}" fill="#ffffff"/>`,
    )
  }

  // 边（laneIndex 与画布一致，导出不丢 parallel 错峰；扇出排序与中点基数标签同画布）
  const laneById = laneIndexByEdgePair(view)
  const semanticsById = new Map((semantics?.relations ?? []).map((item) => [item.id, item]))
  const fanOutOrders = fanOutOrderByEdge(view)
  for (const edge of view.edges) {
    const route = routeEdge(
      view,
      edge,
      laneById.get(edge.id) ?? 0,
      undefined,
      fanOutOrders.get(edge.id),
    )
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
      // 中点基数标签（与画布一致：1:1 / 1:N / M:N）
      const mid = midpointOfPath(route.path)
      if (mid !== null) {
        parts.push(
          `<text x="${mid.x}" y="${mid.y - 10}" font-size="11" font-weight="600" fill="#475569" text-anchor="middle" font-family="ui-monospace, Consolas, monospace" stroke="#fbfcfe" stroke-width="3.5" paint-order="stroke">${relation.cardinality}</text>`,
        )
      }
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
  options?: { transparent?: boolean; scale?: number },
): Promise<void> {
  const svg = buildSvg(view, semantics, options)
  const bounds = computeBounds(view)
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error(currentDictionary().errors.svgRasterizeFailed))
      element.src = url
    })

    const canvas = document.createElement('canvas')
    // 默认 2x（options.scale 可提升）；超大画布按浏览器画布上限自动降档
    const scale = pngScaleFor(bounds.width, bounds.height, options?.scale ?? PNG_BASE_SCALE)
    canvas.width = Math.max(1, Math.ceil(bounds.width * scale))
    canvas.height = Math.max(1, Math.ceil(bounds.height * scale))
    const context = canvas.getContext('2d')
    if (context === null) throw new Error(currentDictionary().errors.canvasUnavailable)
    if (options?.transparent !== true) {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    context.scale(scale, scale)
    context.drawImage(image, 0, 0, bounds.width, bounds.height)

    const blobPng = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (blobPng === null) throw new Error(currentDictionary().errors.pngEncodeFailed)
    downloadBlob(blobPng, `${safeFileName(name)}.png`, 'image/png')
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

/** 与画布 fanOutOrders 相同的排序逻辑（导出与屏幕一致） */
function fanOutOrderByEdge(
  view: RelationalProjection,
): Map<string, { sourceRank: number; sourceCount: number }> {
  const orders = new Map<string, { sourceRank: number; sourceCount: number }>()
  const bySource = new Map<string, Array<(typeof view.edges)[number]>>()
  for (const edge of view.edges) {
    const list = bySource.get(edge.source.nodeId) ?? []
    list.push(edge)
    bySource.set(edge.source.nodeId, list)
  }
  const centerOf = (nodeId: string): number =>
    view.nodes.find((node) => node.id === nodeId)?.position.y ?? 0
  for (const [, list] of bySource) {
    if (list.length < 2) continue
    const sorted = [...list].sort((a, b) => centerOf(a.target.nodeId) - centerOf(b.target.nodeId))
    sorted.forEach((edge, index) => {
      orders.set(edge.id, { sourceRank: index, sourceCount: sorted.length })
    })
  }
  return orders
}

/** 折线中点（按长度参数化） */
function midpointOfPath(path: string): { x: number; y: number } | null {
  const points: Array<{ x: number; y: number }> = []
  const commands = path.match(/(?:M|L) (-?[\d.]+) (-?[\d.]+)/g) ?? []
  for (const command of commands) {
    const parts = command.split(' ')
    const x = Number(parts[1])
    const y = Number(parts[2])
    if (Number.isFinite(x) && Number.isFinite(y)) points.push({ x, y })
  }
  if (points.length < 2) return null
  const totalLen = points
    .slice(1)
    .reduce(
      (sum, point, index) =>
        sum + Math.abs(point.x - points[index]!.x) + Math.abs(point.y - points[index]!.y),
      0,
    )
  let walked = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]!
    const b = points[index]!
    const segLen = Math.abs(b.x - a.x) + Math.abs(b.y - a.y)
    if (walked + segLen >= totalLen / 2) {
      const t = (totalLen / 2 - walked) / segLen
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
    walked += segLen
  }
  return points[Math.floor(points.length / 2)] ?? null
}
