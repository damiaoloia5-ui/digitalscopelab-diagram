<script setup lang="ts">
import { computed, ref } from 'vue'

import type { ChenGraph } from '@digitalscopelab/diagram-core'
import { projectChen } from '@digitalscopelab/diagram-core'

import { useEditorStore } from '@/stores/editor'
import { useI18n } from '@/locales'

/**
 * Chen ER 画布（R7）：矩形/双矩形实体、菱形/双菱形关系、属性椭圆族（key/multivalued/derived/composite）、
 * 单双线参与、端点基数标签。几何与导出共用 chen 几何模块。
 */

const editor = useEditorStore()
const { t } = useI18n()

const graph = computed<ChenGraph | null>(() => {
  const document = editor.document
  if (document === null || editor.notation !== 'chen') return null
  return projectChen(document)
})

const positions = computed<Record<string, { x: number; y: number }>>(
  () => editor.document?.views.chen.positions ?? {},
)

const viewport = computed(() => editor.view?.viewport ?? { x: 0, y: 0, zoom: 1 })

const transform = computed(
  () => `translate(${viewport.value.x} ${viewport.value.y}) scale(${viewport.value.zoom})`,
)

function posOf(id: string): { x: number; y: number } {
  return positions.value[id] ?? { x: 0, y: 0 }
}

function attrKindClass(kind: string): string {
  return `chen-attr--${kind}`
}

function previewTransform(elementId: string): string {
  const position = posOf(elementId)
  const offset = editor.previewOffsetOf(elementId)
  return `translate(${position.x + offset.dx} ${position.y + offset.dy})`
}

/** 属性到 owner 的连线 */
interface AttributeLink {
  attributeId: string
  ownerId: string
  dashed: boolean
}

const attributeLinks = computed<AttributeLink[]>(() => {
  if (graph.value === null) return []
  return graph.value.attributes.map((attribute) => ({
    attributeId: attribute.id,
    ownerId: attribute.ownerElementId,
    dashed: attribute.kind === 'derived',
  }))
})

/** 实体-关系连线（含 participation 双线与基数标签） */
interface RelationshipLink {
  relationshipId: string
  sourceEntityId: string
  targetEntityId: string
  sourceDoubled: boolean
  targetDoubled: boolean
  sourceLabel: string
  targetLabel: string
  midpoint: { x: number; y: number }
}

const relationshipLinks = computed<RelationshipLink[]>(() => {
  if (graph.value === null) return []
  return graph.value.relationships.map((relationship) => {
    const source = posOf(relationship.source.entityId)
    const destination = posOf(relationship.target.entityId)
    return {
      relationshipId: relationship.id,
      sourceEntityId: relationship.source.entityId,
      targetEntityId: relationship.target.entityId,
      sourceDoubled: relationship.source.participation === 'total',
      targetDoubled: relationship.target.participation === 'total',
      sourceLabel: relationship.source.label,
      targetLabel: relationship.target.label,
      midpoint: {
        x: (source.x + destination.x) / 2,
        y: (source.y + destination.y) / 2,
      },
    }
  })
})
/* ---------------- 形状拖拽（写入 chen 视图坐标） ---------------- */

const rootElement = ref<HTMLElement | null>(null)
const dragShape = ref<{ elementId: string; startX: number; startY: number } | null>(null)

function onPointerDown(event: PointerEvent): void {
  const shape = (event.target as SVGElement).closest('.chen-shape')
  if (shape === null) return
  const elementId = shape.getAttribute('data-chen-id')
  if (elementId === null) return
  event.preventDefault()
  dragShape.value = { elementId, startX: event.clientX, startY: event.clientY }
  editor.beginDrag(elementId)
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (dragShape.value === null) return
  const zoom = viewport.value.zoom
  editor.updateDrag(
    (event.clientX - dragShape.value.startX) / zoom,
    (event.clientY - dragShape.value.startY) / zoom,
  )
}

function onPointerUp(): void {
  if (dragShape.value === null) return
  editor.commitDrag()
  dragShape.value = null
}

/* ---------------- 平移 / 缩放（与 relational 画布一致） ---------------- */

function onWheel(event: WheelEvent): void {
  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  editor.zoomAt(
    event.clientX - rect.left,
    event.clientY - rect.top,
    event.deltaY < 0 ? 1.12 : 1 / 1.12,
  )
}
</script>

<template>
  <div
    ref="rootElement"
    class="chen-canvas"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @wheel="onWheel"
  >
    <svg
      v-if="graph !== null"
      class="chen-canvas__svg"
      role="img"
      :aria-label="t.editor.chenCanvasAria"
    >
      <g :transform="transform">
        <!-- 属性连线（derived 虚线） -->
        <line
          v-for="link in attributeLinks"
          :key="`al-${link.attributeId}`"
          :x1="posOf(link.ownerId).x"
          :y1="posOf(link.ownerId).y"
          :x2="posOf(link.attributeId).x"
          :y2="posOf(link.attributeId).y"
          class="chen-link"
          :class="{ 'chen-link--dashed': link.dashed }"
        />

        <!-- 实体-关系连线（total participation 双线） -->
        <g v-for="link in relationshipLinks" :key="`rl-${link.relationshipId}`">
          <line
            :x1="posOf(link.sourceEntityId).x"
            :y1="posOf(link.sourceEntityId).y"
            :x2="posOf(link.relationshipId).x"
            :y2="posOf(link.relationshipId).y"
            class="chen-link"
            :class="{ 'chen-link--double': link.sourceDoubled }"
          />
          <line
            :x1="posOf(link.relationshipId).x"
            :y1="posOf(link.relationshipId).y"
            :x2="posOf(link.targetEntityId).x"
            :y2="posOf(link.targetEntityId).y"
            class="chen-link"
            :class="{ 'chen-link--double': link.targetDoubled }"
          />
          <text
            class="chen-link__label"
            :x="(posOf(link.sourceEntityId).x + posOf(link.relationshipId).x) / 2"
            :y="(posOf(link.sourceEntityId).y + posOf(link.relationshipId).y) / 2 - 8"
          >
            {{ link.sourceLabel }}
          </text>
          <text
            class="chen-link__label"
            :x="(posOf(link.relationshipId).x + posOf(link.targetEntityId).x) / 2"
            :y="(posOf(link.relationshipId).y + posOf(link.targetEntityId).y) / 2 - 8"
          >
            {{ link.targetLabel }}
          </text>
        </g>

        <!-- 关系菱形 -->
        <g
          v-for="relationship in graph.relationships"
          :key="relationship.id"
          class="chen-shape"
          :data-chen-id="relationship.id"
          @pointerdown.stop="editor.selectNode(relationship.id)"
        >
          <g :transform="previewTransform(relationship.id)">
            <polygon
              v-if="relationship.identifying"
              :points="diamondPoints({ x: 4, y: 0 })"
              class="chen-diamond chen-diamond--identifying"
            />
            <polygon :points="diamondPoints({ x: 0, y: 0 })" class="chen-diamond" />
            <text x="0" y="5" class="chen-diamond__text">
              {{ truncate(relationship.name, 12) }}
            </text>
          </g>
        </g>

        <!-- 实体矩形 -->
        <g
          v-for="entity in graph.entities"
          :key="entity.id"
          class="chen-shape chen-entity"
          :data-chen-id="entity.id"
          @pointerdown.stop="editor.selectNode(entity.id)"
        >
          <g :transform="previewTransform(entity.id)">
            <rect
              v-if="entity.weak"
              x="-76"
              y="-23"
              width="152"
              height="46"
              rx="4"
              class="chen-entity__rect chen-entity__rect--weak"
            />
            <rect x="-80" y="-27" width="160" height="54" rx="6" class="chen-entity__rect" />
            <text x="0" y="5" class="chen-entity__text">{{ truncate(entity.name, 14) }}</text>
          </g>
        </g>

        <!-- 属性椭圆 -->
        <g v-for="attribute in graph.attributes" :key="attribute.id" class="chen-shape">
          <g :transform="previewTransform(attribute.id)">
            <ellipse
              v-if="attribute.kind === 'multivalued'"
              cx="4"
              cy="0"
              rx="72"
              ry="30"
              class="chen-attr chen-attr--multivalued"
            />
            <ellipse
              cx="0"
              cy="0"
              rx="72"
              ry="30"
              class="chen-attr"
              :class="attrKindClass(attribute.kind)"
            />
            <text
              x="0"
              y="4"
              class="chen-attr__text"
              :class="{ 'chen-attr__text--key': attribute.kind === 'key' }"
            >
              {{ truncate(attribute.name, 12) }}
            </text>
          </g>
        </g>
      </g>
    </svg>

    <div v-else class="chen-canvas__hint">{{ t.editor.chenHint }}</div>
  </div>
</template>

<script lang="ts">
function diamondPoints(center: { x: number; y: number }): string {
  const w = 88
  const h = 46
  return [
    `${center.x - w},${center.y}`,
    `${center.x},${center.y - h}`,
    `${center.x + w},${center.y}`,
    `${center.x},${center.y + h}`,
  ].join(' ')
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

export default { name: 'ChenCanvas' }
</script>

<style scoped>
.chen-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: #fbfcfe;
  touch-action: none;
}

.chen-canvas__svg {
  width: 100%;
  height: 100%;
  display: block;
}

.chen-canvas__hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ds-color-text-muted);
  font-size: 13px;
}

.chen-link {
  stroke: #6f7b90;
  stroke-width: 1.4;
}

.chen-link--dashed {
  stroke-dasharray: 5 5;
}

.chen-link--double {
  stroke-width: 3.4;
}

.chen-link__label {
  font-size: 11px;
  font-family: var(--ds-font-mono);
  fill: #5b6879;
  text-anchor: middle;
  paint-order: stroke;
  stroke: #fbfcfe;
  stroke-width: 3;
}

.chen-shape {
  cursor: grab;
}

.chen-entity__rect {
  fill: #ffffff;
  stroke: #1f2f4d;
  stroke-width: 1.6;
}

.chen-entity__rect--weak {
  fill: none;
  stroke-width: 1.4;
}

.chen-entity__text {
  font-size: 14px;
  font-weight: 600;
  fill: #101830;
  text-anchor: middle;
}

.chen-diamond {
  fill: #f4f7ff;
  stroke: #2456e6;
  stroke-width: 1.6;
}

.chen-diamond--identifying {
  fill: none;
  stroke-width: 1.4;
}

.chen-diamond__text {
  font-size: 12.5px;
  font-weight: 600;
  fill: #1d3fae;
  text-anchor: middle;
}

.chen-attr {
  fill: #ffffff;
  stroke: #8a94a8;
  stroke-width: 1.3;
}

.chen-attr--key {
  stroke: #b8860b;
  stroke-width: 1.5;
}

.chen-attr--multivalued {
  stroke-width: 1.5;
  fill: none;
}

.chen-attr--derived {
  stroke-dasharray: 5 4;
}

.chen-attr__text {
  font-size: 12px;
  fill: #232b3d;
  text-anchor: middle;
}

.chen-attr__text--key {
  text-decoration: underline;
}
</style>
