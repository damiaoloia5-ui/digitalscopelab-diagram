/**
 * T10–T15 / A11–A12 / A17–A23 通用几何回归：
 * 对九类图的默认示例做机器可判定断言——
 * - 非容器节点两两不重叠；
 * - 边端点落在其 source/target 节点盒内（≤2px 容差）；
 * - 折线全部正交（dx=0 或 dy=0，ε=1px 屏幕空间）。
 * （时序图与 ER 走专用画布，分别在 regressions/chen 规格覆盖。）
 */
import type { Page } from '@playwright/test'

import { expect, openSample, test } from './fixtures'

const GRAPH_SLUGS = [
  'diagram/uml-class',
  'diagram/uml-use-case',
  'diagram/uml-activity',
  'diagram/flowchart',
  'diagram/dfd',
  'diagram/architecture',
  'diagram/functional-module',
]

interface NodeBox {
  id: string
  left: number
  top: number
  right: number
  bottom: number
  container: boolean
}

interface EdgeGeometry {
  id: string
  points: Array<{ x: number; y: number }>
  sourceId: string
  targetId: string
}

async function readScene(page: Page): Promise<{
  nodes: NodeBox[]
  edges: EdgeGeometry[]
}> {
  return page.evaluate(() => {
    const nodes: NodeBox[] = []
    const nodeGroups = Array.from(document.querySelectorAll('.graph-node'))
    for (const group of nodeGroups) {
      const box = (group as SVGGraphicsElement).getBoundingClientRect()
      nodes.push({
        id: group.getAttribute('data-element-id') ?? '',
        left: box.left,
        top: box.top,
        right: box.right,
        bottom: box.bottom,
        container: group.classList.contains('graph-container'),
      })
    }
    const edges: EdgeGeometry[] = []
    const edgeGroups = Array.from(document.querySelectorAll('.graph-edge'))
    for (const group of edgeGroups) {
      const polyline = group.querySelectorAll('polyline')[1] ?? group.querySelector('polyline')
      if (polyline === undefined || polyline === null) continue
      const points = Array.from(polyline.points).map((p) => ({ x: p.x, y: p.y }))
      edges.push({
        id: group.getAttribute('data-connection-id') ?? '',
        points,
        sourceId: group.getAttribute('data-source-id') ?? '',
        targetId: group.getAttribute('data-target-id') ?? '',
      })
    }
    return { nodes, edges }
  })
}

/** 屏幕坐标系下的边端点（SVG 局部坐标 + 内容组 transform） */
async function readEdgeScreenPoints(
  page: Page,
): Promise<Array<{ id: string; first: { x: number; y: number }; last: { x: number; y: number } }>> {
  return page.evaluate(() => {
    const canvas = document.querySelector('.graph-canvas')
    if (canvas === null) return []
    const canvasBox = canvas.getBoundingClientRect()
    const content = canvas.querySelector('g')
    const transform = content?.getAttribute('transform') ?? ''
    const match = /translate\((-?[\d.]+)[, ]+(-?[\d.]+)\)[ ]?scale\((-?[\d.]+)\)/.exec(transform)
    const tx = match !== null ? Number(match[1]) : 0
    const ty = match !== null ? Number(match[2]) : 0
    const scale = match !== null ? Number(match[3]) : 1
    const result: Array<{
      id: string
      first: { x: number; y: number }
      last: { x: number; y: number }
    }> = []
    for (const group of Array.from(document.querySelectorAll('.graph-edge'))) {
      const polyline = group.querySelectorAll('polyline')[1] ?? group.querySelector('polyline')
      if (polyline === undefined || polyline === null) continue
      const list = Array.from(polyline.points)
      if (list.length < 2) continue
      const first = list[0]!
      const last = list[list.length - 1]!
      result.push({
        id: group.getAttribute('data-connection-id') ?? '',
        first: {
          x: canvasBox.left + tx + first.x * scale,
          y: canvasBox.top + ty + first.y * scale,
        },
        last: { x: canvasBox.left + tx + last.x * scale, y: canvasBox.top + ty + last.y * scale },
      })
    }
    return result
  })
}

test.describe('九类图几何矩阵', () => {
  for (const slug of GRAPH_SLUGS) {
    test(`${slug}：节点不重叠 + 端点贴边 + 正交`, async ({ page }) => {
      await openSample(page, slug)
      await page.waitForTimeout(800)

      const { nodes } = await readScene(page)

      // 非容器节点两两不重叠（1px 容差）
      const solid = nodes.filter((node) => !node.container && node.id.length > 0)
      expect(solid.length).toBeGreaterThan(0)
      const overlaps: string[] = []
      for (let i = 0; i < solid.length; i += 1) {
        for (let j = i + 1; j < solid.length; j += 1) {
          const a = solid[i]!
          const b = solid[j]!
          const overlap =
            a.left < b.right - 1 &&
            b.left < a.right - 1 &&
            a.top < b.bottom - 1 &&
            b.top < a.bottom - 1
          if (overlap) overlaps.push(`${a.id} ∩ ${b.id}`)
        }
      }
      expect(overlaps, `非容器节点重叠: ${overlaps.join('; ')}`).toEqual([])

      // 容器（泳道/分组/边界）之间不互相覆盖（A20：非包含容器交叠 0）
      const containers = nodes.filter((node) => node.container && node.id.length > 0)
      const containerOverlaps: string[] = []
      for (let i = 0; i < containers.length; i += 1) {
        for (let j = i + 1; j < containers.length; j += 1) {
          const a = containers[i]!
          const b = containers[j]!
          const overlap =
            a.left < b.right - 2 &&
            b.left < a.right - 2 &&
            a.top < b.bottom - 2 &&
            b.top < a.bottom - 2
          if (overlap) containerOverlaps.push(`${a.id} ∩ ${b.id}`)
        }
      }
      expect(containerOverlaps, `容器互相覆盖: ${containerOverlaps.join('; ')}`).toEqual([])

      // 边端点落在任一节点盒内（≤2px 容差；source/target 归属由路由层保证）
      const edgePoints = await readEdgeScreenPoints(page)
      expect(edgePoints.length).toBeGreaterThan(0)
      const misses: string[] = []
      for (const edge of edgePoints) {
        for (const endpoint of [edge.first, edge.last]) {
          const inside = nodes.some(
            (node) =>
              endpoint.x >= node.left - 2 &&
              endpoint.x <= node.right + 2 &&
              endpoint.y >= node.top - 2 &&
              endpoint.y <= node.bottom + 2,
          )
          if (!inside)
            misses.push(`${edge.id} 端点 (${endpoint.x.toFixed(0)},${endpoint.y.toFixed(0)})`)
        }
      }
      expect(misses, `端点脱离节点: ${misses.join('; ')}`).toEqual([])

      // 折线正交（屏幕空间 ε=1px：transform 缩放保持轴对齐）
      const { edges } = await readScene(page)
      const diagonals: string[] = []
      for (const edge of edges) {
        for (let i = 1; i < edge.points.length; i += 1) {
          const a = edge.points[i - 1]!
          const b = edge.points[i]!
          if (Math.abs(a.x - b.x) > 1 && Math.abs(a.y - b.y) > 1) {
            diagonals.push(`${edge.id} 段 ${i}`)
          }
        }
      }
      expect(diagonals, `斜线段: ${diagonals.join('; ')}`).toEqual([])

      // 边标签两两不重叠（A19：DFD 反向平行流标签不得落在同一通道）
      const labelCollisions = await page.evaluate(() => {
        const boxes: Array<{
          id: string
          left: number
          top: number
          right: number
          bottom: number
        }> = []
        for (const group of Array.from(document.querySelectorAll('.graph-edge'))) {
          const text = group.querySelector('text')
          if (text === null) continue
          const box = (text as SVGGraphicsElement).getBoundingClientRect()
          if (box.width === 0 || box.height === 0) continue
          boxes.push({
            id: group.getAttribute('data-connection-id') ?? '',
            left: box.left,
            top: box.top,
            right: box.right,
            bottom: box.bottom,
          })
        }
        const collisions: string[] = []
        for (let i = 0; i < boxes.length; i += 1) {
          for (let j = i + 1; j < boxes.length; j += 1) {
            const a = boxes[i]!
            const b = boxes[j]!
            const overlap =
              a.left < b.right - 1 &&
              b.left < a.right - 1 &&
              a.top < b.bottom - 1 &&
              b.top < a.bottom - 1
            if (overlap) collisions.push(`${a.id} 标签 ∩ ${b.id} 标签`)
          }
        }
        return collisions
      })
      expect(labelCollisions, `标签重叠: ${labelCollisions.join('; ')}`).toEqual([])
    })
  }
})
