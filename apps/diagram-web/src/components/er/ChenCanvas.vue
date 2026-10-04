<script setup lang="ts">
import { computed, ref } from 'vue'

import type { ChenGraph } from '@digitalscopelab/diagram-core'
import { projectChen } from '@digitalscopelab/diagram-core'

import { useEditorStore } from '@/stores/editor'
import { PinchTracker, type PinchStep } from '@/geometry/pinch'
import { TEXT_TOKENS, fontProps } from '@/render/font-tokens'
import { useI18n } from '@/locales'

/**
 * Chen ER 画布（R7 / T08 重构）：矩形/双矩形实体、菱形/双菱形关系、
 * 属性椭圆族（key/multivalued/derived/composite）、双平行参与线、端点基数标签。
 * 全部形状使用内联表现属性（scoped CSS 只留 cursor），克隆导出自包含；
 * 几何（bounds/布局）与导出共用 chen 几何模块。
 */

const editor = useEditorStore()
const { t } = useI18n()

const svg = ref<SVGSVGElement | null>(null)

const graph = computed<ChenGraph | null>(() => {
  const document = editor.document
  if (document === null || editor.notation !== 'chen') return null
  return projectChen(document)
})

/** 有效位置（GRAPH-DRAG-EDGE-01 / P-D2）：committed + 拖动预览——实体/关系/属性
 *  连线与形状 transform 共用同一源，拖动中连线实时跟随 */
const positions = computed<Record<string, { x: number; y: number }>>(
  () => editor.chenEffectivePositions,
)

/** 首次布局完成前不渲染形状（否则所有形状按 posOf 回退堆叠在原点） */
const hasPositions = computed(() => Object.keys(positions.value).length > 0)

const viewport = computed(() => editor.view?.viewport ?? { x: 0, y: 0, zoom: 1 })

const transform = computed(
  () => `translate(${viewport.value.x} ${viewport.value.y}) scale(${viewport.value.zoom})`,
)

function posOf(id: string): { x: number; y: number } {
  return positions.value[id] ?? { x: 0, y: 0 }
}

function previewTransform(elementId: string): string {
  // positions 已是有效位置（含拖动预览），无需再叠加 offset
  const position = posOf(elementId)
  return `translate(${position.x} ${position.y})`
}

/* ---------------- 连线几何 ---------------- */

/** 参与线双线：主线方向的正交偏移 ±3px（total participation = 两条平行线） */
function parallelLines(
  a: { x: number; y: number },
  b: { x: number; y: number },
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = Math.hypot(dx, dy) || 1
  const nx = (-dy / length) * 3
  const ny = (dx / length) * 3
  return [
    { x1: a.x + nx, y1: a.y + ny, x2: b.x + nx, y2: b.y + ny },
    { x1: a.x - nx, y1: a.y - ny, x2: b.x - nx, y2: b.y - ny },
  ]
}

/** 属性到 owner 的连线（复合属性连向父属性，形成属性树） */
interface AttributeLink {
  attributeId: string
  ownerId: string
  dashed: boolean
}

const attributeLinks = computed<AttributeLink[]>(() => {
  if (graph.value === null) return []
  return graph.value.attributes.map((attribute) => ({
    attributeId: attribute.id,
    ownerId: attribute.compositeParentId ?? attribute.ownerElementId,
    dashed: attribute.kind === 'derived',
  }))
})

/** 实体-关系连线（Chen 记法：total participation = 双平行线；partial = 单线） */
interface RelationshipLink {
  relationshipId: string
  sourceEntityId: string
  targetEntityId: string
  sourceLines: Array<{ x1: number; y1: number; x2: number; y2: number }>
  targetLines: Array<{ x1: number; y1: number; x2: number; y2: number }>
  sourceTotal: boolean
  targetTotal: boolean
  sourceSingle: { x1: number; y1: number; x2: number; y2: number }
  targetSingle: { x1: number; y1: number; x2: number; y2: number }
  sourceLabel: string
  targetLabel: string
  sourceLabelAt: { x: number; y: number }
  targetLabelAt: { x: number; y: number }
}

const relationshipLinks = computed<RelationshipLink[]>(() => {
  if (graph.value === null) return []
  return graph.value.relationships.map((relationship) => {
    const source = posOf(relationship.source.entityId)
    const destination = posOf(relationship.target.entityId)
    const diamond = posOf(relationship.id)
    const sourceTotal = relationship.source.participation === 'total'
    const targetTotal = relationship.target.participation === 'total'
    const sourceSingle = { x1: source.x, y1: source.y, x2: diamond.x, y2: diamond.y }
    const targetSingle = { x1: diamond.x, y1: diamond.y, x2: destination.x, y2: destination.y }
    return {
      relationshipId: relationship.id,
      sourceEntityId: relationship.source.entityId,
      targetEntityId: relationship.target.entityId,
      // 双平行线仅在 total participation 时渲染（partial = 单线，Chen 记法）
      sourceLines: sourceTotal ? parallelLines(source, diamond) : [],
      targetLines: targetTotal ? parallelLines(diamond, destination) : [],
      sourceTotal,
      targetTotal,
      sourceSingle,
      targetSingle,
      sourceLabel: relationship.source.label,
      targetLabel: relationship.target.label,
      sourceLabelAt: { x: (source.x + diamond.x) / 2, y: (source.y + diamond.y) / 2 - 8 },
      targetLabelAt: { x: (diamond.x + destination.x) / 2, y: (diamond.y + destination.y) / 2 - 8 },
    }
  })
})

/* ---------------- 形状几何 ---------------- */

function diamondPoints(width: number, height: number): string {
  return [`${-width},0`, `0,${-height}`, `${width},0`, `0,${height}`].join(' ')
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

/* ---------------- 形状拖拽 + 背景平移（统一入口：选择 + 拖拽 + 指针捕获） ---------------- */

const dragShape = ref<{ elementId: string; startX: number; startY: number } | null>(null)
const isPanning = ref(false)
const panStart = ref({ x: 0, y: 0 })

/** 双指捏合（V0.14 #6）：两指落下即接管，打断单指拖拽/平移；单指行为不变 */
const pinch = new PinchTracker()

function applyPinch(host: Element | null, step: PinchStep): void {
  // 锚点=两指中点（client → 画布局部坐标）；先平移后缩放，内容跟随两指
  if (host === null) return
  const rect = host.getBoundingClientRect()
  if (step.panDx !== 0 || step.panDy !== 0) editor.panBy(step.panDx, step.panDy)
  editor.zoomAt(step.anchorX - rect.left, step.anchorY - rect.top, step.factor)
}

function beginPinchIfSecondFinger(event: PointerEvent): boolean {
  const started = pinch.press({ pointerId: event.pointerId, x: event.clientX, y: event.clientY })
  if (!pinch.isPinching) return false
  if (dragShape.value !== null) {
    editor.cancelDrag()
    dragShape.value = null
  }
  isPanning.value = false
  if (started) event.preventDefault()
  return true
}

function onPointerDown(event: PointerEvent): void {
  if (beginPinchIfSecondFinger(event)) return
  const shape = (event.target as SVGElement).closest('.chen-shape')
  if (shape !== null) {
    const elementId = shape.getAttribute('data-chen-id')
    if (elementId === null) return
    event.preventDefault()
    editor.selectNode(elementId)
    dragShape.value = { elementId, startX: event.clientX, startY: event.clientY }
    editor.beginDrag(elementId)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    return
  }
  // 背景（左键）按住拖动 = 平移画布（与关系型画布同契约）；按下清空选中
  if (event.button === 0) {
    event.preventDefault()
    editor.selectNode(null)
    isPanning.value = true
    panStart.value = { x: event.clientX, y: event.clientY }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
}

function onPointerMove(event: PointerEvent): void {
  const step = pinch.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY })
  if (pinch.isPinching) {
    if (step !== null) applyPinch(event.currentTarget as Element | null, step)
    return
  }
  if (dragShape.value !== null) {
    const zoom = viewport.value.zoom
    editor.updateDrag(
      (event.clientX - dragShape.value.startX) / zoom,
      (event.clientY - dragShape.value.startY) / zoom,
    )
    return
  }
  if (!isPanning.value) return
  editor.panBy(event.clientX - panStart.value.x, event.clientY - panStart.value.y)
  panStart.value.x = event.clientX
  panStart.value.y = event.clientY
}

function onPointerUp(event: PointerEvent): void {
  const wasPinching = pinch.isPinching
  pinch.release(event.pointerId)
  if (wasPinching) return // 捏合结束：余指不触发单指语义
  if (dragShape.value !== null) {
    editor.commitDrag()
    dragShape.value = null
    return
  }
  isPanning.value = false
}

/* ---------------- 平移 / 缩放 ---------------- */

function onWheel(event: WheelEvent): void {
  event.preventDefault()
  // 本画布挂载在 ErCanvas 内部：阻止冒泡，避免外层 onWheel 二次缩放（chen 模式双倍 zoom）
  event.stopPropagation()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  editor.zoomAt(
    event.clientX - rect.left,
    event.clientY - rect.top,
    event.deltaY < 0 ? 1.12 : 1 / 1.12,
  )
}

defineExpose({ svg })
</script>

<template>
  <div
    class="chen-canvas"
    :class="{ 'chen-canvas--panning': isPanning }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @wheel="onWheel"
  >
    <svg
      v-if="graph !== null"
      ref="svg"
      class="chen-canvas__svg"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      :aria-label="t.editor.chenCanvasAria"
    >
      <g v-if="hasPositions" :transform="transform">
        <!-- 属性连线（derived 虚线；复合属性连向父属性） -->
        <line
          v-for="link in attributeLinks"
          :key="`al-${link.attributeId}`"
          :x1="posOf(link.ownerId).x"
          :y1="posOf(link.ownerId).y"
          :x2="posOf(link.attributeId).x"
          :y2="posOf(link.attributeId).y"
          stroke="#6f7b90"
          stroke-width="1.4"
          :stroke-dasharray="link.dashed ? '5 5' : undefined"
        />

        <!-- 实体-关系连线（total participation = 双平行线；partial = 单线） -->
        <g v-for="link in relationshipLinks" :key="`rl-${link.relationshipId}`">
          <template v-if="link.sourceTotal">
            <line
              v-for="(line, index) in link.sourceLines"
              :key="`sl-${index}`"
              v-bind="line"
              stroke="#6f7b90"
              stroke-width="1.3"
            />
          </template>
          <line v-else v-bind="link.sourceSingle" stroke="#6f7b90" stroke-width="1.3" />
          <template v-if="link.targetTotal">
            <line
              v-for="(line, index) in link.targetLines"
              :key="`tl-${index}`"
              v-bind="line"
              stroke="#6f7b90"
              stroke-width="1.3"
            />
          </template>
          <line v-else v-bind="link.targetSingle" stroke="#6f7b90" stroke-width="1.3" />
          <text
            v-bind="fontProps(TEXT_TOKENS.label)"
            :x="link.sourceLabelAt.x"
            :y="link.sourceLabelAt.y"
            fill="#5b6879"
            text-anchor="middle"
            paint-order="stroke"
            stroke="#fbfcfe"
            stroke-width="3"
            :font-family="`ui-monospace, 'Cascadia Mono', Consolas, monospace`"
          >
            {{ link.sourceLabel }}
          </text>
          <text
            v-bind="fontProps(TEXT_TOKENS.label)"
            :x="link.targetLabelAt.x"
            :y="link.targetLabelAt.y"
            fill="#5b6879"
            text-anchor="middle"
            paint-order="stroke"
            stroke="#fbfcfe"
            stroke-width="3"
            :font-family="`ui-monospace, 'Cascadia Mono', Consolas, monospace`"
          >
            {{ link.targetLabel }}
          </text>
        </g>

        <!-- 关系菱形（identifying = 内外双菱形） -->
        <g
          v-for="relationship in graph.relationships"
          :key="relationship.id"
          class="chen-shape"
          :data-chen-id="relationship.id"
          style="cursor: grab"
        >
          <g :transform="previewTransform(relationship.id)">
            <polygon
              v-if="relationship.identifying"
              :points="diamondPoints(100, 56)"
              fill="#f4f7ff"
              stroke="#2456e6"
              stroke-width="1.6"
            />
            <polygon
              :points="
                diamondPoints(
                  relationship.identifying ? 84 : 94,
                  relationship.identifying ? 46 : 52,
                )
              "
              :fill="relationship.identifying ? '#ffffff' : '#f4f7ff'"
              stroke="#2456e6"
              :stroke-width="relationship.identifying ? 1.4 : 1.6"
            />
            <text
              v-bind="fontProps(TEXT_TOKENS.nodeTitle)"
              x="0"
              y="4.5"
              fill="#1d3fae"
              text-anchor="middle"
            >
              {{ truncate(relationship.name, 12) }}
            </text>
          </g>
        </g>

        <!-- 实体矩形（weak = 外框 + 内框双矩形） -->
        <g
          v-for="entity in graph.entities"
          :key="entity.id"
          class="chen-shape"
          :data-chen-id="entity.id"
          style="cursor: grab"
        >
          <g :transform="previewTransform(entity.id)">
            <rect
              x="-80"
              y="-27"
              width="160"
              height="54"
              rx="6"
              fill="#ffffff"
              stroke="#1f2f4d"
              stroke-width="1.6"
            />
            <rect
              v-if="entity.weak"
              x="-73"
              y="-20"
              width="146"
              height="40"
              rx="3"
              fill="none"
              stroke="#1f2f4d"
              stroke-width="1.4"
            />
            <text
              v-bind="fontProps(TEXT_TOKENS.nodeTitle)"
              x="0"
              y="5"
              fill="#101830"
              text-anchor="middle"
              :font-size="14"
            >
              {{ truncate(entity.name, 14) }}
            </text>
          </g>
        </g>

        <!-- 属性椭圆（multivalued = 同心双椭圆；derived 虚线；key 下划线） -->
        <g
          v-for="attribute in graph.attributes"
          :key="attribute.id"
          class="chen-shape"
          :data-chen-id="attribute.id"
          style="cursor: grab"
        >
          <g :transform="previewTransform(attribute.id)">
            <ellipse
              v-if="attribute.kind === 'multivalued'"
              cx="0"
              cy="0"
              rx="80"
              ry="33"
              fill="none"
              stroke="#8a94a8"
              stroke-width="1.5"
            />
            <ellipse
              cx="0"
              cy="0"
              :rx="attribute.kind === 'multivalued' ? 70 : 72"
              :ry="attribute.kind === 'multivalued' ? 27 : 30"
              fill="#ffffff"
              :stroke="attribute.kind === 'key' ? '#b8860b' : '#8a94a8'"
              :stroke-width="
                attribute.kind === 'key' || attribute.kind === 'multivalued' ? 1.5 : 1.3
              "
              :stroke-dasharray="attribute.kind === 'derived' ? '5 4' : undefined"
            />
            <text
              v-bind="fontProps(TEXT_TOKENS.node)"
              x="0"
              y="4"
              :fill="attribute.kind === 'key' ? '#8a6508' : '#232b3d'"
              text-anchor="middle"
              :text-decoration="attribute.kind === 'key' ? 'underline' : undefined"
            >
              {{ truncate(attribute.name, 12) }}
            </text>
          </g>
        </g>
      </g>
    </svg>

    <div v-else class="chen-canvas__hint">{{ t.editor.chenHint }}</div>

    <!-- 布局进行中：静态文字提示（无 spinner / 无假进度） -->
    <div v-if="editor.chenLayoutRunning" class="chen-canvas__layouting" aria-live="polite">
      {{ t.editor.layoutRunning }}
    </div>
  </div>
</template>

<style scoped>
.chen-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: #fbfcfe;
  touch-action: none;
  cursor: default;
}

/* 背景可拖拽平移：光标契约与关系型画布一致 */
.chen-canvas--panning {
  cursor: grabbing;
}

.chen-canvas__svg {
  width: 100%;
  height: 100%;
  display: block;
}

.chen-canvas__layouting {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  font-size: 13px;
  color: #667085;
  background-color: rgba(251, 252, 254, 0.72);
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
</style>
