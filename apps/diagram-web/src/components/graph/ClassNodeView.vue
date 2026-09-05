<script setup lang="ts">
/**
 * UML 类节点（F2 / ADR-014）：三隔间盒（名称/属性/方法）。
 * 全部使用 SVG 表现属性（非 class 样式）——克隆导出的 SVG 自包含。
 * 选中环由外层画布叠加（.export-hide），本组件只画本体。
 */
import { computed } from 'vue'

import type { GraphElement } from '@digitalscopelab/diagram-core'

import { measureClassElement } from '@/services/graph-measure'

const props = defineProps<{ element: GraphElement }>()

const size = computed(() => measureClassElement(props.element))

interface MemberRow {
  id: string
  text: string
}

const header = computed(() => {
  const data = props.element.data as { name?: string }
  const stereotype =
    props.element.kind === 'interface'
      ? '«interface»'
      : props.element.kind === 'enum'
        ? '«enum»'
        : ''
  return { name: data.name ?? '', stereotype, isAbstract: props.element.kind === 'abstract-class' }
})

const attributeRows = computed<MemberRow[]>(() => {
  const data = props.element.data as {
    attributes?: Array<{
      id: string
      name: string
      type?: string
      visibility?: string
      isStatic?: boolean
    }>
  }
  return (data.attributes ?? []).map((attribute) => ({
    id: attribute.id,
    text: memberText(attribute),
  }))
})

const methodRows = computed<MemberRow[]>(() => {
  const data = props.element.data as {
    methods?: Array<{
      id: string
      name: string
      returnType?: string
      parameters?: Array<{ name: string; type?: string }>
      visibility?: string
      isStatic?: boolean
      isAbstract?: boolean
    }>
  }
  return (data.methods ?? []).map((method) => ({
    id: method.id,
    text: methodText(method),
  }))
})

const attributesY = 36
const attributesHeight = computed(() => Math.max(attributeRows.value.length, 1) * 20 + 1)
const methodsY = computed(() => attributesY + attributesHeight.value)

function memberText(attribute: {
  name: string
  type?: string
  visibility?: string
  isStatic?: boolean
}): string {
  const visibility = glyph(attribute.visibility)
  const type = attribute.type ? `: ${attribute.type}` : ''
  return `${visibility} ${attribute.name}${type}${attribute.isStatic ? ' {static}' : ''}`
}

function methodText(method: {
  name: string
  returnType?: string
  parameters?: Array<{ name: string; type?: string }>
  visibility?: string
}): string {
  const visibility = glyph(method.visibility)
  const params = (method.parameters ?? [])
    .map((parameter) => (parameter.type ? `${parameter.type} ${parameter.name}` : parameter.name))
    .join(', ')
  const returns = method.returnType ? `: ${method.returnType}` : ''
  return `${visibility} ${method.name}(${params})${returns}`
}

function glyph(visibility?: string): string {
  if (visibility === 'private') return '−'
  if (visibility === 'protected') return '#'
  if (visibility === 'package') return '~'
  return '+'
}

const FONT = "13px ui-monospace, 'Cascadia Mono', Consolas, monospace"
const HEADER_FONT = "600 13px system-ui, -apple-system, 'Segoe UI', sans-serif"
</script>

<template>
  <g>
    <!-- 本体 -->
    <rect
      :x="0"
      :y="0"
      :width="size.width"
      :height="size.height"
      fill="#ffffff"
      stroke="#3b4a5a"
      stroke-width="1.4"
    />
    <!-- 名称隔间 -->
    <text
      v-if="header.stereotype"
      :x="size.width / 2"
      y="15"
      text-anchor="middle"
      :font="`12px system-ui, sans-serif`"
      fill="#64748b"
    >
      {{ header.stereotype }}
    </text>
    <text
      :x="size.width / 2"
      :y="header.stereotype ? 30 : 23"
      text-anchor="middle"
      :font="HEADER_FONT"
      :font-style="header.isAbstract ? 'italic' : 'normal'"
      fill="#1e293b"
    >
      {{ header.name }}
    </text>
    <line x1="0" :y1="36" :x2="size.width" y2="36" stroke="#3b4a5a" stroke-width="1" />
    <!-- 属性隔间 -->
    <text
      v-for="(row, index) in attributeRows"
      :key="row.id"
      x="10"
      :y="attributesY + 14 + index * 20"
      :font="FONT"
      fill="#334155"
    >
      {{ row.text }}
    </text>
    <line x1="0" :y1="methodsY" :x2="size.width" :y2="methodsY" stroke="#3b4a5a" stroke-width="1" />
    <!-- 方法隔间 -->
    <text
      v-for="(row, index) in methodRows"
      :key="row.id"
      x="10"
      :y="methodsY + 15 + index * 20"
      :font="FONT"
      fill="#334155"
    >
      {{ row.text }}
    </text>
  </g>
</template>
