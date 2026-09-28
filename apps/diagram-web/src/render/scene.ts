/**
 * 渲染场景几何（T05 / D04）：预览、fit、导出共用同一份内容包围盒。
 *
 * 时序图此前三处各算一套（画布常数、fitView 估算、导出 maxY 传参），
 * 导致导出 96px 宽裁切。本模块把 SequenceCanvas 的绘制几何固化为
 * 纯函数场景：参与者/生命线/消息/自消息/激活/片段 → 同一个 bounds。
 */
import type { SequenceDocumentV2 } from '@digitalscopelab/diagram-core'

import { measureSequenceParticipantBox, sequenceMessageY } from '../services/graph-layout'
import { measureTextWidth } from '../geometry/text-measure'
import { TEXT_TOKENS } from './font-tokens'

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** 与 SequenceCanvas 渲染一致的布局常数（单一来源） */
export const SEQUENCE_CANVAS = {
  /** 生命线起点（头盒底部之下） */
  headerBottom: 104,
  /** 参与者默认 y */
  participantY: 40,
  /** 片段标签页签高度（顶部预留） */
  fragmentTabHeight: 44,
  /** 片段水平外扩 */
  fragmentPadX: 70,
  /** 片段底部预留 */
  fragmentBottomPad: 48,
  /** 自消息外伸 */
  selfMessageOut: 34,
  /** 自消息下折 */
  selfMessageDown: 26,
  /** 自消息回折（向左） */
  selfMessageBack: 42,
  /** 自消息标签偏移 */
  selfMessageLabelDx: 42,
  /** 激活条半宽 */
  activationHalfWidth: 6,
  /** 生命线底部额外长度 */
  lifelineTail: 30,
  /** 消息标签在消息线上方的高度（含字高） */
  messageLabelAscent: 24,
  /** 参与者名文字超出头盒的下延 */
  nameTextDescent: 6,
} as const

export interface SceneParticipant {
  id: string
  x: number
  y: number
  width: number
  height: number
  centerX: number
}

export interface SceneActivation {
  id: string
  x: number
  y: number
  width: number
  height: number
}

export interface SceneFragment {
  id: string
  x: number
  y: number
  width: number
  height: number
  label: string
}

export interface SequenceScene {
  participants: SceneParticipant[]
  activations: SceneActivation[]
  fragments: SceneFragment[]
  /** 内容包围盒（世界坐标，不含导出 padding） */
  bounds: Box
}

function fragmentLabel(type: string, condition: string): string {
  const typeLabel = type === 'alt' ? 'alt' : type === 'opt' ? 'opt' : 'loop'
  return condition.length > 0 ? `${typeLabel}｜${condition}` : typeLabel
}

/**
 * 构建时序场景。preview（可选，GRAPH-DRAG-EDGE-01 / P-D2）：拖动中参与者的
 * 有效位移——注入后生命线/消息/激活条/片段全部按有效 centerX 派生，边实时跟随；
 * 导出路径不传 preview（吃 committed 位置），预览不写入文档。
 */
export function buildSequenceScene(
  document: SequenceDocumentV2,
  preview?: { participantId: string; dx: number } | null,
): SequenceScene {
  const { participants, messages, activations, fragments } = document.semantic
  const positions = document.views.relational.positions

  const sceneParticipants: SceneParticipant[] = participants.map((participant) => {
    const size = measureSequenceParticipantBox(participant)
    const position = positions[participant.id] ?? { x: 0, y: SEQUENCE_CANVAS.participantY }
    const effectiveX = position.x + (preview?.participantId === participant.id ? preview.dx : 0)
    return {
      id: participant.id,
      x: effectiveX,
      y: position.y,
      width: size.width,
      height: size.height,
      centerX: effectiveX + size.width / 2,
    }
  })
  const centerById = new Map(sceneParticipants.map((item) => [item.id, item.centerX]))
  const centerXOf = (id: string): number | null => centerById.get(id) ?? null

  const maxOrder = messages.reduce((max, message) => Math.max(max, message.order), -1)

  const sceneActivations: SceneActivation[] = activations.map((activation) => {
    const centerX = centerXOf(activation.participantId) ?? 0
    const y = sequenceMessageY(activation.fromOrder) - 8
    const bottom = sequenceMessageY(activation.toOrder) + 8
    return {
      id: activation.id,
      x: centerX - SEQUENCE_CANVAS.activationHalfWidth,
      y,
      width: SEQUENCE_CANVAS.activationHalfWidth * 2,
      height: Math.max(28, bottom - y),
    }
  })

  const sceneFragments: SceneFragment[] = fragments.map((fragment) => {
    const span =
      fragment.participantIds.length > 0 ? fragment.participantIds : participants.map((p) => p.id)
    const xs = span.map((id) => centerXOf(id)).filter((x): x is number => x !== null)
    const minX = xs.length > 0 ? Math.min(...xs) - SEQUENCE_CANVAS.fragmentPadX : 40
    const maxX = xs.length > 0 ? Math.max(...xs) + SEQUENCE_CANVAS.fragmentPadX : 300
    const y = sequenceMessageY(fragment.fromOrder) - SEQUENCE_CANVAS.fragmentTabHeight
    const bottom = sequenceMessageY(fragment.toOrder) + SEQUENCE_CANVAS.fragmentBottomPad
    return {
      id: fragment.id,
      x: minX,
      y,
      width: maxX - minX,
      height: Math.max(64, bottom - y),
      label: fragmentLabel(fragment.type, fragment.condition),
    }
  })

  const bounds: Box = {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  }
  const extend = (minX: number, minY: number, maxX: number, maxY: number): void => {
    bounds.minX = Math.min(bounds.minX, minX)
    bounds.minY = Math.min(bounds.minY, minY)
    bounds.maxX = Math.max(bounds.maxX, maxX)
    bounds.maxY = Math.max(bounds.maxY, maxY)
  }

  // 参与者：头盒 + 名称文字（渲染在盒下方 baseline = height + 2）
  for (const participant of sceneParticipants) {
    extend(
      participant.x,
      participant.y,
      participant.x + participant.width,
      participant.y + participant.height + SEQUENCE_CANVAS.nameTextDescent,
    )
  }
  // 生命线（有消息时才延伸，空图不留长线）
  if (participants.length > 0 && maxOrder >= 0) {
    const lifelineBottom = sequenceMessageY(maxOrder) + SEQUENCE_CANVAS.lifelineTail
    for (const participant of sceneParticipants) {
      extend(participant.centerX, SEQUENCE_CANVAS.headerBottom, participant.centerX, lifelineBottom)
    }
  }
  // 消息：线 + 上方标签；自消息回环 + 右侧标签
  for (const message of messages) {
    const y = sequenceMessageY(message.order)
    const labelWidth = measureTextWidth(message.label, TEXT_TOKENS.node)
    const sourceCenter = centerXOf(message.sourceParticipantId)
    const targetCenter = centerXOf(message.targetParticipantId)
    if (message.kind === 'self-message' || sourceCenter === null || targetCenter === null) {
      const cx = sourceCenter ?? 0
      extend(
        cx - SEQUENCE_CANVAS.selfMessageBack,
        y,
        cx + SEQUENCE_CANVAS.selfMessageLabelDx + labelWidth,
        y + SEQUENCE_CANVAS.selfMessageDown,
      )
    } else {
      const left = Math.min(sourceCenter, targetCenter)
      const right = Math.max(sourceCenter, targetCenter)
      const labelLeft = (left + right) / 2 - labelWidth / 2
      const labelRight = (left + right) / 2 + labelWidth / 2
      extend(
        Math.min(left, labelLeft),
        y - SEQUENCE_CANVAS.messageLabelAscent,
        Math.max(right, labelRight),
        y,
      )
    }
  }
  // 激活与片段
  for (const activation of sceneActivations) {
    extend(
      activation.x,
      activation.y,
      activation.x + activation.width,
      activation.y + activation.height,
    )
  }
  for (const fragment of sceneFragments) {
    extend(fragment.x, fragment.y, fragment.x + fragment.width, fragment.y + fragment.height)
  }

  if (!Number.isFinite(bounds.minX)) {
    return {
      participants: sceneParticipants,
      activations: sceneActivations,
      fragments: sceneFragments,
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    }
  }
  return {
    participants: sceneParticipants,
    activations: sceneActivations,
    fragments: sceneFragments,
    bounds,
  }
}
