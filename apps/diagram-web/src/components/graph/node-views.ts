/**
 * 五新图种节点视图（C4–C8 / ADR-017）：按 kind 绘制专业符号。
 * 全部内联表现属性（克隆导出自包含）。容器类（boundary/lane/group）的
 * 包络尺寸由布局层写入 positions，其 width/height 从 measure 常量读取。
 */
import { h } from 'vue'
import type { FunctionalComponent } from 'vue'

import type { GraphElement } from '@digitalscopelab/diagram-core'

import { TEXT_TOKENS, fontProps } from '@/render/font-tokens'

interface ViewProps {
  element: GraphElement
  width: number
  height: number
}

/** 文本两行以内自动截断 */
function label(
  text: string,
  x: number,
  y: number,
  anchor = 'middle',
  fill = '#1e293b',
  bold = false,
) {
  return h(
    'text',
    {
      x,
      y,
      'text-anchor': anchor,
      ...fontProps(bold ? TEXT_TOKENS.nodeTitle : TEXT_TOKENS.node),
      fill,
    },
    text,
  )
}

export const UseCaseNodeView: FunctionalComponent<ViewProps> = (props) => {
  const { element, width, height } = props
  const name = String(element.data.name ?? '')
  if (element.kind === 'actor') {
    const cx = width / 2
    return h('g', [
      // 几何占位（透明）：使 DOM 盒 = 测量盒，端点/命中区域与几何契约一致（A21）
      h('rect', { x: 0, y: 0, width, height, fill: 'transparent' }),
      h('circle', { cx, cy: 10, r: 8, fill: '#fff', stroke: '#0f766e', 'stroke-width': 1.6 }),
      h('line', { x1: cx, y1: 18, x2: cx, y2: 40, stroke: '#0f766e', 'stroke-width': 1.6 }),
      h('line', {
        x1: cx - 14,
        y1: 28,
        x2: cx + 14,
        y2: 28,
        stroke: '#0f766e',
        'stroke-width': 1.6,
      }),
      h('line', {
        x1: cx,
        y1: 40,
        x2: cx - 11,
        y2: 58,
        stroke: '#0f766e',
        'stroke-width': 1.6,
      }),
      h('line', {
        x1: cx,
        y1: 40,
        x2: cx + 11,
        y2: 58,
        stroke: '#0f766e',
        'stroke-width': 1.6,
      }),
      label(name, cx, height + 4, 'middle', '#0f172a', true),
    ])
  }
  if (element.kind === 'system-boundary') {
    return h('g', [
      h('rect', {
        x: 1,
        y: 1,
        width: width - 2,
        height: height - 2,
        rx: 6,
        fill: 'rgba(148,163,184,0.05)',
        stroke: '#94a3b8',
        'stroke-width': 1.4,
        'stroke-dasharray': '8 4',
      }),
      label(name, 16, 22, 'start', '#475569', true),
    ])
  }
  return h('g', [
    h('ellipse', {
      cx: width / 2,
      cy: height / 2,
      rx: width / 2 - 2,
      ry: height / 2 - 2,
      fill: '#fff',
      stroke: '#b45309',
      'stroke-width': 1.5,
    }),
    label(name, width / 2, height / 2 + 4.5),
  ])
}

export const ActivityNodeView: FunctionalComponent<ViewProps> = (props) => {
  const { element, width, height } = props
  const name = String(element.data.name ?? '')
  switch (element.kind) {
    case 'initial':
      return h('g', [h('circle', { cx: width / 2, cy: height / 2, r: 11, fill: '#1e293b' })])
    case 'final':
      return h('g', [
        h('circle', {
          cx: width / 2,
          cy: height / 2,
          r: 13,
          fill: '#fff',
          stroke: '#1e293b',
          'stroke-width': 1.8,
        }),
        h('circle', { cx: width / 2, cy: height / 2, r: 8, fill: '#1e293b' }),
      ])
    case 'fork':
    case 'join':
      return h('g', [h('rect', { x: 0, y: 0, width, height, rx: 2, fill: '#1e293b' })])
    case 'decision':
    case 'merge':
      return h('g', [
        h('polygon', {
          points: `0,${height / 2} ${width / 2},0 ${width},${height / 2} ${width / 2},${height}`,
          fill: '#fff',
          stroke: '#b45309',
          'stroke-width': 1.5,
        }),
        label(name, width / 2, height / 2 + 4.5),
      ])
    case 'lane':
      // 标准 UML 泳道：中性底 + 顶部标题栏（不用蓝色淡填充，避免与选中高亮混淆）
      return h('g', [
        h('rect', {
          x: 1,
          y: 1,
          width: width - 2,
          height: height - 2,
          fill: 'rgba(100,116,139,0.05)',
          stroke: '#94a3b8',
          'stroke-width': 1.3,
        }),
        h('rect', {
          x: 1,
          y: 1,
          width: width - 2,
          height: 30,
          fill: '#e2e8f0',
          stroke: '#94a3b8',
          'stroke-width': 1.3,
        }),
        h(
          'text',
          {
            x: 16,
            y: 21,
            'text-anchor': 'start',
            ...fontProps(TEXT_TOKENS.nodeTitle),
            fill: '#334155',
          },
          name,
        ),
      ])
    default:
      return h('g', [
        h('rect', {
          x: 1.5,
          y: 1.5,
          width: width - 3,
          height: height - 3,
          rx: 10,
          fill: '#fff',
          stroke: '#334155',
          'stroke-width': 1.5,
        }),
        label(name, width / 2, height / 2 + 4.5),
      ])
  }
}

export const DfdNodeView: FunctionalComponent<ViewProps> = (props) => {
  const { element, width, height } = props
  const name = String(element.data.name ?? '')
  const number =
    typeof element.data.number === 'string' && element.data.number.length > 0
      ? element.data.number
      : ''
  const text = number.length > 0 ? `${name}` : name
  if (element.kind === 'process') {
    return h(
      'g',
      [
        h('circle', {
          cx: width / 2,
          cy: height / 2,
          r: Math.min(width, height) / 2 - 2,
          fill: '#fff',
          stroke: '#0369a1',
          'stroke-width': 1.6,
        }),
        number.length > 0
          ? h(
              'text',
              {
                x: width / 2,
                y: height / 2 - 8,
                'text-anchor': 'middle',
                ...fontProps(TEXT_TOKENS.nodeTitle),
                fill: '#0369a1',
              },
              number,
            )
          : null,
        label(text, width / 2, height / 2 + (number.length > 0 ? 12 : 4.5)),
      ].filter(Boolean),
    )
  }
  if (element.kind === 'data-store') {
    return h(
      'g',
      [
        h('line', { x1: 0, y1: 4, x2: width, y2: 4, stroke: '#7c3aed', 'stroke-width': 1.6 }),
        h('line', {
          x1: 0,
          y1: height - 4,
          x2: width,
          y2: height - 4,
          stroke: '#7c3aed',
          'stroke-width': 1.6,
        }),
        number.length > 0
          ? h(
              'text',
              { x: 4, y: height / 2 - 2, ...fontProps(TEXT_TOKENS.nodeTitle), fill: '#7c3aed' },
              number,
            )
          : null,
        label(
          text,
          number.length > 0 ? 26 : width / 2,
          number.length > 0 ? height / 2 - 2 : height / 2,
          number.length > 0 ? 'start' : 'middle',
        ),
      ].filter(Boolean),
    )
  }
  return h('g', [
    h('rect', {
      x: 1.5,
      y: 1.5,
      width: width - 3,
      height: height - 3,
      fill: '#fff',
      stroke: '#475569',
      'stroke-width': 1.6,
    }),
    label(text, width / 2, height / 2 + 4.5),
  ])
}

export const FunctionalModuleNodeView: FunctionalComponent<ViewProps> = (props) => {
  const { element, width, height } = props
  const name = String(element.data.name ?? '')
  const description = typeof element.data.description === 'string' ? element.data.description : ''
  // 是否根模块：没有任何 contains 连线指向它（由 canvas 传入 hasParent）
  const isRoot = element.data.__isRoot === true
  return h('g', [
    h('rect', {
      x: 1,
      y: 1,
      width: width - 2,
      height: height - 2,
      rx: 8,
      fill: isRoot ? '#e0f2fe' : '#fff',
      stroke: isRoot ? '#0369a1' : '#64748b',
      'stroke-width': isRoot ? 2 : 1.4,
    }),
    label(
      name,
      width / 2,
      description.length > 0 ? height / 2 - 2 : height / 2 + 4.5,
      'middle',
      '#0f172a',
      isRoot,
    ),
    description.length > 0
      ? h(
          'text',
          {
            x: width / 2,
            y: height / 2 + 14,
            'text-anchor': 'middle',
            font: `11px system-ui, sans-serif`,
            fill: '#64748b',
          },
          description.slice(0, 18),
        )
      : null,
  ])
}

export const ArchitectureNodeView: FunctionalComponent<ViewProps> = (props) => {
  const { element, width, height } = props
  const name = String(element.data.name ?? '')
  if (element.kind === 'group') {
    return h('g', [
      h('rect', {
        x: 1,
        y: 1,
        width: width - 2,
        height: height - 2,
        rx: 8,
        fill: 'rgba(100,116,139,0.06)',
        stroke: '#64748b',
        'stroke-width': 1.4,
        'stroke-dasharray': '9 5',
      }),
      h('rect', {
        x: 1,
        y: 1,
        width: Math.min(width - 2, 150),
        height: 26,
        rx: 8,
        fill: '#64748b',
      }),
      h(
        'text',
        { x: 12, y: 18, font: `600 12px system-ui, sans-serif`, fill: '#fff' },
        name.slice(0, 14),
      ),
    ])
  }
  const technology =
    typeof element.data.technology === 'string' && element.data.technology.length > 0
      ? String(element.data.technology)
      : ''
  const componentType =
    element.kind === 'custom-component' && typeof element.data.componentType === 'string'
      ? String(element.data.componentType)
      : ''
  return h('g', [
    h('rect', {
      x: 1.5,
      y: 1.5,
      width: width - 3,
      height: height - 3,
      rx: 8,
      fill: '#fff',
      stroke: '#0f766e',
      'stroke-width': 1.5,
    }),
    componentType.length > 0
      ? h(
          'text',
          {
            x: width / 2,
            y: 15,
            'text-anchor': 'middle',
            font: `10px system-ui, sans-serif`,
            fill: '#0d9488',
          },
          `«${componentType}»`,
        )
      : null,
    label(
      name,
      width / 2,
      technology ? height / 2 - 1 : height / 2 + 4.5,
      'middle',
      '#0f172a',
      true,
    ),
    technology.length > 0
      ? h(
          'text',
          {
            x: width / 2,
            y: height - 10,
            'text-anchor': 'middle',
            font: `11px system-ui, sans-serif`,
            fill: '#64748b',
          },
          technology,
        )
      : null,
  ])
}
