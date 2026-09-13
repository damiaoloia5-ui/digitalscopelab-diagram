<script setup lang="ts">
/**
 * 时序图参与者（F3 / ADR-013）：actor 画人形符号，participant 画矩形头。
 * 生命线由 SequenceEdgeLayer 统一绘制（长度取决于消息数量）。
 */
import { computed } from 'vue'

import { TEXT_TOKENS, fontProps } from '@/render/font-tokens'

import type { GraphElement } from '@digitalscopelab/diagram-core'

import { measureSequenceElement } from '@/services/graph-measure'

const props = defineProps<{ element: GraphElement }>()

const size = computed(() => measureSequenceElement(props.element))
const name = computed(() => (props.element.data as { name?: string }).name ?? '')
const stereotype = computed(() => (props.element.data as { stereotype?: string }).stereotype ?? '')

/** 参与者名称画在盒内；actor 名称画在人形下方 */
const nameY = computed(() =>
  props.element.kind === 'actor' ? size.value.height + 2 : size.value.height / 2 + 5,
)
const stereotypeY = computed(() =>
  props.element.kind === 'actor' ? size.value.height - 4 : size.value.height / 2 - 10,
)
</script>

<template>
  <g>
    <template v-if="element.kind === 'actor'">
      <!-- 人形符号 -->
      <circle
        :cx="size.width / 2"
        cy="10"
        r="7"
        fill="#ffffff"
        stroke="#0f766e"
        stroke-width="1.6"
      />
      <line
        :x1="size.width / 2"
        y1="17"
        :x2="size.width / 2"
        y2="36"
        stroke="#0f766e"
        stroke-width="1.6"
      />
      <line
        :x1="size.width / 2 - 12"
        y1="26"
        :x2="size.width / 2 + 12"
        y2="26"
        stroke="#0f766e"
        stroke-width="1.6"
      />
      <line
        :x1="size.width / 2"
        y1="36"
        :x2="size.width / 2 - 10"
        y2="50"
        stroke="#0f766e"
        stroke-width="1.6"
      />
      <line
        :x1="size.width / 2"
        y1="36"
        :x2="size.width / 2 + 10"
        y2="50"
        stroke="#0f766e"
        stroke-width="1.6"
      />
    </template>
    <template v-else>
      <rect
        x="0.75"
        y="4"
        :width="size.width - 1.5"
        :height="size.height - 8"
        fill="#ffffff"
        stroke="#1d4ed8"
        stroke-width="1.5"
      />
    </template>
    <text
      v-if="stereotype"
      :x="size.width / 2"
      :y="stereotypeY"
      text-anchor="middle"
      v-bind="fontProps(TEXT_TOKENS.stereotype)"
      fill="#64748b"
    >
      «{{ stereotype }}»
    </text>
    <text
      :x="size.width / 2"
      :y="nameY"
      text-anchor="middle"
      v-bind="fontProps(TEXT_TOKENS.nodeTitle)"
      fill="#0f172a"
    >
      {{ name }}
    </text>
  </g>
</template>
