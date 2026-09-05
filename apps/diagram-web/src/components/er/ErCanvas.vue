<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { removeNodeCommand } from '@digitalscopelab/diagram-core'

import { groupEdgesByPair } from './edge-routing'
import ErEdgeView from './ErEdgeView.vue'
import ErEntityNodeView from './ErEntityNodeView.vue'
import { useEditorStore } from '@/stores/editor'

/**
 * ER 画布：SVG 渲染 + 平移/缩放/适配（ADR-004 自研渲染）。
 *
 * 交互（P5 浏览级）：
 * - 滚轮以光标为中心缩放；触控板双指 = ctrl+wheel
 * - 空白处拖拽 / 按住空格拖拽 / 中键拖拽平移
 * - 点击节点选中；再次点击空白取消选中
 */

const editor = useEditorStore()
const root = ref<HTMLElement | null>(null)

const transform = computed(
  () => `translate(${editor.viewport.x} ${editor.viewport.y}) scale(${editor.viewport.zoom})`,
)

/** 选中节点关联的边（高亮） */
const activeEdgeIds = computed(() => {
  if (editor.selectedNodeId === null) return new Set<string>()
  return new Set(
    (editor.document?.edges ?? [])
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
  for (const edge of editor.document?.edges ?? []) {
    if (edge.source.nodeId === editor.selectedNodeId) ids.add(edge.target.nodeId)
    if (edge.target.nodeId === editor.selectedNodeId) ids.add(edge.source.nodeId)
  }
  return ids
})

/** 同节点对的第几条边（错开路由） */
const edgeLanes = computed(() => {
  const lanes = new Map<string, number>()
  if (editor.document === null) return lanes
  for (const list of groupEdgesByPair(editor.document).values()) {
    list.forEach((edge, index) => lanes.set(edge.id, index))
  }
  return lanes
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

function onPointerDown(event: PointerEvent): void {
  const target = event.target as SVGElement
  const nodeElement = target.closest('.er-node')

  // 节点拖拽（左键、未按空格）：选中并开始拖动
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

  if (event.button === 0 || event.button === 1 || spaceHeld.value) {
    isPanning.value = true
    panStart.value = {
      x: event.clientX,
      y: event.clientY,
      viewportX: editor.viewport.x,
      viewportY: editor.viewport.y,
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
  }
}

function onPointerMove(event: PointerEvent): void {
  if (draggingNode.value !== null) {
    editor.updateDrag(
      (event.clientX - draggingNode.value.startX) / editor.viewport.zoom,
      (event.clientY - draggingNode.value.startY) / editor.viewport.zoom,
    )
    return
  }
  if (!isPanning.value) return
  editor.setViewport({
    ...editor.viewport,
    x: panStart.value.viewportX + (event.clientX - panStart.value.x),
    y: panStart.value.viewportY + (event.clientY - panStart.value.y),
  })
}

function onPointerUp(): void {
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

function onNodeClick(nodeId: string): void {
  editor.selectNode(nodeId)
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
  if ((event.key === 'Delete' || event.key === 'Backspace') && editor.selectedNodeId !== null) {
    event.preventDefault()
    deleteSelectedNode()
  }
}

function deleteSelectedNode(): void {
  const document = editor.document
  const nodeId = editor.selectedNodeId
  if (document === null || nodeId === null) return
  const node = document.nodes.find((item) => item.id === nodeId)
  if (node === undefined) return
  const edges = document.edges.filter(
    (edge) => edge.source.nodeId === nodeId || edge.target.nodeId === nodeId,
  )
  editor.applyCommand(removeNodeCommand(node, edges))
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

const zoomPercent = computed(() => Math.round(editor.viewport.zoom * 100))

function zoomCenter(factor: number): void {
  editor.zoomAt(editor.canvasSize.width / 2, editor.canvasSize.height / 2, factor)
}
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
    @click.self="onBackgroundClick"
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

    <svg v-if="editor.document !== null" class="er-canvas__svg" role="img" aria-label="ER 图画布">
      <g :transform="transform">
        <ErEdgeView
          v-for="edge in editor.document.edges"
          :key="edge.id"
          :document="editor.document"
          :edge="edge"
          :lane-index="edgeLanes.get(edge.id) ?? 0"
          :active="activeEdgeIds.has(edge.id)"
        />
        <ErEntityNodeView
          v-for="node in editor.document.nodes"
          :key="node.id"
          :node="node"
          :selected="node.id === editor.selectedNodeId"
          :highlighted="highlightedNodeIds.has(node.id) && node.id !== editor.selectedNodeId"
          :preview-offset="editor.previewOffsetOf(node.id)"
          @click.stop="onNodeClick(node.id)"
        />
        <!-- 空白点击取消选择（放在内容之下用透明层实现会挡住节点，改为容器点击） -->
      </g>
    </svg>

    <div v-if="editor.document === null" class="er-canvas__empty" @click="onBackgroundClick">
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
      <p class="er-canvas__empty-title">画布为空</p>
      <p class="er-canvas__empty-desc">在左侧粘贴 MySQL 建表语句，点击「生成 ER 图」</p>
    </div>

    <!-- 工具条 -->
    <div v-if="editor.hasResult" class="er-canvas__toolbar">
      <button
        type="button"
        class="er-canvas__tool"
        title="撤销（Ctrl+Z）"
        :disabled="!editor.canUndo"
        @click="editor.undo()"
      >
        ↶
      </button>
      <button
        type="button"
        class="er-canvas__tool"
        title="重做（Ctrl+Shift+Z）"
        :disabled="!editor.canRedo"
        @click="editor.redo()"
      >
        ↷
      </button>
      <span class="er-canvas__tool-divider"></span>
      <button
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        title="自动布局（从左到右）"
        :disabled="editor.layoutRunning"
        @click="editor.applyAutoLayout('LR')"
      >
        {{ editor.layoutRunning ? '布局中…' : '整理 ⇢' }}
      </button>
      <button
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        title="自动布局（从上到下）"
        :disabled="editor.layoutRunning"
        @click="editor.applyAutoLayout('TB')"
      >
        整理 ⇣
      </button>
      <span class="er-canvas__tool-divider"></span>
      <button type="button" class="er-canvas__tool" title="缩小" @click="zoomCenter(1 / 1.2)">
        −
      </button>
      <span class="er-canvas__zoom">{{ zoomPercent }}%</span>
      <button type="button" class="er-canvas__tool" title="放大" @click="zoomCenter(1.2)">
        ＋
      </button>
      <span class="er-canvas__tool-divider"></span>
      <button
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        title="适配视图"
        @click="editor.fitView()"
      >
        适配
      </button>
      <button
        type="button"
        class="er-canvas__tool er-canvas__tool--wide"
        title="重置视图"
        @click="editor.resetView()"
      >
        重置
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
</style>
