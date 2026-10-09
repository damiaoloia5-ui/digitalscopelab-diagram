<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { removeEntitySnapshotCommand } from '@digitalscopelab/diagram-core'

import { computeEdgeOrders, groupEdgesByPair, routeAllEdges } from './edge-routing'
import ChenCanvas from './ChenCanvas.vue'
import ErEdgeView from './ErEdgeView.vue'
import ErEntityNodeView from './ErEntityNodeView.vue'
import { useEditorStore } from '@/stores/editor'
import { PinchTracker, type PinchStep } from '@/geometry/pinch'
import { useI18n } from '@/locales'

/**
 * ER 画布（R5：v2 store + relational 投影渲染；R7 将按 notation 分支 Chen 渲染器）。
 *
 * 交互：滚轮缩放 / 空白·空格·中键平移 / 节点拖拽（写入当前 notation 视图）/ 选中高亮 / 快捷键。
 */

const editor = useEditorStore()
const { t } = useI18n()
const root = ref<HTMLElement | null>(null)
const chenCanvas = ref<InstanceType<typeof ChenCanvas> | null>(null)

const viewportView = computed(() => editor.view)
const projection = computed(() => editor.relationalProjection)

/** GRAPH-RELAYOUT-01：排版方向偏好（组件级记忆；切换即按新方向重新排版） */
const relayoutDirection = ref<'LR' | 'TB'>('LR')

function toggleRelayoutDirection(): void {
  relayoutDirection.value = relayoutDirection.value === 'LR' ? 'TB' : 'LR'
  void editor.applyAutoLayout(relayoutDirection.value)
}

/**
 * ER-RELAYOUT-REPEAT：主按钮每次点击应用当前方向后翻转方向——
 * ELK 确定性导致同向重复点击零位移（此前「只能用一次」的根因）；
 * 交替 LR/TB 保证每次点击都产生新的排版结构。
 */
function runRelayout(): void {
  const direction = relayoutDirection.value
  relayoutDirection.value = direction === 'LR' ? 'TB' : 'LR'
  void editor.applyAutoLayout(direction)
}

const transform = computed(() => {
  const viewport = viewportView.value?.viewport
  if (viewport === undefined) return 'translate(0 0) scale(1)'
  return `translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`
})

/** 选中节点关联的边（高亮） */
const activeEdgeIds = computed(() => {
  if (editor.selectedNodeId === null) return new Set<string>()
  return new Set(
    (projection.value?.edges ?? [])
      .filter(
        (edge) =>
          edge.source.nodeId === editor.selectedNodeId ||
          edge.target.nodeId === editor.selectedNodeId,
      )
      .map((edge) => edge.id),
  )
})

const highlightedNodeIds = computed(() => {
  if (editor.selectedNodeId === null) return new Set<string>()
  const ids = new Set<string>([editor.selectedNodeId])
  for (const edge of projection.value?.edges ?? []) {
    if (edge.source.nodeId === editor.selectedNodeId) ids.add(edge.target.nodeId)
    if (edge.target.nodeId === editor.selectedNodeId) ids.add(edge.source.nodeId)
  }
  return ids
})

/** 同节点对的第几条边（错开路由） */
const edgeLanes = computed(() => {
  const lanes = new Map<string, number>()
  if (projection.value === null) return lanes
  for (const list of groupEdgesByPair(projection.value).values()) {
    list.forEach((edge, index) => lanes.set(edge.id, index))
  }
  return lanes
})

/**
 * 双侧扇出排序（ER-ZERO-CROSSING）：同一节点的多条边——
 * source 侧按对端中心 y 排序、target 侧按对端中心 y 排序——
 * 锚点纵向错开且两侧次序一致（书本嵌入不交叉的充分做法）。
 */
/** 双侧扇出排序：共享实现（画布=导出=测试同一逻辑源） */
const edgeOrders = computed(() =>
  projection.value === null ? new Map() : computeEdgeOrders(projection.value),
)

/** 全图路由（冲突最小化）：画布统一消费，导出同源（屏幕=导出） */
const globalRoutes = computed(() => {
  const view = projection.value
  if (view === null) return null
  return routeAllEdges(view, edgeLanes.value, edgeOrders.value)
})

/* ---------------- 尺寸与 fit ---------------- */

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
  if (root.value !== null && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry !== undefined) {
        editor.registerCanvasSize(entry.contentRect.width, entry.contentRect.height)
      }
    })
    resizeObserver.observe(root.value)
    const rect = root.value.getBoundingClientRect()
    editor.registerCanvasSize(rect.width, rect.height)
  }
})

onBeforeUnmount(() => resizeObserver?.disconnect())

watch(
  () => editor.fitRequested,
  () => requestAnimationFrame(() => editor.fitView()),
)

/* ---------------- 指针交互 ---------------- */

const isPanning = ref(false)
const panStart = ref({ x: 0, y: 0, viewportX: 0, viewportY: 0 })
const spaceHeld = ref(false)
const draggingNode = ref<{ nodeId: string; startX: number; startY: number } | null>(null)

/** 交互元素边界（D01）：toolbar 按钮/输入控件保留原生指针行为，画布逻辑不得截获 */
const INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, [contenteditable="true"]'

function isInteractiveTarget(target: EventTarget | null): boolean {
  const element = target as Element | null
  if (element === null || typeof element.closest !== 'function') return false
  return element.closest(INTERACTIVE_SELECTOR) !== null
}

function onPointerDown(event: PointerEvent): void {
  if (isInteractiveTarget(event.target)) return

  // Chen 表示法（GRAPH-DRAG-EDGE-01）：ChenCanvas 挂在本画布内部，其形状拖动/背景
  // 平移由 ChenCanvas 自行 setPointerCapture——这里必须放行，否则背景分支会覆盖
  // capture 目标，Chen 拖动中 pointermove 全部丢失（拖动冻结的根因之一）。
  if ((event.target as SVGElement).closest('.chen-canvas') !== null) return

  // 双指捏合（V0.14 #6）：两指落下即接管，打断单指拖拽/平移
  if (beginPinchIfSecondFinger(event)) return

  const target = event.target as SVGElement
  const nodeElement = target.closest('.er-node')

  if (nodeElement !== null && event.button === 0 && !spaceHeld.value) {
    const nodeId = nodeElement.getAttribute('data-node-id')
    if (nodeId === null) return
    editor.selectNode(nodeId)
    draggingNode.value = { nodeId, startX: event.clientX, startY: event.clientY }
    editor.beginDrag(nodeId)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
    return
  }

  if (nodeElement !== null || target.closest('.er-edge') !== null) return

  const viewport = viewportView.value?.viewport
  if (event.button === 0 || event.button === 1 || spaceHeld.value) {
    // 背景按下即清除选中（pointer-native，DSL-P2-01）：容器 setPointerCapture 会把后续
    // 合成 click 重定向到捕获元素，任何依赖 click 的清除/选中路径都会被重定向破坏。
    editor.selectNode(null)
    isPanning.value = true
    panStart.value = {
      x: event.clientX,
      y: event.clientY,
      viewportX: viewport?.x ?? 0,
      viewportY: viewport?.y ?? 0,
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
  }
}

/** 双指捏合（V0.14 #6）：两指落下即接管，打断单指拖拽/平移；单指行为不变 */
const pinch = new PinchTracker()

function applyPinch(step: PinchStep): void {
  // 锚点=两指中点（client → 画布局部坐标）；先平移后缩放，内容跟随两指
  const rect = root.value?.getBoundingClientRect()
  if (rect === undefined) return
  if (step.panDx !== 0 || step.panDy !== 0) editor.panBy(step.panDx, step.panDy)
  editor.zoomAt(step.anchorX - rect.left, step.anchorY - rect.top, step.factor)
}

function beginPinchIfSecondFinger(event: PointerEvent): boolean {
  const started = pinch.press({ pointerId: event.pointerId, x: event.clientX, y: event.clientY })
  if (!pinch.isPinching) return false
  if (draggingNode.value !== null) {
    editor.cancelDrag()
    draggingNode.value = null
  }
  isPanning.value = false
  if (started) event.preventDefault()
  return true
}

function onPointerMove(event: PointerEvent): void {
  const step = pinch.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY })
  if (pinch.isPinching) {
    if (step !== null) applyPinch(step)
    return
  }
  if (draggingNode.value !== null) {
    const zoom = viewportView.value?.viewport.zoom ?? 1
    editor.updateDrag(
      (event.clientX - draggingNode.value.startX) / zoom,
      (event.clientY - draggingNode.value.startY) / zoom,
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
  if (draggingNode.value !== null) {
    editor.commitDrag()
    draggingNode.value = null
    return
  }
  isPanning.value = false
}

function onBackgroundClick(): void {
  editor.selectNode(null)
}

function onWheel(event: WheelEvent): void {
  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
  editor.zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor)
}

function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement
  const typing =
    target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable

  // Space 是按钮的原生激活键：焦点在交互元素上时不进入画布平移模式（D01 按键吞噬）
  if (event.code === 'Space' && !typing && !spaceHeld.value && !isInteractiveTarget(target)) {
    spaceHeld.value = true
    event.preventDefault()
    return
  }

  if (typing) return

  const meta = event.ctrlKey || event.metaKey
  if (meta && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) editor.redo()
    else editor.undo()
    return
  }
  if (meta && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    editor.redo()
    return
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && editor.selectedNodeId !== null) {
    event.preventDefault()
    deleteSelectedNode()
  }
}

function deleteSelectedNode(): void {
  const document = editor.document
  const nodeId = editor.selectedNodeId
  if (document === null || nodeId === null) return
  const entity = document.semantic.entities.find((item) => item.id === nodeId)
  if (entity === undefined) return
  const relations = document.semantic.relations.filter(
    (relation) => relation.sourceEntityId === nodeId || relation.targetEntityId === nodeId,
  )
  editor.applyCommand(removeEntitySnapshotCommand(entity, relations))
  editor.selectNode(null)
}

function onKeyup(event: KeyboardEvent): void {
  if (event.code === 'Space') spaceHeld.value = false
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('keyup', onKeyup)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('keyup', onKeyup)
})

const zoomPercent = computed(() => Math.round((viewportView.value?.viewport.zoom ?? 1) * 100))

function zoomCenter(factor: number): void {
  editor.zoomAt(editor.canvasSize.width / 2, editor.canvasSize.height / 2, factor)
}

/** 供页面导出链路取 Chen 画布原生 SVG（D07：按 notation 导出） */
defineExpose({ chenCanvas })
</script>

<template>
  <div
    ref="root"
    class="er-canvas"
    :class="{ 'er-canvas--panning': isPanning || spaceHeld }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @wheel="onWheel"
  >
    <!-- 网格背景 -->
    <svg class="er-canvas__grid" aria-hidden="true">
      <defs>
        <pattern id="er-grid" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="1" fill="rgba(16, 24, 40, 0.07)" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#er-grid)" />
    </svg>

    <!-- Chen 表示法：专用画布（同一语义数据） -->
    <ChenCanvas v-if="editor.notation === 'chen'" ref="chenCanvas" class="er-canvas__chen" />

    <svg
      v-else-if="projection !== null"
      class="er-canvas__svg"
      role="img"
      :aria-label="t.editor.erCanvasAria"
    >
      <g :transform="transform">
        <ErEdgeView
          v-for="edge in projection.edges"
          :key="edge.id"
          :view="projection"
          :edge="edge"
          :lane-index="edgeLanes.get(edge.id) ?? 0"
          :order="edgeOrders.get(edge.id) ?? null"
          :active="activeEdgeIds.has(edge.id)"
          :document="editor.document"
          :global-route="globalRoutes?.get(edge.id)"
        />
        <ErEntityNodeView
          v-for="node in projection.nodes"
          :key="node.id"
          :node="node"
          :selected="node.id === editor.selectedNodeId"
          :highlighted="highlightedNodeIds.has(node.id) && node.id !== editor.selectedNodeId"
        />
      </g>
    </svg>

    <div v-if="!editor.hasResult" class="er-canvas__empty" @click="onBackgroundClick">
      <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
        <rect x="4" y="8" width="18" height="12" rx="3" stroke="currentColor" stroke-width="2" />
        <rect
          x="22"
          y="24"
          width="18"
          height="12"
          rx="3"
          stroke="currentColor"
          stroke-width="2"
          opacity="0.55"
        />
        <path d="M13 20v8h18" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 3" />
      </svg>
      <p class="er-canvas__empty-title">{{ t.editor.erCanvasEmptyTitle }}</p>
      <p class="er-canvas__empty-desc">{{ t.editor.erCanvasEmptyDesc }}</p>
    </div>

    <!-- 工具条 -->
    <div v-if="editor.hasResult" class="er-canvas__toolbar">
      <button
        type="button"
        class="er-canvas__tool"
        :title="t.editor.undoShortcut"
        :disabled="!editor.canUndo"
        @click="editor.undo()"
      >
        ↶
      </button>
      <button
        type="button"
        class="er-canvas__tool"
        :title="t.editor.redoShortcut"
        :disabled="!editor.canRedo"
        @click="editor.redo()"
      >
        ↷
      </button>
      <span class="er-canvas__tool-divider"></span>
      <button
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        :title="
          editor.notation === 'relational' ? t.editor.switchToChen : t.editor.switchToRelational
        "
        @click="editor.setNotation(editor.notation === 'relational' ? 'chen' : 'relational')"
      >
        {{ editor.notation === 'relational' ? t.editor.chenDiagram : t.editor.relationalDiagram }}
      </button>
      <span class="er-canvas__tool-divider"></span>
      <!-- GRAPH-RELAYOUT-01：统一命名「重新排版」——主按钮走当前方向，方向切换降为次级 -->
      <button
        v-if="editor.notation === 'relational'"
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        :title="relayoutDirection === 'LR' ? t.editor.relayoutLr : t.editor.relayoutTb"
        :disabled="editor.layoutRunning"
        @click="runRelayout"
      >
        {{ editor.layoutRunning ? t.editor.layoutRunning : t.editor.relayout }}
      </button>
      <button
        v-if="editor.notation === 'relational'"
        type="button"
        class="er-canvas__tool"
        :title="t.editor.relayoutDirection"
        :disabled="editor.layoutRunning"
        @click="toggleRelayoutDirection"
      >
        {{ relayoutDirection === 'LR' ? '⇢' : '⇣' }}
      </button>
      <button
        v-else
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        :title="t.editor.chenAutoLayout"
        :disabled="editor.chenLayoutRunning"
        @click="editor.applyChenLayout()"
      >
        {{ editor.chenLayoutRunning ? t.editor.layoutRunning : t.editor.relayout }}
      </button>
      <span class="er-canvas__tool-divider"></span>
      <button
        type="button"
        class="er-canvas__tool"
        :title="t.editor.zoomOut"
        @click="zoomCenter(1 / 1.2)"
      >
        −
      </button>
      <span class="er-canvas__zoom">{{ zoomPercent }}%</span>
      <button
        type="button"
        class="er-canvas__tool"
        :title="t.editor.zoomIn"
        @click="zoomCenter(1.2)"
      >
        ＋
      </button>
      <span class="er-canvas__tool-divider"></span>
      <button
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        :title="t.editor.fitView"
        @click="editor.fitView()"
      >
        {{ t.editor.fit }}
      </button>
      <button
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        :title="t.editor.resetView"
        @click="editor.resetView()"
      >
        {{ t.editor.reset }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.er-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: #fbfcfe;
  outline: none;
  touch-action: none;
}

.er-canvas--panning {
  cursor: grab;
}

.er-node {
  cursor: grab;
}

.er-node:active {
  cursor: grabbing;
}

.er-canvas__grid,
.er-canvas__svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.er-canvas__svg {
  display: block;
}

.er-canvas__chen {
  position: absolute;
  inset: 0;
}

.er-canvas__empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--ds-color-text-muted);
}

.er-canvas__empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ds-color-text-secondary);
}

.er-canvas__empty-desc {
  font-size: 13px;
}

.er-canvas__toolbar {
  position: absolute;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px;
  background-color: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(6px);
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  box-shadow: var(--ds-shadow-md);
}

.er-canvas__tool {
  min-width: 28px;
  height: 28px;
  border: none;
  border-radius: 7px;
  background: none;
  font-size: 14px;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.er-canvas__tool--wide {
  padding: 0 10px;
  font-size: 12.5px;
}

.er-canvas__tool:hover:not(:disabled) {
  background-color: var(--ds-color-canvas);
  color: var(--ds-color-text);
}

.er-canvas__tool:disabled {
  opacity: 0.4;
  cursor: default;
}

.er-canvas__zoom {
  min-width: 44px;
  text-align: center;
  font-size: 12px;
  font-family: var(--ds-font-mono);
  color: var(--ds-color-text-muted);
}

.er-canvas__tool-divider {
  width: 1px;
  height: 16px;
  background-color: var(--ds-color-line);
  margin: 0 2px;
}

@media (max-width: 860px) and (pointer: coarse) {
  .er-canvas__toolbar {
    width: max-content;
    max-width: calc(100% - 16px);
    flex-wrap: wrap;
    justify-content: center;
  }

  .er-canvas__toolbar > * {
    flex: none;
    white-space: nowrap;
  }
}
</style>
