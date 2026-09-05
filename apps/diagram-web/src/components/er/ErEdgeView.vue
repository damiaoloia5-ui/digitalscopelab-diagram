<script setup lang="ts">
import { computed } from 'vue'

import type { ErRelationEdge, RelationalProjection } from '@digitalscopelab/diagram-core'

import { crowFootPath, oneTickPath, routeEdge } from './edge-routing'

const props = defineProps<{
  view: RelationalProjection
  edge: ErRelationEdge
  laneIndex: number
  active: boolean
}>()

const route = computed(() => routeEdge(props.view, props.edge, props.laneIndex))

const tooltip = computed(() => {
  const parts = [props.edge.name].filter((item): item is string => item !== undefined)
  if (props.edge.onDelete !== undefined) parts.push(`删除：${props.edge.onDelete}`)
  if (props.edge.onUpdate !== undefined) parts.push(`更新：${props.edge.onUpdate}`)
  const label = parts.join(' · ')
  return label.length > 0 ? label : '外键关系'
})
</script>

<template>
  <g v-if="route !== null" class="er-edge" :class="{ 'er-edge--active': active }">
    <title>{{ tooltip }}</title>
    <path class="er-edge__hit" :d="route.path" />
    <path class="er-edge__line" :d="route.path" />
    <!-- “多”端（FK 侧）鸦脚 -->
    <path class="er-edge__marker" :d="crowFootPath(route.source)" />
    <!-- “一”端单刻线 -->
    <path class="er-edge__marker" :d="oneTickPath(route.target)" />
  </g>
</template>

<style scoped>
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
