<script setup lang="ts">
/**
 * 正交连线层（类图/流程图共用，F2 / ADR-013）：
 * routeGraphEdge 输出折线 + 端点标记（三角/箭头/菱形）+ 端点标签（多重性/分支标签）。
 * 端点标记用 defs marker（导出自包含需要 marker 引用 id 传入）。
 */
import { computed } from 'vue'

import type { GraphConnection, GraphDiagramType, GraphElement } from '@digitalscopelab/diagram-core'

import {
  computeParallelIndexes,
  edgeEndLabelPoint,
  edgeLabelPoint,
  routeGraphEdge,
} from '@/services/graph-edge-routing'

const props = defineProps<{
  diagramType: GraphDiagramType
  elements: GraphElement[]
  connections: GraphConnection[]
  positions: Record<string, { x: number; y: number }>
  selectedConnectionId: string | null
}>()

const emit = defineEmits<{ select: [connectionId: string] }>()

interface RenderedEdge {
  connection: GraphConnection
  points: string
  label: string
  labelPoint: { x: number; y: number }
  sourceMultiplicity: string
  targetMultiplicity: string
  sourceLabelPoint: { x: number; y: number }
  targetLabelPoint: { x: number; y: number }
  dashed: boolean
  sourceMarker: string
  targetMarker: string
  pointList: Array<{ x: number; y: number }>
}

const edges = computed<RenderedEdge[]>(() => {
  const elementMap = new Map(props.elements.map((element) => [element.id, element]))
  // 平行边索引与导出共用同一实现（computeParallelIndexes），保证屏幕=导出
  const parallelIndexes = computeParallelIndexes(props.connections)
  const result: RenderedEdge[] = []
  for (const connection of props.connections) {
    const geometry = routeGraphEdge(props.diagramType, elementMap, props.positions, connection, {
      parallelIndex: parallelIndexes.get(connection.id) ?? 0,
    })
    if (geometry === null) continue
    const data = connection.data as {
      label?: string
      guard?: string
      protocol?: string
      bidirectional?: boolean
      sourceMultiplicity?: string
      targetMultiplicity?: string
    }
    const displayLabel =
      data.label && data.label.length > 0
        ? data.label
        : data.guard && data.guard.length > 0
          ? data.guard
          : data.protocol && data.protocol.length > 0
            ? data.protocol
            : connection.kind === 'include'
              ? '«include»'
              : connection.kind === 'extend'
                ? '«extend»'
                : ''
    const hideTargetMarker = data.bidirectional === true
    result.push({
      connection,
      points: geometry.points.map((point) => `${point.x},${point.y}`).join(' '),
      pointList: geometry.points,
      label: displayLabel,
      labelPoint: edgeLabelPoint(geometry.points),
      sourceMultiplicity: data.sourceMultiplicity ?? '',
      targetMultiplicity: data.targetMultiplicity ?? '',
      sourceLabelPoint: edgeEndLabelPoint(geometry.points, 'first'),
      targetLabelPoint: edgeEndLabelPoint(geometry.points, 'last'),
      dashed: geometry.dashed,
      sourceMarker: hideTargetMarker ? '' : markerRef(geometry.sourceMarker),
      targetMarker: hideTargetMarker ? '' : markerRef(geometry.targetMarker),
    })
  }
  return result
})

function markerRef(marker: string): string {
  return marker === 'none' ? '' : `url(#${marker})`
}
</script>

<template>
  <g>
    <defs>
      <!-- 空心三角（继承/实现箭头） -->
      <marker
        id="triangle"
        viewBox="0 0 14 12"
        refX="13"
        refY="6"
        markerWidth="14"
        markerHeight="12"
        orient="auto"
      >
        <path d="M1,1 L13,6 L1,11 Z" fill="#ffffff" stroke="#3b4a5a" stroke-width="1.2" />
      </marker>
      <!-- 开放箭头（依赖/定向关联/流程） -->
      <marker
        id="arrow"
        viewBox="0 0 12 10"
        refX="11"
        refY="5"
        markerWidth="11"
        markerHeight="9"
        orient="auto"
      >
        <path d="M1,1 L11,5 L1,9" fill="none" stroke="#3b4a5a" stroke-width="1.4" />
      </marker>
      <!-- 空心菱形（聚合，source 端） -->
      <marker
        id="diamond"
        viewBox="0 0 18 10"
        refX="1"
        refY="5"
        markerWidth="18"
        markerHeight="10"
        orient="auto"
      >
        <path d="M1,5 L9,1 L17,5 L9,9 Z" fill="#ffffff" stroke="#3b4a5a" stroke-width="1.2" />
      </marker>
      <!-- 实心菱形（组合，source 端） -->
      <marker
        id="filled-diamond"
        viewBox="0 0 18 10"
        refX="1"
        refY="5"
        markerWidth="18"
        markerHeight="10"
        orient="auto"
      >
        <path d="M1,5 L9,1 L17,5 L9,9 Z" fill="#3b4a5a" stroke="#3b4a5a" stroke-width="1.2" />
      </marker>
    </defs>
    <g
      v-for="edge in edges"
      :key="edge.connection.id"
      class="graph-edge"
      :data-connection-id="edge.connection.id"
      :opacity="
        selectedConnectionId !== null && selectedConnectionId !== edge.connection.id ? 0.5 : 1
      "
      @pointerdown.stop
      @click.stop="emit('select', edge.connection.id)"
    >
      <!-- 命中区（加粗透明折线便于点击） -->
      <polyline
        :points="edge.points"
        fill="none"
        stroke="transparent"
        stroke-width="14"
        style="cursor: pointer"
      />
      <polyline
        :points="edge.points"
        fill="none"
        stroke="#3b4a5a"
        :stroke-width="selectedConnectionId === edge.connection.id ? 2.2 : 1.4"
        :stroke-dasharray="edge.dashed ? '6 4' : undefined"
        :marker-start="edge.sourceMarker || undefined"
        :marker-end="edge.targetMarker || undefined"
      />
      <text
        v-if="edge.label"
        :x="edge.labelPoint.x"
        :y="edge.labelPoint.y"
        text-anchor="middle"
        :font="`12px system-ui, sans-serif`"
        fill="#334155"
        stroke="#ffffff"
        stroke-width="3.5"
        paint-order="stroke"
      >
        {{ edge.label }}
      </text>
      <text
        v-if="edge.sourceMultiplicity"
        :x="edge.sourceLabelPoint.x"
        :y="edge.sourceLabelPoint.y"
        :font="`12px system-ui, sans-serif`"
        fill="#334155"
        stroke="#ffffff"
        stroke-width="3.5"
        paint-order="stroke"
      >
        {{ edge.sourceMultiplicity }}
      </text>
      <text
        v-if="edge.targetMultiplicity"
        :x="edge.targetLabelPoint.x"
        :y="edge.targetLabelPoint.y"
        text-anchor="end"
        :font="`12px system-ui, sans-serif`"
        fill="#334155"
        stroke="#ffffff"
        stroke-width="3.5"
        paint-order="stroke"
      >
        {{ edge.targetMultiplicity }}
      </text>
    </g>
  </g>
</template>
