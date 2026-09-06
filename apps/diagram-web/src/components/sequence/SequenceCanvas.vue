<script setup lang="ts">
/**
 * 时序图画布（C3 / ADR-016）：专用语义渲染。
 * - 参与者头（actor 人形 / participant 矩形）+ 虚线生命线；
 * - 消息：水平箭头（Y=order 推导），返回虚线，自消息回环；
 * - 激活条：生命线上的窄矩形（order 区间）；
 * - 组合片段：alt/opt/loop 框 + 左上角标签（含条件），覆盖 order 区间与参与者列。
 * 交互：滚轮缩放 / 平移 / 参与者水平拖拽 / 点选 / Delete / Ctrl+Z/Y。
 * 表现属性内联（克隆导出 WYSIWYG），交互装饰标 .export-hide。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { SequenceFragment, SequenceParticipant } from '@digitalscopelab/diagram-core'

import { useSequenceEditorStore } from '@/stores/sequence-editor'
import { measureSequenceParticipantBox, sequenceMessageY } from '@/services/graph-layout'
import { useI18n } from '@/locales'

const editor = useSequenceEditorStore()
const { t } = useI18n()
const host = ref<HTMLElement | null>(null)
const root = ref<SVGSVGElement | null>(null)

const HEADER_BOTTOM = 104

const transform = computed(() => {
  const viewport = editor.viewport
  return `translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`
})

function centerXOf(participantId: string): number {
  const position = editor.positions[participantId]
  const participant = editor.participants.find((item) => item.id === participantId)
  if (position === undefined || participant === undefined) return 0
  return position.x + measureSequenceParticipantBox(participant).width / 2
}

function yOf(order: number): number {
  return sequenceMessageY(order)
}

function measureBox(participant: SequenceParticipant): { width: number; height: number } {
  return measureSequenceParticipantBox(participant)
}

function previewDx(participantId: string): number {
  return editor.dragPreview?.participantId === participantId ? editor.dragPreview.dx : 0
}

interface RenderedFragment {
  fragment: SequenceFragment
  x: number
  width: number
  y: number
  height: number
  label: string
}

const renderedFragments = computed<RenderedFragment[]>(() => {
  const document = editor.document
  if (document === null) return []
  return editor.fragments.map((fragment) => {
    const span =
      fragment.participantIds.length > 0
        ? fragment.participantIds
        : editor.participants.map((p) => p.id)
    const xs = span.map((id) => centerXOf(id)).filter((x) => x > 0)
    const minX = xs.length > 0 ? Math.min(...xs) - 70 : 40
    const maxX = xs.length > 0 ? Math.max(...xs) + 70 : 300
    // 顶部 44px 留给标签页签（P3：此前 26px 导致标签与首条消息文字重叠）
    const y = yOf(fragment.fromOrder) - 44
    const height = Math.max(64, yOf(fragment.toOrder) - y + 48)
    const typeLabel = fragment.type === 'alt' ? 'alt' : fragment.type === 'opt' ? 'opt' : 'loop'
    const label = fragment.condition.length > 0 ? `${typeLabel}｜${fragment.condition}` : typeLabel
    return { fragment, x: minX, width: maxX - minX, y, height, label }
  })
})

interface RenderedActivation {
  id: string
  participantId: string
  x: number
  y: number
  height: number
}

const renderedActivations = computed<RenderedActivation[]>(() => {
  if (editor.document === null) return []
  return editor.activations.map((activation) => ({
    id: activation.id,
    participantId: activation.participantId,
    x: centerXOf(activation.participantId) - 6,
    y: yOf(activation.fromOrder) - 8,
    height: Math.max(28, yOf(activation.toOrder) - yOf(activation.fromOrder) + 16),
  }))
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

/* ---------------- 交互 ---------------- */

const isPanning = ref(false)
const panStart = ref({ x: 0, y: 0 })
const spaceHeld = ref(false)
const draggingParticipant = ref<{ id: string; startX: number } | null>(null)
const pendingMessageSource = ref<string | null>(null)

function onPointerDown(event: PointerEvent): void {
  const target = event.target as SVGElement
  const participantGroup = target.closest('.seq-participant')
  if (participantGroup !== null && event.button === 0 && !spaceHeld.value) {
    const participantId = participantGroup.getAttribute('data-participant-id')
    if (participantId === null) return
    editor.select({ participantId })
    draggingParticipant.value = { id: participantId, startX: event.clientX }
    editor.beginDrag(participantId)
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
    return
  }
  if (participantGroup !== null || target.closest('.seq-hit') !== null) return

  if (event.button === 0 || event.button === 1 || spaceHeld.value) {
    isPanning.value = true
    panStart.value = { x: event.clientX, y: event.clientY }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    event.preventDefault()
  }
}

function onPointerMove(event: PointerEvent): void {
  if (draggingParticipant.value !== null) {
    editor.updateDrag((event.clientX - draggingParticipant.value.startX) / editor.viewport.zoom)
    return
  }
  if (!isPanning.value) return
  editor.panBy(event.clientX - panStart.value.x, event.clientY - panStart.value.y)
  panStart.value.x = event.clientX
  panStart.value.y = event.clientY
}

function onPointerUp(): void {
  if (draggingParticipant.value !== null) {
    editor.commitDrag()
    draggingParticipant.value = null
    return
  }
  isPanning.value = false
}

function onBackgroundClick(event: MouseEvent): void {
  const target = event.target as SVGElement
  if (target.closest('.seq-participant') !== null || target.closest('.seq-hit') !== null) return
  editor.select({ participantId: null, messageId: null, activationId: null, fragmentId: null })
}

function onWheel(event: WheelEvent): void {
  event.preventDefault()
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
  editor.zoomAt(event.clientX - rect.left, event.clientY - rect.top, factor)
}

/** 连线模式：先点源参与者（pending 为 ''），再点目标参与者；重复点源取消 */
function onParticipantClick(participantId: string): void {
  if (pendingMessageSource.value === null) {
    editor.select({ participantId, messageId: null, activationId: null, fragmentId: null })
    return
  }
  if (pendingMessageSource.value === '') {
    pendingMessageSource.value = participantId
    return
  }
  if (pendingMessageSource.value === participantId) {
    pendingMessageSource.value = null
    return
  }
  editor.addMessage(pendingMessageSource.value, participantId)
  pendingMessageSource.value = null
}

function beginAddMessage(): void {
  pendingMessageSource.value = ''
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
    if (
      editor.selectedParticipantId !== null ||
      editor.selectedMessageId !== null ||
      editor.selectedActivationId !== null ||
      editor.selectedFragmentId !== null
    ) {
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

defineExpose({ root, beginAddMessage })

const FONT = "13px system-ui, -apple-system, 'Segoe UI', sans-serif"
</script>

<template>
  <div ref="host" class="seq-canvas-frame">
    <!-- 连线模式提示（+ 消息）：未选源/已选源两个阶段都给可见反馈 -->
    <div v-if="pendingMessageSource !== null" class="seq-canvas__connect-hint export-hide">
      {{ pendingMessageSource === '' ? t.editor.connectHintSource : t.editor.connectHintTarget }}
    </div>
    <svg
      ref="root"
      class="seq-canvas"
      xmlns="http://www.w3.org/2000/svg"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="editor.cancelDrag()"
      @click="onBackgroundClick"
      @wheel="onWheel"
    >
      <defs>
        <marker
          id="seq-arrow"
          viewBox="0 0 12 10"
          refX="11"
          refY="5"
          markerWidth="11"
          markerHeight="9"
          orient="auto"
        >
          <path d="M1,1 L11,5 L1,9" fill="none" stroke="#334155" stroke-width="1.4" />
        </marker>
      </defs>
      <g :transform="transform">
        <!-- 组合片段（最底层） -->
        <g
          v-for="rendered in renderedFragments"
          :key="rendered.fragment.id"
          class="seq-hit"
          :data-fragment-id="rendered.fragment.id"
          :opacity="
            editor.selectedFragmentId !== null && editor.selectedFragmentId !== rendered.fragment.id
              ? 0.6
              : 1
          "
          @pointerdown.stop
          @click.stop="editor.select({ fragmentId: rendered.fragment.id })"
        >
          <rect
            :x="rendered.x"
            :y="rendered.y"
            :width="rendered.width"
            :height="rendered.height"
            fill="rgba(148, 163, 184, 0.06)"
            stroke="#64748b"
            :stroke-width="editor.selectedFragmentId === rendered.fragment.id ? 2 : 1.2"
            stroke-dasharray="7 4"
            rx="4"
          />
          <rect
            :x="rendered.x"
            :y="rendered.y"
            width="10"
            :height="rendered.height"
            fill="#64748b"
            opacity="0.55"
          />
          <!-- 标准框架页签：左上角标签块 -->
          <rect
            :x="rendered.x + 14"
            :y="rendered.y"
            :width="Math.min(30 + rendered.label.length * 12, rendered.width - 10)"
            height="24"
            fill="#64748b"
            opacity="0.14"
          />
          <text
            :x="rendered.x + 22"
            :y="rendered.y + 16.5"
            :font="`600 12px system-ui, sans-serif`"
            fill="#475569"
          >
            {{ rendered.label }}
          </text>
        </g>

        <!-- 生命线 -->
        <line
          v-for="participant in editor.participants"
          :key="`line-${participant.id}`"
          :x1="centerXOf(participant.id)"
          :y1="HEADER_BOTTOM"
          :x2="centerXOf(participant.id)"
          :y2="yOf(Math.max(editor.maxOrder, 0)) + 30"
          stroke="#94a3b8"
          stroke-width="1.2"
          stroke-dasharray="4 4"
        />

        <!-- 激活条 -->
        <g
          v-for="activation in renderedActivations"
          :key="activation.id"
          class="seq-hit"
          :data-activation-id="activation.id"
          @pointerdown.stop
          @click.stop="editor.select({ activationId: activation.id })"
        >
          <rect
            :x="activation.x"
            :y="activation.y"
            width="12"
            :height="activation.height"
            fill="#dbeafe"
            stroke="#3b82f6"
            :stroke-width="editor.selectedActivationId === activation.id ? 2 : 1"
            style="cursor: pointer"
          />
        </g>

        <!-- 消息 -->
        <g
          v-for="message in editor.messages"
          :key="message.id"
          class="seq-hit"
          :data-message-id="message.id"
          :opacity="
            editor.selectedMessageId !== null && editor.selectedMessageId !== message.id ? 0.55 : 1
          "
          @pointerdown.stop
          @click.stop="editor.select({ messageId: message.id })"
        >
          <template v-if="message.kind === 'self-message'">
            <path
              :d="`M${centerXOf(message.sourceParticipantId)},${yOf(message.order)} h34 v26 h-42`"
              fill="none"
              stroke="#334155"
              :stroke-width="editor.selectedMessageId === message.id ? 2.2 : 1.4"
              marker-end="url(#seq-arrow)"
              style="cursor: pointer"
            />
            <text
              :x="centerXOf(message.sourceParticipantId) + 42"
              :y="yOf(message.order) + 12"
              :font="FONT"
              fill="#1e293b"
            >
              {{ message.label }}
            </text>
          </template>
          <template v-else>
            <line
              :x1="centerXOf(message.sourceParticipantId)"
              :y1="yOf(message.order)"
              :x2="centerXOf(message.targetParticipantId)"
              :y2="yOf(message.order)"
              stroke="transparent"
              stroke-width="14"
              style="cursor: pointer"
            />
            <line
              :x1="centerXOf(message.sourceParticipantId)"
              :y1="yOf(message.order)"
              :x2="centerXOf(message.targetParticipantId)"
              :y2="yOf(message.order)"
              stroke="#334155"
              :stroke-width="editor.selectedMessageId === message.id ? 2.2 : 1.4"
              :stroke-dasharray="message.kind === 'return' ? '6 4' : undefined"
              marker-end="url(#seq-arrow)"
            />
            <text
              :x="
                (centerXOf(message.sourceParticipantId) + centerXOf(message.targetParticipantId)) /
                2
              "
              :y="yOf(message.order) - 10"
              text-anchor="middle"
              :font="FONT"
              fill="#1e293b"
            >
              {{ message.label }}
            </text>
          </template>
        </g>

        <!-- 参与者 -->
        <g
          v-for="participant in editor.participants"
          :key="participant.id"
          class="seq-participant"
          :data-participant-id="participant.id"
          :transform="`translate(${(editor.positions[participant.id]?.x ?? 0) + previewDx(participant.id)} ${editor.positions[participant.id]?.y ?? 40})`"
          style="cursor: grab"
          @click.stop="onParticipantClick(participant.id)"
        >
          <template v-if="participant.kind === 'actor'">
            <circle
              :cx="measureBox(participant).width / 2"
              cy="10"
              r="7"
              fill="#ffffff"
              stroke="#0f766e"
              stroke-width="1.6"
            />
            <line
              :x1="measureBox(participant).width / 2"
              y1="17"
              :x2="measureBox(participant).width / 2"
              y2="36"
              stroke="#0f766e"
              stroke-width="1.6"
            />
            <line
              :x1="measureBox(participant).width / 2 - 12"
              y1="26"
              :x2="measureBox(participant).width / 2 + 12"
              y2="26"
              stroke="#0f766e"
              stroke-width="1.6"
            />
            <line
              :x1="measureBox(participant).width / 2"
              y1="36"
              :x2="measureBox(participant).width / 2 - 10"
              y2="50"
              stroke="#0f766e"
              stroke-width="1.6"
            />
            <line
              :x1="measureBox(participant).width / 2"
              y1="36"
              :x2="measureBox(participant).width / 2 + 10"
              y2="50"
              stroke="#0f766e"
              stroke-width="1.6"
            />
          </template>
          <template v-else>
            <rect
              x="0.75"
              y="4"
              :width="measureBox(participant).width - 1.5"
              :height="measureBox(participant).height - 8"
              fill="#ffffff"
              stroke="#1d4ed8"
              stroke-width="1.5"
            />
          </template>
          <text
            v-if="participant.stereotype"
            :x="measureBox(participant).width / 2"
            :y="participant.kind === 'actor' ? 58 : 24"
            text-anchor="middle"
            font="11px system-ui, sans-serif"
            fill="#64748b"
          >
            «{{ participant.stereotype }}»
          </text>
          <text
            :x="measureBox(participant).width / 2"
            :y="measureBox(participant).height + 2"
            text-anchor="middle"
            :font="`600 13px system-ui, sans-serif`"
            fill="#0f172a"
          >
            {{ participant.name }}
          </text>
          <rect
            v-if="
              editor.selectedParticipantId === participant.id ||
              pendingMessageSource === participant.id
            "
            class="export-hide"
            x="-5"
            y="-2"
            :width="measureBox(participant).width + 10"
            :height="measureBox(participant).height + 10"
            fill="none"
            stroke="#2563eb"
            stroke-width="1.6"
            :stroke-dasharray="pendingMessageSource === participant.id ? '4 3' : undefined"
            rx="3"
          />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.seq-canvas-frame {
  position: relative;
  width: 100%;
  height: 100%;
  background-color: var(--ds-bg-subtle, #f8fafc);
  background-image:
    linear-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px),
    linear-gradient(90deg, rgba(148, 163, 184, 0.14) 1px, transparent 1px);
  background-size: 24px 24px;
}
.seq-canvas__connect-hint {
  position: absolute;
  top: 14px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  padding: 6px 14px;
  border-radius: 999px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1d4ed8;
  font-size: 12.5px;
  pointer-events: none;
}
.seq-canvas {
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
  user-select: none;
  outline: none;
}
</style>
