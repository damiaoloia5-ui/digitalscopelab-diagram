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

import { measureGraphElement } from '@/services/graph-measure'

import ClassNodeView from './ClassNodeView.vue'
import FlowchartNodeView from './FlowchartNodeView.vue'
import OrthogonalEdgeLayer from './OrthogonalEdgeLayer.vue'
import SequenceEdgeLayer from './SequenceEdgeLayer.vue'
import SequenceParticipantView from './SequenceParticipantView.vue'
import { useGraphEditorContext } from '@/composables/graph-editor-context'

const props = defineProps<{ diagramType: GraphDiagramType }>()

const editor = useGraphEditorContext()
const root = ref<SVGSVGElement | null>(null)
const host = ref<HTMLElement | null>(null)

const NODE_VIEWS: Record<GraphDiagramType, Component> = {
  UML_CLASS: ClassNodeView,
  UML_SEQUENCE: SequenceParticipantView,
  FLOWCHART: FlowchartNodeView,
}

const nodeView = computed(() => NODE_VIEWS[props.diagramType])
const useSequenceEdges = computed(() => props.diagramType === 'UML_SEQUENCE')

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

const nodes = computed<PositionedNode[]>(() =>
  editor.elements.map((element) => {
    const position = editor.positions[element.id] ?? { x: 0, y: 0 }
    const offset = editor.previewOffsetOf(element.id)
    const size = measureGraphElement(props.diagramType, element)
    return {
      element,
      x: position.x + offset.dx,
      y: position.y + offset.dy,
      width: size.width,
      height: size.height,
      selected: editor.selectedElementId === element.id,
      isPendingSource: editor.pendingConnection?.sourceElementId === element.id,
    }
  }),
)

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

function onPointerDown(event: PointerEvent): void {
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
    isPanning.value = true
    panStart.value = { x: event.clientX, y: event.clientY }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
  }
}

function onPointerMove(event: PointerEvent): void {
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

function onPointerUp(): void {
  if (draggingNode.value !== null) {
    editor.commitDrag()
    draggingNode.value = null
    return
  }
  isPanning.value = false
}

function onBackgroundClick(event: MouseEvent): void {
  // 节点/连线上的点击由各自处理，背景点击才清空选择
  const target = event.target as SVGElement
  if (target.closest('.graph-node') !== null || target.closest('.graph-edge') !== null) return
  if (editor.pendingConnection !== null) {
    editor.cancelConnection()
    return
  }
  editor.selectElement(null)
  editor.selectConnection(null)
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
      @pointercancel="editor.cancelDrag()"
      @click="onBackgroundClick"
      @wheel="onWheel"
    >
      <g :transform="transform">
        <!-- 连线在节点下层 -->
        <SequenceEdgeLayer
          v-if="useSequenceEdges"
          :elements="editor.elements"
          :connections="editor.connections"
          :positions="editor.positions"
          :selected-connection-id="editor.selectedConnectionId"
          @select="editor.selectConnection"
        />
        <OrthogonalEdgeLayer
          v-else
          :diagram-type="diagramType"
          :elements="editor.elements"
          :connections="editor.connections"
          :positions="editor.positions"
          :selected-connection-id="editor.selectedConnectionId"
          @select="editor.selectConnection"
        />

        <!-- 节点 -->
        <g
          v-for="node in nodes"
          :key="node.element.id"
          class="graph-node"
          :data-element-id="node.element.id"
          :transform="`translate(${node.x} ${node.y})`"
          style="cursor: grab"
        >
          <component :is="nodeView" :element="node.element" />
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
