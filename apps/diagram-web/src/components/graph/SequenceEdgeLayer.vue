<script setup lang="ts">
/**
 * 时序图消息层（F3 / ADR-013）：
 * - 生命线：参与者头顶部 → 最后一条消息下方；
 * - 消息：水平箭头，Y 由 data.order 决定（sequenceMessageY 共享布局常量）；
 * - 自消息：短回环；返回：虚线箭头。
 */
import { computed } from 'vue'

import { TEXT_TOKENS, fontProps } from '@/render/font-tokens'

import type { GraphConnection, GraphElement } from '@digitalscopelab/diagram-core'

import { measureSequenceElement } from '@/services/graph-measure'
import { sequenceMessageY } from '@/services/graph-layout'

const props = defineProps<{
  elements: GraphElement[]
  connections: GraphConnection[]
  positions: Record<string, { x: number; y: number }>
  selectedConnectionId: string | null
}>()

const emit = defineEmits<{ select: [connectionId: string] }>()

const elementMap = computed(() => new Map(props.elements.map((element) => [element.id, element])))

function orderOf(connection: GraphConnection): number {
  const order = connection.data.order
  return typeof order === 'number' ? order : 0
}

const sortedMessages = computed(() =>
  [...props.connections]
    .filter((connection) => connection.kind !== 'self-message')
    .sort((a, b) => orderOf(a) - orderOf(b)),
)
const selfMessages = computed(() =>
  props.connections.filter((connection) => connection.kind === 'self-message'),
)
const maxOrder = computed(() =>
  props.connections.reduce((max, connection) => Math.max(max, orderOf(connection)), -1),
)

/** 生命线终点 Y（最后一条消息再留一行余量） */
const lifelineEndY = computed(() => sequenceMessageY(Math.max(maxOrder.value, 0)) + 30)

function labelOf(connection: GraphConnection): string {
  return (connection.data.label as string | undefined) ?? ''
}

function centerX(elementId: string): number | null {
  const position = props.positions[elementId]
  const element = elementMap.value.get(elementId)
  if (position === undefined || element === undefined) return null
  return position.x + measureSequenceElement(element).width / 2
}

function headBottom(elementId: string): number | null {
  const position = props.positions[elementId]
  if (position === undefined) return null
  return position.y + 52
}
</script>

<template>
  <g>
    <defs>
      <marker
        id="seq-arrow"
        viewBox="0 0 12 10"
        refX="11"
        refY="5"
        markerWidth="11"
        markerHeight="9"
        orient="auto"
      >
        <path d="M1,1 L11,5 L1,9" fill="none" stroke="#334155" stroke-width="1.4" />
      </marker>
    </defs>
    <!-- 生命线 -->
    <line
      v-for="element in elements"
      :key="`line-${element.id}`"
      :x1="centerX(element.id) ?? 0"
      :y1="headBottom(element.id) ?? 0"
      :x2="centerX(element.id) ?? 0"
      :y2="lifelineEndY"
      stroke="#94a3b8"
      stroke-width="1.2"
      stroke-dasharray="4 4"
    />
    <!-- 水平消息 -->
    <g
      v-for="connection in sortedMessages"
      :key="connection.id"
      class="graph-edge"
      :data-connection-id="connection.id"
      :opacity="selectedConnectionId !== null && selectedConnectionId !== connection.id ? 0.5 : 1"
      @pointerdown.stop
      @click.stop="emit('select', connection.id)"
    >
      <line
        :x1="centerX(connection.sourceElementId) ?? 0"
        :y1="sequenceMessageY(orderOf(connection))"
        :x2="centerX(connection.targetElementId) ?? 0"
        :y2="sequenceMessageY(orderOf(connection))"
        stroke="transparent"
        stroke-width="14"
        style="cursor: pointer"
      />
      <line
        :x1="centerX(connection.sourceElementId) ?? 0"
        :y1="sequenceMessageY(orderOf(connection))"
        :x2="centerX(connection.targetElementId) ?? 0"
        :y2="sequenceMessageY(orderOf(connection))"
        stroke="#334155"
        :stroke-width="selectedConnectionId === connection.id ? 2.2 : 1.4"
        :stroke-dasharray="connection.kind === 'return' ? '6 4' : undefined"
        marker-end="url(#seq-arrow)"
      />
      <text
        :x="
          ((centerX(connection.sourceElementId) ?? 0) +
            (centerX(connection.targetElementId) ?? 0)) /
          2
        "
        :y="sequenceMessageY(orderOf(connection)) - 6"
        text-anchor="middle"
        v-bind="fontProps(TEXT_TOKENS.node)"
        fill="#1e293b"
      >
        {{ labelOf(connection) }}
      </text>
    </g>
    <!-- 自消息（短回环） -->
    <g
      v-for="connection in selfMessages"
      :key="connection.id"
      class="graph-edge"
      :data-connection-id="connection.id"
      :opacity="selectedConnectionId !== null && selectedConnectionId !== connection.id ? 0.5 : 1"
      @pointerdown.stop
      @click.stop="emit('select', connection.id)"
    >
      <path
        :d="`M${centerX(connection.sourceElementId) ?? 0},${sequenceMessageY(orderOf(connection))} h28 v22 h-36`"
        fill="none"
        stroke="#334155"
        :stroke-width="selectedConnectionId === connection.id ? 2.2 : 1.4"
        marker-end="url(#seq-arrow)"
      />
      <text
        :x="(centerX(connection.sourceElementId) ?? 0) + 34"
        :y="sequenceMessageY(orderOf(connection)) + 10"
        v-bind="fontProps(TEXT_TOKENS.node)"
        fill="#1e293b"
      >
        {{ labelOf(connection) }}
      </text>
    </g>
  </g>
</template>
