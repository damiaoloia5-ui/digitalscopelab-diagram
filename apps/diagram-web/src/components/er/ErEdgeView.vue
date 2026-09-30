<script setup lang="ts">
import { computed } from 'vue'

import type {
  ErDocumentV2,
  ErRelationEdge,
  ErRelationSemantics,
  RelationalProjection,
} from '@digitalscopelab/diagram-core'

import {
  cardinalityLabels,
  crowFootPath,
  oneTickPath,
  parsePathPoints,
  routeEdge,
  type EdgeAnchorOrder,
  type GlobalRouteEntry,
} from './edge-routing'
import { useI18n } from '@/locales'

const props = defineProps<{
  view: RelationalProjection
  edge: ErRelationEdge
  laneIndex: number
  order: EdgeAnchorOrder | null
  active: boolean
  document: ErDocumentV2 | null | undefined
  /** 全图路由结果（routeAllEdges）——冲突最小化后的路径，优先于逐边路由 */
  globalRoute?: GlobalRouteEntry | undefined
}>()

const { t } = useI18n()

const route = computed(
  () =>
    props.globalRoute ??
    routeEdge(props.view, props.edge, props.laneIndex, undefined, props.order ?? undefined),
)

const relation = computed<ErRelationSemantics | undefined>(() =>
  props.document?.semantic.relations.find((item) => item.id === props.edge.id),
)

const labels = computed(() =>
  relation.value === undefined
    ? null
    : cardinalityLabels({
        cardinality: relation.value.cardinality,
        sourceParticipation: relation.value.sourceParticipation,
        targetParticipation: relation.value.targetParticipation,
      }),
)

/** 中点基数标签（Q3）：直观呈现 1:1 / 1:N / M:N，位于折线中段上方 */
const midpoint = computed(() => {
  if (relation.value === undefined || route.value === null) return null
  const points = parsePathPoints(route.value.path)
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
})

const cardinalityText = computed(() => relation.value?.cardinality ?? null)

const tooltip = computed(() => {
  const parts = [props.edge.name].filter((item): item is string => item !== undefined)
  if (labels.value !== null) {
    parts.push(
      t.value.graphType['edge.cardinality']
        .replace('{source}', labels.value.source)
        .replace('{target}', labels.value.target),
    )
  }
  if (props.edge.onDelete !== undefined) {
    parts.push(t.value.graphType['edge.onDelete'].replace('{value}', props.edge.onDelete))
  }
  if (props.edge.onUpdate !== undefined) {
    parts.push(t.value.graphType['edge.onUpdate'].replace('{value}', props.edge.onUpdate))
  }
  const label = parts.join(' · ')
  return label.length > 0 ? label : t.value.graphType['edge.foreignKeyRelation']
})
</script>

<template>
  <g v-if="route !== null" class="er-edge" :class="{ 'er-edge--active': active }">
    <title>{{ tooltip }}</title>
    <path class="er-edge__hit" :d="route.path" />
    <path class="er-edge__line" :d="route.path" />
    <!-- "多"端（FK 侧）鸦脚 -->
    <path class="er-edge__marker" :d="crowFootPath(route.source)" />
    <!-- 端点参与度标签 -->
    <text
      v-if="labels !== null"
      class="er-edge__label"
      :x="route.source.x + route.source.direction * 34"
      :y="route.source.y - 8"
      :text-anchor="route.source.direction === 1 ? 'start' : 'end'"
      >{{ labels.source }}</text
    >
    <text
      v-if="labels !== null"
      class="er-edge__label"
      :x="route.target.x + route.target.direction * 34"
      :y="route.target.y - 8"
      :text-anchor="route.target.direction === 1 ? 'start' : 'end'"
      >{{ labels.target }}</text
    >
    <!-- 中点基数标签（1:1 / 1:N / M:N） -->
    <text
      v-if="midpoint !== null && cardinalityText !== null"
      class="er-edge__cardinality"
      :x="midpoint.x"
      :y="midpoint.y - 10"
      text-anchor="middle"
      >{{ cardinalityText }}</text
    >
    <!-- "一"端单刻线 -->
    <path class="er-edge__marker" :d="oneTickPath(route.target)" />
  </g>
</template>

<style scoped>
.er-edge__label {
  font-size: 10.5px;
  font-family: var(--ds-font-mono);
  fill: #6f7b90;
  paint-order: stroke;
  stroke: #fbfcfe;
  stroke-width: 3px;
  stroke-linejoin: round;
}

.er-edge__cardinality {
  font-size: 11px;
  font-weight: 600;
  font-family: var(--ds-font-mono);
  fill: #475569;
  paint-order: stroke;
  stroke: #fbfcfe;
  stroke-width: 3.5px;
  stroke-linejoin: round;
}

.er-edge--active .er-edge__label,
.er-edge--active .er-edge__cardinality,
.er-edge:hover .er-edge__label,
.er-edge:hover .er-edge__cardinality {
  fill: var(--ds-color-primary);
}

.er-edge__hit {
  fill: none;
  stroke: transparent;
  stroke-width: 10;
  cursor: pointer;
}

.er-edge__line {
  fill: none;
  stroke: #6f7b90;
  stroke-width: 1.6;
}

.er-edge__marker {
  fill: none;
  stroke: #6f7b90;
  stroke-width: 1.6;
}

.er-edge:hover .er-edge__line,
.er-edge:hover .er-edge__marker {
  stroke: var(--ds-color-primary);
}

.er-edge--active .er-edge__line,
.er-edge--active .er-edge__marker {
  stroke: var(--ds-color-primary);
  stroke-width: 1.8;
}
</style>
