<script setup lang="ts">
/**
 * 通用图形画布（F2 / ADR-013）：三图种共享的交互与渲染骨架。
 *
 * - 交互与 ER 画布同源：滚轮缩放 / 空白·空格·中键平移 / 节点拖拽 / 点选 / Delete 删除 / Ctrl+Z/Y；
 * - 节点视觉与连线层按图种分派（NodeView/EdgeLayer 组件注册表）；
 * - 连线创建：工具栏发起 beginConnection(kind) 后依次点击 source/target；
 * - 选中环/连线指示等交互装饰标记 .export-hide，导出时剔除。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'

import type { GraphDiagramType, GraphElement } from '@digitalscopelab/diagram-core'

import { CONTAINER_KINDS, measureGraphElement } from '@/services/graph-measure'

const containerKinds = CONTAINER_KINDS

import ClassNodeView from './ClassNodeView.vue'
import FlowchartNodeView from './FlowchartNodeView.vue'
import {
  ActivityNodeView,
  ArchitectureNodeView,
  DfdNodeView,
  FunctionalModuleNodeView,
  UseCaseNodeView,
} from './node-views'
import OrthogonalEdgeLayer from './OrthogonalEdgeLayer.vue'
import { useGraphEditorContext } from '@/composables/graph-editor-context'
import { PinchTracker, type PinchStep } from '@/geometry/pinch'

const props = defineProps<{ diagramType: GraphDiagramType }>()

const editor = useGraphEditorContext()
const root = ref<SVGSVGElement | null>(null)
const host = ref<HTMLElement | null>(null)

type GraphTypeNoSequence = Exclude<GraphDiagramType, 'UML_SEQUENCE'>
const NODE_VIEWS: Record<GraphTypeNoSequence, Component> = {
  UML_CLASS: ClassNodeView,
  FLOWCHART: FlowchartNodeView,
  UML_USE_CASE: UseCaseNodeView as unknown as Component,
  UML_ACTIVITY: ActivityNodeView as unknown as Component,
  DFD: DfdNodeView as unknown as Component,
  ARCHITECTURE: ArchitectureNodeView as unknown as Component,
  FUNCTIONAL_MODULE: FunctionalModuleNodeView as unknown as Component,
}

const nodeView = computed(() => NODE_VIEWS[props.diagramType])

const transform = computed(() => {
  const viewport = editor.viewport
  return `translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`
})

interface PositionedNode {
  element: GraphElement
  x: number
  y: number
  width: number
  height: number
  selected: boolean
  isPendingSource: boolean
}

/** 容器（边界/泳道/分组）实时包络：拖动成员时容器始终贴合 */
function containerEnvelope(element: GraphElement): { width: number; height: number } {
  const memberIds = new Set(
    editor.elements
      .filter((candidate) => {
        if (CONTAINER_KINDS.has(candidate.kind)) return false
        if (element.kind === 'system-boundary') return candidate.kind === 'use-case'
        if (element.kind === 'lane') return candidate.data.laneId === element.id
        if (element.kind === 'group') return candidate.data.groupId === element.id
        return false
      })
      .map((candidate) => candidate.id),
  )
  if (memberIds.size === 0) {
    const size = measureGraphElement(props.diagramType, element)
    return { width: size.width, height: size.height }
  }
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const memberId of memberIds) {
    const member = editor.elements.find((candidate) => candidate.id === memberId)
    const position = editor.positions[memberId]
    if (member === undefined || position === undefined) continue
    const size = measureGraphElement(props.diagramType, member)
    minX = Math.min(minX, position.x)
    minY = Math.min(minY, position.y)
    maxX = Math.max(maxX, position.x + size.width)
    maxY = Math.max(maxY, position.y + size.height)
  }
  if (!Number.isFinite(minX)) return { width: 200, height: 120 }
  return { width: maxX - minX + 56, height: maxY - minY + 86 }
}

const nodes = computed<PositionedNode[]>(() => {
  // 功能结构：无父 contains 的模块是根（渲染加粗底色）
  const hasParent = new Set(editor.connections.map((connection) => connection.targetElementId))
  return editor.elements.map((element) => {
    const position = editor.positions[element.id] ?? { x: 0, y: 0 }
    const offset = editor.previewOffsetOf(element.id)
    const size = CONTAINER_KINDS.has(element.kind)
      ? containerEnvelope(element)
      : measureGraphElement(props.diagramType, element)
    const enriched =
      props.diagramType === 'FUNCTIONAL_MODULE'
        ? { ...element, data: { ...element.data, __isRoot: !hasParent.has(element.id) } }
        : element
    return {
      element: enriched,
      x: position.x + offset.dx,
      y: position.y + offset.dy,
      width: size.width,
      height: size.height,
      selected: editor.selectedElementId === element.id,
      isPendingSource: editor.pendingConnection?.sourceElementId === element.id,
    }
  })
})

/* ---------------- 尺寸与 fit ---------------- */

let resizeObserver: ResizeObserver | undefined

onMounted(() => {
  const observed = host.value ?? root.value
  if (observed !== null && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry !== undefined) {
        editor.registerCanvasSize(entry.contentRect.width, entry.contentRect.height)
      }
    })
    resizeObserver.observe(observed)
    const rect = observed.getBoundingClientRect()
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
const panStart = ref({ x: 0, y: 0 })
const spaceHeld = ref(false)
const draggingNode = ref<{ elementId: string; startX: number; startY: number } | null>(null)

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
  // 第二指落下：取消单指拖拽/平移，捏合独占
  if (draggingNode.value !== null) {
    editor.cancelDrag()
    draggingNode.value = null
  }
  isPanning.value = false
  if (started) event.preventDefault()
  return true
}

function onPointerDown(event: PointerEvent): void {
  if (beginPinchIfSecondFinger(event)) return

  const target = event.target as SVGElement
  const nodeGroup = target.closest('.graph-node')

  if (nodeGroup !== null && event.button === 0 && !spaceHeld.value) {
    const elementId = nodeGroup.getAttribute('data-element-id')
    if (elementId === null) return
    // 连线创建模式：点击即选端点，不进入拖拽
    if (editor.pendingConnection !== null) {
      editor.selectElement(elementId)
      return
    }
    editor.selectElement(elementId)
    draggingNode.value = { elementId, startX: event.clientX, startY: event.clientY }
    editor.beginDrag(elementId)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
    return
  }

  if (nodeGroup !== null || target.closest('.graph-edge') !== null) return

  if (event.button === 0 || event.button === 1 || spaceHeld.value) {
    // 背景按下即执行背景语义（pointer-native，DSL-P2-01 同源）：svg setPointerCapture 会把
    // 合成 click 重定向到 svg 根并绕过节点/连线命中测试，禁止依赖 click 的清除路径。
    if (editor.pendingConnection !== null) {
      editor.cancelConnection()
    } else {
      editor.selectElement(null)
      editor.selectConnection(null)
    }
    isPanning.value = true
    panStart.value = { x: event.clientX, y: event.clientY }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
  }
}

function onPointerMove(event: PointerEvent): void {
  const step = pinch.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY })
  if (pinch.isPinching) {
    if (step !== null) applyPinch(step)
    return
  }
  if (draggingNode.value !== null) {
    const zoom = editor.viewport.zoom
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

function onPointerCancel(event: PointerEvent): void {
  pinch.release(event.pointerId)
  editor.cancelDrag()
  draggingNode.value = null
  isPanning.value = false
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

  if (event.code === 'Space' && !typing && !spaceHeld.value) {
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
  if (event.key === 'Delete' || event.key === 'Backspace') {
    if (editor.selectedElementId !== null || editor.selectedConnectionId !== null) {
      event.preventDefault()
      editor.removeSelected()
    }
  }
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

defineExpose({ root })
</script>

<template>
  <div ref="host" class="graph-canvas-frame">
    <svg
      ref="root"
      class="graph-canvas"
      xmlns="http://www.w3.org/2000/svg"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @wheel="onWheel"
    >
      <g :transform="transform">
        <!-- 连线在节点下层（GRAPH-DRAG-EDGE-01：吃有效位置——拖动中实时重路由） -->
        <OrthogonalEdgeLayer
          :diagram-type="diagramType"
          :elements="editor.elements"
          :connections="editor.connections"
          :positions="editor.effectivePositions"
          :selected-connection-id="editor.selectedConnectionId"
          @select="editor.selectConnection"
        />

        <!-- 容器节点（边界/泳道/分组）垫底 -->
        <g
          v-for="node in nodes.filter((n) => containerKinds.has(n.element.kind))"
          :key="node.element.id"
          class="graph-node graph-container"
          :data-element-id="node.element.id"
          :transform="`translate(${node.x} ${node.y})`"
          style="cursor: grab"
        >
          <component
            :is="nodeView"
            :element="node.element"
            :width="node.width"
            :height="node.height"
          />
        </g>
        <!-- 普通节点 -->
        <g
          v-for="node in nodes.filter((n) => !containerKinds.has(n.element.kind))"
          :key="node.element.id"
          class="graph-node"
          :data-element-id="node.element.id"
          :transform="`translate(${node.x} ${node.y})`"
          style="cursor: grab"
        >
          <component
            :is="nodeView"
            :element="node.element"
            :width="node.width"
            :height="node.height"
          />
          <!-- 交互装饰：选中环 / 连线源高亮（导出剔除） -->
          <rect
            v-if="node.selected || node.isPendingSource"
            class="export-hide"
            x="-5"
            y="-5"
            :width="node.width + 10"
            :height="node.height + 10"
            fill="none"
            :stroke="node.isPendingSource ? '#2563eb' : '#2563eb'"
            stroke-width="1.6"
            :stroke-dasharray="node.isPendingSource ? '4 3' : undefined"
            rx="3"
          />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.graph-canvas-frame {
  width: 100%;
  height: 100%;
  background-color: var(--ds-bg-subtle, #f8fafc);
  background-image:
    linear-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148, 163, 184, 0.14) 1px, transparent 1px);
  background-size: 24px 24px;
}
.graph-canvas {
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
  user-select: none;
  outline: none;
}
</style>
