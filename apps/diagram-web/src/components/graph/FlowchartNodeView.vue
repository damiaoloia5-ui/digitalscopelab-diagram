<script setup lang="ts">
/**
 * 流程图节点（F4 / ADR-013）：按符号类型绘制专业形状。
 * 输入/输出用平行四边形，决策用菱形，文档用波浪底边，起止用圆角胶囊，连接符用小圆。
 * 表现属性内联，克隆导出 SVG 自包含。
 */
import { computed } from 'vue'

import type { GraphElement } from '@digitalscopelab/diagram-core'

import { measureFlowchartElement } from '@/services/graph-measure'
import { TEXT_TOKENS, fontProps } from '@/render/font-tokens'

const props = defineProps<{ element: GraphElement }>()

const size = computed(() => measureFlowchartElement(props.element))
const label = computed(() => (props.element.data as { name?: string }).name ?? '')

/** 平行四边形斜偏移 */
const skew = computed(() => Math.min(18, size.value.width * 0.14))
</script>

<template>
  <g>
    <!-- 形状本体 -->
    <rect
      v-if="element.kind === 'start' || element.kind === 'end'"
      x="1"
      y="1"
      :width="size.width - 2"
      :height="size.height - 2"
      rx="22"
      ry="22"
      fill="#ffffff"
      :stroke="element.kind === 'start' ? '#15803d' : '#b91c1c'"
      stroke-width="1.6"
    />
    <polygon
      v-else-if="element.kind === 'decision'"
      :points="`0,${size.height / 2} ${size.width / 2},0 ${size.width},${size.height / 2} ${size.width / 2},${size.height}`"
      fill="#ffffff"
      stroke="#b45309"
      stroke-width="1.5"
    />
    <polygon
      v-else-if="element.kind === 'input' || element.kind === 'output'"
      :points="`${skew},0 ${size.width},0 ${size.width - skew},${size.height} 0,${size.height}`"
      fill="#ffffff"
      stroke="#1d4ed8"
      stroke-width="1.5"
    />
    <path
      v-else-if="element.kind === 'document'"
      :d="`M0,0 L${size.width},0 L${size.width},${size.height - 10} Q${(size.width * 3) / 4},${size.height} ${size.width / 2},${size.height - 8} Q${size.width / 4},${size.height - 5} 0,${size.height - 6} Z`"
      fill="#ffffff"
      stroke="#7c3aed"
      stroke-width="1.5"
    />
    <circle
      v-else-if="element.kind === 'connector'"
      :cx="size.width / 2"
      :cy="size.height / 2"
      :r="size.width / 2 - 2"
      fill="#ffffff"
      stroke="#475569"
      stroke-width="1.5"
    />
    <rect
      v-else
      x="0.75"
      y="0.75"
      :width="size.width - 1.5"
      :height="size.height - 1.5"
      fill="#ffffff"
      stroke="#334155"
      stroke-width="1.5"
    />
    <!-- 文本 -->
    <text
      v-if="element.kind !== 'connector'"
      :x="size.width / 2"
      :y="size.height / 2 + 4.5"
      text-anchor="middle"
      v-bind="fontProps(TEXT_TOKENS.node)"
      fill="#1e293b"
    >
      {{ label }}
    </text>
    <text
      v-else
      :x="size.width / 2"
      :y="size.height / 2 + 4.5"
      text-anchor="middle"
      v-bind="fontProps(TEXT_TOKENS.nodeTitle)"
      fill="#1e293b"
    >
      {{ label }}
    </text>
  </g>
</template>
