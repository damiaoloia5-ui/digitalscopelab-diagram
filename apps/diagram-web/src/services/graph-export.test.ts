/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest'

import { sampleClassDocument, sampleSequenceDocument } from '@digitalscopelab/diagram-core'

import { buildExportSvg, computeGraphBounds, exportFilename } from './graph-export'

function buildCanvasLikeSvg(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('class', 'graph-canvas')
  const content = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  content.setAttribute('transform', 'translate(120 80) scale(0.5)')
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'g')
  node.setAttribute('class', 'graph-node')
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  rect.setAttribute('x', '0')
  rect.setAttribute('y', '0')
  rect.setAttribute('width', '100')
  rect.setAttribute('height', '60')
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  ring.setAttribute('class', 'export-hide')
  node.append(rect, ring)
  content.append(node)
  svg.append(content)
  return svg
}

describe('graph-export', () => {
  it('buildExportSvg：剔除交互装饰、重置变换、viewBox 取内容包围盒', () => {
    const svg = buildCanvasLikeSvg()
    const bounds = { minX: 0, minY: 0, width: 200, height: 120 }
    const text = buildExportSvg(svg, bounds, '演示类图')
    expect(text).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(text).toContain('viewBox="0 0 200 120"')
    expect(text).toContain('translate(0 0) scale(1)')
    expect(text).not.toContain('export-hide')
    expect(text).toContain('演示类图')
  })

  it('computeGraphBounds：类图示例取包围盒 + 内边距', () => {
    const document = sampleClassDocument()
    const positions = Object.fromEntries(
      document.semantic.elements.map((element, index) => [element.id, { x: index * 240, y: 40 }]),
    )
    const bounds = computeGraphBounds('UML_CLASS', document.semantic.elements, positions)
    expect(bounds.width).toBeGreaterThan(240)
    expect(bounds.minX).toBeLessThan(0)
    expect(bounds.minY).toBeLessThan(40)
  })

  it('时序图：maxY 扩展到消息时间轴（C3 专用语义）', () => {
    const document = sampleSequenceDocument()
    // sequence 语义无 elements；以参与者位置 + maxY 验证取景扩展
    const positions = Object.fromEntries(
      document.semantic.participants.map((participant, index) => [
        participant.id,
        { x: index * 190, y: 40 },
      ]),
    )
    const bounds = computeGraphBounds('UML_SEQUENCE', [], positions, { maxY: 160 + 4 * 64 })
    expect(bounds.height).toBeGreaterThan(300)
  })

  it('exportFilename：非法字符替换', () => {
    expect(exportFilename('类图: 用户/订单*', 'svg')).toBe('类图-用户-订单.svg')
    expect(exportFilename('   ', 'png')).toBe('diagram.png')
  })
})
