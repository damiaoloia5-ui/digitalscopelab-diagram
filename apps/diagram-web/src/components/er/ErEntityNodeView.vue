<script setup lang="ts">
import { computed } from 'vue'

import type { ErEntityNode } from '@digitalscopelab/diagram-core'

import { useI18n } from '@/locales'

import { measureEntityNode, truncateText } from './measure'

const props = defineProps<{
  node: ErEntityNode
  selected: boolean
  highlighted: boolean
  /** 拖拽预览位移（世界坐标） */
  previewOffset?: { dx: number; dy: number }
}>()

const { locale } = useI18n()

const metrics = computed(() => measureEntityNode(props.node))

/** 表头「名称（注释）」：注释括号随语言习惯（zh 全角 / en 半角） */
const headerTitle = computed(() => {
  const name = truncateText(props.node.data.name, metrics.value.width - 60, 14)
  if (props.node.data.comment === undefined) return name
  const comment = truncateText(props.node.data.comment, 60, 12)
  return locale.value === 'zh-CN' ? `${name}（${comment}）` : `${name} (${comment})`
})

function fieldRowY(index: number): number {
  return metrics.value.fieldCenterY(index)
}

function fieldName(field: { name: string }): string {
  return truncateText(field.name, metrics.value.width * 0.46, 12.5)
}

function fieldType(field: { type: string }): string {
  return truncateText(field.type, metrics.value.width * 0.42, 11.5)
}
</script>

<template>
  <g
    class="er-node"
    :class="{ 'er-node--selected': selected, 'er-node--highlighted': highlighted }"
    :transform="`translate(${node.position.x + (previewOffset?.dx ?? 0)} ${node.position.y + (previewOffset?.dy ?? 0)})`"
    :data-node-id="node.id"
  >
    <!-- 阴影 + 主体 -->
    <rect class="er-node__shadow" :width="metrics.width" :height="metrics.height" rx="10" />
    <rect class="er-node__body" :width="metrics.width" :height="metrics.height" rx="10" />

    <!-- 表头 -->
    <path
      class="er-node__header"
      :d="`M 0 10 a 10 10 0 0 1 10 -10 h ${metrics.width - 20} a 10 10 0 0 1 10 10 v 26 h -${metrics.width} z`"
    />
    <text class="er-node__title" :x="14" :y="23.5">{{ headerTitle }}</text>

    <!-- 字段行 -->
    <g v-for="(field, index) in node.data.fields" :key="field.id" class="er-node__row">
      <title>
        {{ field.name }} {{ field.type
        }}{{ field.comment !== undefined ? ` · ${field.comment}` : '' }}
      </title>
      <text
        v-if="field.primaryKey"
        class="er-node__badge er-node__badge--pk"
        :x="12"
        :y="fieldRowY(index) + 4"
        >PK</text
      >
      <text
        v-else-if="field.foreignKey"
        class="er-node__badge er-node__badge--fk"
        :x="12"
        :y="fieldRowY(index) + 4"
        >FK</text
      >
      <text
        v-else-if="field.unique"
        class="er-node__badge er-node__badge--uq"
        :x="12"
        :y="fieldRowY(index) + 4"
        >UQ</text
      >
      <circle v-else class="er-node__dot" :cx="16" :cy="fieldRowY(index)" r="1.6" />

      <text
        class="er-node__field-name"
        :class="{ 'er-node__field-name--required': !field.nullable && !field.primaryKey }"
        :x="34"
        :y="fieldRowY(index) + 4"
        >{{ fieldName(field) }}</text
      >
      <text class="er-node__field-type" :x="metrics.width - 12" :y="fieldRowY(index) + 4">
        {{ fieldType(field) }}
      </text>
    </g>
  </g>
</template>

<style scoped>
.er-node {
  cursor: default;
}

.er-node__shadow {
  fill: rgba(16, 24, 40, 0.08);
  transform: translate(0, 3px);
  filter: blur(4px);
}

.er-node__body {
  fill: #ffffff;
  stroke: var(--ds-color-line);
  stroke-width: 1;
}

.er-node__header {
  fill: #eef2fb;
  stroke: var(--ds-color-line);
  stroke-width: 1;
}

.er-node__title {
  font-size: 14px;
  font-weight: 650;
  fill: var(--ds-color-ink-900, #101830);
  letter-spacing: -0.01em;
}

.er-node__field-name {
  font-size: 12.5px;
  fill: #232b3d;
}

.er-node__field-name--required {
  font-weight: 600;
}

.er-node__field-type {
  font-size: 11.5px;
  font-family: var(--ds-font-mono);
  fill: #5b6879;
  text-anchor: end;
}

.er-node__badge {
  font-size: 9.5px;
  font-family: var(--ds-font-mono);
  font-weight: 700;
}

.er-node__badge--pk {
  fill: #b8860b;
}

.er-node__badge--fk {
  fill: #2456e6;
}

.er-node__badge--uq {
  fill: #0e9f8a;
}

.er-node__dot {
  fill: #c6ccd8;
}

.er-node__row {
  cursor: pointer;
}

.er-node--selected .er-node__body {
  stroke: var(--ds-color-primary);
  stroke-width: 1.6;
}

.er-node--selected .er-node__header {
  fill: #e2eafc;
}

.er-node--highlighted .er-node__body {
  stroke: color-mix(in srgb, var(--ds-color-primary) 45%, var(--ds-color-line));
}
</style>
