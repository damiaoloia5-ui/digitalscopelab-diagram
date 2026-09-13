/**
 * 端口与形状边界求交（T06 / A12）。
 *
 * 连线端点必须落在元素真实形状边界上，而不是外接矩形的边中点：
 * - rect：矩形边；
 * - circle：DFD 过程圆（内切于外接盒，半径 = min(w,h)/2）；
 * - ellipse：用例椭圆；
 * - diamond：流程/活动决策菱形。
 *
 * 投影方法：取「中心 → 外接矩形边锚点」射线与真实形状边界的交点。
 */
import type { GraphDiagramType, GraphElement } from '@digitalscopelab/diagram-core'

export type PortShape = 'rect' | 'circle' | 'ellipse' | 'diamond'

export interface Point {
  x: number
  y: number
}

export interface ShapeRect {
  x: number
  y: number
  width: number
  height: number
}

/** 元素端口形状（按图种与 kind 分派；未知一律矩形） */
export function portShapeOf(type: GraphDiagramType, element: GraphElement): PortShape {
  if (type === 'DFD' && element.kind === 'process') return 'circle'
  if (type === 'UML_USE_CASE' && (element.kind === 'use-case' || element.kind === 'usecase')) {
    return 'ellipse'
  }
  if ((type === 'FLOWCHART' || type === 'UML_ACTIVITY') && element.kind === 'decision') {
    return 'diamond'
  }
  if (type === 'UML_ACTIVITY' && element.kind === 'merge') return 'diamond'
  return 'rect'
}

/** 中心→方向点的射线与形状边界交点（shape=rect 时返回方向点本身） */
export function projectAnchorToShape(rect: ShapeRect, shape: PortShape, anchor: Point): Point {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const dx = anchor.x - cx
  const dy = anchor.y - cy
  if (dx === 0 && dy === 0) return anchor

  switch (shape) {
    case 'rect':
      return anchor
    case 'circle': {
      // 半径取内切圆（绘制层 DfdNodeView 以 min(w,h)/2-2 为半径，端点略外于描边可接受 ≤1px）
      const r = Math.min(rect.width, rect.height) / 2
      const length = Math.hypot(dx, dy)
      if (length <= r) return anchor
      const t = r / length
      return { x: cx + dx * t, y: cy + dy * t }
    }
    case 'ellipse': {
      // (dx·t/a)² + (dy·t/b)² = 1 → t = 1 / √((dx/a)² + (dy/b)²)
      const a = rect.width / 2
      const b = rect.height / 2
      const t = 1 / Math.hypot(dx / a, dy / b)
      if (t >= 1) return anchor
      return { x: cx + dx * t, y: cy + dy * t }
    }
    case 'diamond': {
      // |dx·t|/a + |dy·t|/b = 1 → t = 1 / (|dx|/a + |dy|/b)
      const a = rect.width / 2
      const b = rect.height / 2
      const t = 1 / (Math.abs(dx) / a + Math.abs(dy) / b)
      if (t >= 1) return anchor
      return { x: cx + dx * t, y: cy + dy * t }
    }
  }
}

/** 点是否在形状边界附近（|距离| ≤ tolerance；边界距离按形状归一化） */
export function distanceToShapeBoundary(rect: ShapeRect, shape: PortShape, point: Point): number {
  const cx = rect.x + rect.width / 2
  const cy = rect.y + rect.height / 2
  const dx = point.x - cx
  const dy = point.y - cy
  const length = Math.hypot(dx, dy)
  if (length === 0) return Math.min(rect.width, rect.height) / 2

  switch (shape) {
    case 'rect': {
      // 到矩形边界的切比雪夫式距离（外部为正）
      const outsideX = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width))
      const outsideY = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height))
      return Math.hypot(outsideX, outsideY)
    }
    case 'circle': {
      const r = Math.min(rect.width, rect.height) / 2
      return Math.abs(length - r)
    }
    case 'ellipse': {
      const a = rect.width / 2
      const b = rect.height / 2
      return Math.abs(Math.hypot(dx / a, dy / b) - 1)
    }
    case 'diamond': {
      const a = rect.width / 2
      const b = rect.height / 2
      return Math.abs(Math.abs(dx) / a + Math.abs(dy) / b - 1)
    }
  }
}
