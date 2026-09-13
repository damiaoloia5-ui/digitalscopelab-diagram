import { type DIAGRAM_TYPES } from '@digitalscopelab/diagram-core'
import type {
  GraphConnection,
  GraphDiagramType,
  GraphElement,
  SequenceDocumentV2,
} from '@digitalscopelab/diagram-core'

import { computeParallelIndexes, routeBounds, routeGraphEdge } from './graph-edge-routing'
import { measureGraphElement } from './graph-measure'
import { currentDictionary } from '../locales'
import { PNG_BASE_SCALE, pngScaleFor } from './png-scale'
import { buildSequenceScene } from '../render/scene'
import { TEXT_TOKENS } from '../render/font-tokens'

/**
 * 图形图种导出（F2 / ADR-013）：从画布 SVG 克隆生成 WYSIWYG 产物。
 *
 * - SVG：克隆 live SVG（节点/连线全部是表现属性内联），剔除 .export-hide 交互装饰，
 *   viewBox 按内容包围盒重设——所见即所得，无需独立渲染器；
 * - PNG：SVG → Image → canvas（常规 2x，超大画布按浏览器上限自动降档）；
 * - JSON：文档本体（非渲染器状态）。
 */

const PADDING = 48

/** 时序参与者盒在仅有 positions（无 semantic）时的最小宽度 */
const SEQUENCE_PARTICIPANT_MIN_WIDTH = 110

/**
 * 时序图完整导出取景（T05/D04）：参与者/生命线/消息标签/自消息回环/
 * 激活条/组合片段全部纳入同一场景 bounds，预览与导出同界。
 */
export function sequenceExportBounds(document: SequenceDocumentV2): GraphExportBounds {
  const { bounds } = buildSequenceScene(document)
  return {
    minX: bounds.minX - PADDING,
    minY: bounds.minY - PADDING,
    width: bounds.maxX - bounds.minX + PADDING * 2,
    height: bounds.maxY - bounds.minY + PADDING * 2,
  }
}

export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export interface GraphExportBounds {
  minX: number
  minY: number
  width: number
  height: number
}

export function computeGraphBounds(
  type: (typeof DIAGRAM_TYPES)[number],
  elements: GraphElement[],
  positions: Record<string, { x: number; y: number }>,
  extra?: { maxY?: number; connections?: GraphConnection[] },
): GraphExportBounds {
  // 时序图（专用语义）：完整取景走 sequenceExportBounds(document)；
  // 此处仅按 positions 提供的参与者盒 + maxY 扩展（修复空 elements 退化为 96px 宽）。
  if (type === 'UML_SEQUENCE') {
    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = extra?.maxY ?? Number.NEGATIVE_INFINITY
    for (const position of Object.values(positions)) {
      minX = Math.min(minX, position.x)
      minY = Math.min(minY, position.y)
      maxX = Math.max(maxX, position.x + SEQUENCE_PARTICIPANT_MIN_WIDTH)
      maxY = Math.max(maxY, position.y + 52)
    }
    if (!Number.isFinite(minX)) {
      return { minX: 0, minY: 0, width: PADDING * 2, height: PADDING * 2 }
    }
    return {
      minX: minX - PADDING,
      minY: minY - PADDING,
      width: maxX - minX + PADDING * 2,
      height: maxY - minY + PADDING * 2,
    }
  }
  const geometryType: GraphDiagramType = type === 'ER' ? 'FLOWCHART' : type
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const element of elements) {
    const position = positions[element.id]
    if (position === undefined) continue
    const size = measureGraphElement(geometryType, element)
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x + size.width)
    maxY = Math.max(maxY, position.y + size.height)
  }
  // 连线几何（折线/自环）+ 标签必须完整进入取景，导出不裁切
  if ((extra?.connections?.length ?? 0) > 0) {
    const elementMap = new Map(elements.map((element) => [element.id, element]))
    const parallelIndexes = computeParallelIndexes(extra?.connections ?? [])
    const routes = (extra?.connections ?? [])
      .map(
        (connection) =>
          routeGraphEdge(geometryType, elementMap, positions, connection, {
            parallelIndex: parallelIndexes.get(connection.id) ?? 0,
          })?.points ?? null,
      )
      .filter((route): route is Array<{ x: number; y: number }> => route !== null)
    const edgeBox = routeBounds(routes)
    if (edgeBox !== null) {
      minX = Math.min(minX, edgeBox.minX)
      minY = Math.min(minY, edgeBox.minY)
      maxX = Math.max(maxX, edgeBox.maxX)
      maxY = Math.max(maxY, edgeBox.maxY)
    }
  }
  if (extra?.maxY !== undefined) maxY = Math.max(maxY, extra.maxY)
  if (!Number.isFinite(minX)) {
    // 时序（专用语义）：参与者由 positions 提供，元素列表为空但 maxY 已扩展
    return {
      minX: 0,
      minY: 0,
      width: PADDING * 2,
      height: Number.isFinite(maxY) ? maxY + PADDING * 2 : PADDING * 2,
    }
  }
  return {
    minX: minX - PADDING,
    minY: minY - PADDING,
    width: maxX - minX + PADDING * 2,
    height: maxY - minY + PADDING * 2,
  }
}

export function buildExportSvg(
  canvas: SVGSVGElement,
  bounds: GraphExportBounds,
  title?: string,
): string {
  const clone = canvas.cloneNode(true) as SVGSVGElement
  // 剔除交互装饰（选中环等）
  for (const decoration of Array.from(clone.querySelectorAll('.export-hide'))) {
    decoration.remove()
  }
  // 重置视口变换：内容层 g 的 transform 置空，viewBox 直接采用世界坐标包围盒
  const content = clone.querySelector('g')
  if (content !== null) content.setAttribute('transform', 'translate(0 0) scale(1)')
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('viewBox', `${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`)
  clone.setAttribute('width', String(Math.round(bounds.width)))
  clone.setAttribute('height', String(Math.round(bounds.height)))
  clone.removeAttribute('class')
  if (title !== undefined && title.length > 0) {
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text')
    label.setAttribute('x', String(bounds.minX + PADDING / 2))
    label.setAttribute('y', String(bounds.minY + PADDING / 2 + 8))
    label.setAttribute('font-family', TEXT_TOKENS.label.family)
    label.setAttribute('font-size', String(TEXT_TOKENS.label.size))
    label.setAttribute('fill', '#94a3b8')
    label.textContent = xmlEscape(title)
    clone.insertBefore(label, clone.firstChild)
  }
  const serialized = new XMLSerializer().serializeToString(clone)
  return `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`
}

export function downloadSvg(svgText: string, filename: string): void {
  triggerDownload(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), filename)
}

export async function downloadPng(
  svgText: string,
  filename: string,
  options?: { transparent?: boolean; scale?: number },
): Promise<void> {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const image = await loadImage(url)
    // 默认 2x（可经 options.scale 提升）；超大画布按浏览器画布上限自动降档
    const scale = pngScaleFor(image.width, image.height, options?.scale ?? PNG_BASE_SCALE)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (context === null) throw new Error(currentDictionary().errors.canvasContextUnavailable)
    if (options?.transparent !== true) {
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (pngBlob === null) throw new Error(currentDictionary().errors.pngEncodeFailed)
    triggerDownload(pngBlob, filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function downloadJson(text: string, filename: string): void {
  triggerDownload(new Blob([text], { type: 'application/json;charset=utf-8' }), filename)
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(currentDictionary().errors.svgImageLoadFailed))
    image.src = url
  })
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 导出文件名（与文档名一致，非法字符替换并折叠分隔符） */
export function exportFilename(name: string, extension: string): string {
  const safe = name
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return `${safe.length > 0 ? safe : 'diagram'}.${extension}`
}
