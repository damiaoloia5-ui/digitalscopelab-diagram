import type {
  GraphDocumentV2,
  SequenceDocumentV2,
  SequenceParticipant,
} from '@digitalscopelab/diagram-core'
import { graphSemanticOf, isSequenceDocument } from '@digitalscopelab/diagram-core'

import { CONTAINER_KINDS, measureGraphElement } from './graph-measure'
import { measureTextWidth } from '@/geometry/text-measure'
import { TEXT_TOKENS } from '@/render/font-tokens'

/**
 * 统一图形布局接口（F2 / ADR-015）：
 * - 类图 / 流程图：ELK 分层（类图把 继承/实现 反向后分层，父类在上）；
 * - 时序图：专用算法（参与者按首次出现排列 X，消息按 order 排 Y）——不适用通用分层。
 * 返回元素位置（与 views.relational.positions 同构），供 applyLayoutCommand 写回。
 */

export interface GraphLayoutResult {
  positions: Record<string, { x: number; y: number }>
}

const NODE_SPACING = 60
const BETWEEN_LAYER_SPACING = 90
const EDGE_SPACING = 36
const PADDING = 40

export async function computeGraphLayout(
  document: GraphDocumentV2 | SequenceDocumentV2,
): Promise<GraphLayoutResult> {
  if (isSequenceDocument(document)) return layoutSequenceDocument(document)
  const semantic = graphSemanticOf(document)
  if (semantic.elements.length === 0) return { positions: {} }
  // T14/D13：功能结构 = 层级分解树（父对子树居中、同层对齐），不用通用有向图
  if (document.type === 'FUNCTIONAL_MODULE') return layoutFunctionalTree(document)
  return layoutLayered(document)
}

/* ---------------- 功能结构树（T14 / D13 / A22） ---------------- */

const TREE_NODE_GAP = 48
const TREE_LEVEL_GAP = 88

/**
 * 层级树布局：子树宽度自底向上、坐标自顶向下。
 * - 父节点对子树整体居中（≤布局精度）；同层严格对齐；
 * - 多根形成森林（根间水平排开）；多父节点保持首个父级（DAG 不在本策略范围）；
 * - contains 连线由正交路由渲染（母线效果由居中+对齐自然产生）；
 * - LR 方向 = TB 结果的坐标旋转（保留用户显式选择）。
 */
function layoutFunctionalTree(document: GraphDocumentV2): GraphLayoutResult {
  const semantic = graphSemanticOf(document)
  const elementById = new Map(semantic.elements.map((element) => [element.id, element]))
  const sizeOf = (id: string) => {
    const element = elementById.get(id)
    if (element === undefined) return { width: 0, height: 0 }
    return measureGraphElement(document.type, element)
  }

  const parentOf = new Map<string, string>()
  const childIds = new Set<string>()
  for (const connection of semantic.connections) {
    if (connection.kind !== 'contains') continue
    if (
      !elementById.has(connection.sourceElementId) ||
      !elementById.has(connection.targetElementId)
    ) {
      continue
    }
    if (parentOf.has(connection.targetElementId)) continue // 多父：保持树性，取首个
    if (connection.sourceElementId === connection.targetElementId) continue // 自环忽略
    parentOf.set(connection.targetElementId, connection.sourceElementId)
    childIds.add(connection.targetElementId)
  }
  const childrenOf = new Map<string, string[]>()
  for (const [child, parent] of parentOf) {
    childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child])
  }

  // 防御：contains 环的成员不进入树（保持有限计算）
  const inCycle = new Set<string>()
  for (const start of parentOf.keys()) {
    const seen = new Set<string>()
    let cursor: string | undefined = start
    while (cursor !== undefined && parentOf.has(cursor)) {
      if (seen.has(cursor)) {
        inCycle.add(cursor)
        break
      }
      seen.add(cursor)
      cursor = parentOf.get(cursor)
    }
  }

  const roots = semantic.elements
    .filter((element) => !parentOf.has(element.id) && !inCycle.has(element.id))
    .map((element) => element.id)

  const subtreeWidth = new Map<string, number>()
  const widthOf = (id: string): number => {
    const cached = subtreeWidth.get(id)
    if (cached !== undefined) return cached
    const children = (childrenOf.get(id) ?? []).filter((child) => !inCycle.has(child))
    let width: number
    if (children.length === 0) {
      width = sizeOf(id).width
    } else {
      const childrenBlock =
        children.reduce((sum, child) => sum + widthOf(child), 0) +
        (children.length - 1) * TREE_NODE_GAP
      width = Math.max(sizeOf(id).width, childrenBlock)
    }
    subtreeWidth.set(id, width)
    return width
  }

  const positions: Record<string, { x: number; y: number }> = {}
  const place = (id: string, left: number, level: number): void => {
    const size = sizeOf(id)
    const width = subtreeWidth.get(id) ?? size.width
    positions[id] = { x: left + (width - size.width) / 2, y: PADDING + level * TREE_LEVEL_GAP }
    const children = (childrenOf.get(id) ?? []).filter((child) => !inCycle.has(child))
    if (children.length === 0) return
    const childrenBlock =
      children.reduce((sum, child) => sum + (subtreeWidth.get(child) ?? sizeOf(child).width), 0) +
      (children.length - 1) * TREE_NODE_GAP
    let cursor = left + (width - childrenBlock) / 2
    for (const child of children) {
      place(child, cursor, level + 1)
      cursor += (subtreeWidth.get(child) ?? sizeOf(child).width) + TREE_NODE_GAP
    }
  }

  // 环成员无根可挂：置于森林末尾独立摆放（诊断由校验层报告）
  const rootsWithOrphans = [...roots]
  for (const orphan of inCycle) {
    if (!rootsWithOrphans.includes(orphan)) rootsWithOrphans.push(orphan)
  }

  let cursorX = PADDING
  for (const root of rootsWithOrphans) {
    widthOf(root) // 自底向上先填充子树宽度（place 依赖）
    place(root, cursorX, 0)
    cursorX += (subtreeWidth.get(root) ?? sizeOf(root).width) + TREE_NODE_GAP
  }

  if (document.settings.direction === 'LR') {
    // 旋转：TB → LR（x/y 互换，重新垫 PADDING）
    for (const id of Object.keys(positions)) {
      const position = positions[id]!
      positions[id] = { x: position.y, y: position.x }
    }
  }
  return { positions }
}

async function layoutLayered(document: GraphDocumentV2): Promise<GraphLayoutResult> {
  const semantic = graphSemanticOf(document)
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js')
  // 分图种间距：DFD 元素大（过程圆/存储双线）且标签多，需要更大呼吸空间
  const typeSpacing =
    document.type === 'DFD'
      ? { nodeNode: 110, betweenLayers: 150 }
      : document.type === 'ARCHITECTURE'
        ? { nodeNode: 70, betweenLayers: 120 }
        : { nodeNode: NODE_SPACING, betweenLayers: BETWEEN_LAYER_SPACING }

  const elk = new ELK({
    defaultLayoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': document.settings.direction === 'LR' ? 'RIGHT' : 'DOWN',
      'elk.spacing.nodeNode': String(typeSpacing.nodeNode),
      'elk.spacing.edgeEdge': `[${EDGE_SPACING}]`,
      'elk.spacing.edgeNode': `[${EDGE_SPACING}]`,
      'elk.layered.spacing.nodeNodeBetweenLayers': String(typeSpacing.betweenLayers),
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    },
  })

  const sizeOfElement = (element: (typeof semantic.elements)[number]) => {
    const size = measureGraphElement(document.type, element)
    return { width: size.width, height: size.height }
  }

  // T13/T15（D12/D14）：泳道 lane 与架构 group 作为真实复合父节点进入 ELK，
  // 成员在容器内布局（不再事后包络/取模折叠 → 泳道互不覆盖、组内不重叠）
  const compound = compoundMembersOf(document, semantic)
  const elementById = new Map(semantic.elements.map((element) => [element.id, element]))
  const containerChildren = new Set<string>()
  for (const members of compound.values()) {
    for (const memberId of members) containerChildren.add(memberId)
  }

  const children: Array<Record<string, unknown>> = []
  for (const element of semantic.elements) {
    if (CONTAINER_KINDS.has(element.kind)) {
      if (!compound.has(element.id)) continue // boundary 等仍走包络
      children.push({
        id: element.id,
        ...sizeOfElement(element),
        layoutOptions: {
          'elk.padding': `[${CONTAINER_LABEL},${CONTAINER_PADDING},${CONTAINER_PADDING},${CONTAINER_PADDING}]`,
        },
        children: (compound.get(element.id) ?? []).map((memberId) => {
          const member = elementById.get(memberId)
          if (member === undefined) return null
          return { id: memberId, ...sizeOfElement(member) }
        }),
      })
      continue
    }
    if (containerChildren.has(element.id)) continue // 已作为复合子节点
    children.push({ id: element.id, ...sizeOfElement(element) })
  }

  const graph = {
    id: 'root',
    layoutOptions: { 'elk.padding': `[${PADDING},${PADDING},${PADDING},${PADDING}]` },
    children,
    edges: semantic.connections.map((connection, index) => {
      const isHierarchy =
        document.type === 'UML_CLASS' &&
        (connection.kind === 'inheritance' || connection.kind === 'realization')
      // 层级边反向（父在上、子在下）；其余按语义方向
      return isHierarchy
        ? {
            id: connection.id || `edge-${index}`,
            sources: [connection.targetElementId],
            targets: [connection.sourceElementId],
          }
        : {
            id: connection.id || `edge-${index}`,
            sources: [connection.sourceElementId],
            targets: [connection.targetElementId],
          }
    }),
  }

  const result = await elk.layout(graph as unknown as Parameters<typeof elk.layout>[0])
  const positions: Record<string, { x: number; y: number }> = {}
  // 复合输出展平：子节点坐标是父坐标系相对值，逐层累加为绝对坐标
  const flatten = (
    nodes: Array<{ id: string; x?: number; y?: number; children?: unknown[] }> | undefined,
    offsetX: number,
    offsetY: number,
  ): void => {
    for (const child of nodes ?? []) {
      if (child.x === undefined || child.y === undefined) continue
      const absoluteX = child.x + offsetX
      const absoluteY = child.y + offsetY
      positions[child.id] = { x: absoluteX, y: absoluteY }
      flatten(
        child.children as Array<{ id: string; x?: number; y?: number; children?: unknown[] }>,
        absoluteX,
        absoluteY,
      )
    }
  }
  flatten(result.children, 0, 0)

  // 容器包络：boundary=全部用例（lane/group 已由复合布局定位，包络对齐成员）
  applyContainerEnvelopes(document, semantic, positions)
  return { positions }
}

/** 复合容器成员表：UML_ACTIVITY lane（laneId）与 ARCHITECTURE group（groupId） */
function compoundMembersOf(
  document: GraphDocumentV2,
  semantic: ReturnType<typeof graphSemanticOf>,
): Map<string, string[]> {
  const result = new Map<string, string[]>()
  if (document.type !== 'UML_ACTIVITY' && document.type !== 'ARCHITECTURE') return result
  for (const container of semantic.elements) {
    const byLane = container.kind === 'lane' && document.type === 'UML_ACTIVITY'
    const byGroup = container.kind === 'group' && document.type === 'ARCHITECTURE'
    if (!byLane && !byGroup) continue
    const members = semantic.elements
      .filter((element) => {
        if (CONTAINER_KINDS.has(element.kind)) return false
        if (byLane) return element.data.laneId === container.id
        return element.data.groupId === container.id
      })
      .map((element) => element.id)
    result.set(container.id, members)
  }
  return result
}

const CONTAINER_PADDING = 28
const CONTAINER_LABEL = 30

function applyContainerEnvelopes(
  document: GraphDocumentV2,
  semantic: ReturnType<typeof graphSemanticOf>,
  positions: Record<string, { x: number; y: number }>,
): void {
  const elementById = new Map(semantic.elements.map((element) => [element.id, element]))
  for (const container of semantic.elements) {
    if (!CONTAINER_KINDS.has(container.kind)) continue
    const memberIds = semantic.elements
      .filter((element) => {
        if (CONTAINER_KINDS.has(element.kind)) return false
        if (container.kind === 'system-boundary') return element.kind === 'use-case'
        if (container.kind === 'lane') return element.data.laneId === container.id
        if (container.kind === 'group') return element.data.groupId === container.id
        return false
      })
      .map((element) => element.id)

    if (memberIds.length === 0) {
      positions[container.id] = { x: PADDING, y: PADDING }
      continue
    }
    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const memberId of memberIds) {
      const member = elementById.get(memberId)
      const position = positions[memberId]
      if (member === undefined || position === undefined) continue
      const size = measureGraphElement(document.type, member)
      minX = Math.min(minX, position.x)
      minY = Math.min(minY, position.y)
      maxX = Math.max(maxX, position.x + size.width)
      maxY = Math.max(maxY, position.y + size.height)
    }
    if (!Number.isFinite(minX)) continue
    // 容器位置 = 成员包络左上角；宽高由渲染层按当前成员位置实时计算（拖拽时始终贴合）
    positions[container.id] = {
      x: minX - CONTAINER_PADDING,
      y: minY - CONTAINER_PADDING - CONTAINER_LABEL,
    }
  }
}

/* ---------------- 时序图专用布局 ---------------- */

const SEQUENCE_HEADER_HEIGHT = 150
const MESSAGE_ROW_HEIGHT = 64
const MESSAGE_START_Y = SEQUENCE_HEADER_HEIGHT

export function sequenceMessageY(order: number): number {
  return MESSAGE_START_Y + order * MESSAGE_ROW_HEIGHT
}

/** 时序画布内容总高（fit/导出取景用） */
export function sequenceContentHeight(maxOrder: number): number {
  return sequenceMessageY(maxOrder) + MESSAGE_ROW_HEIGHT
}

export function sequenceParticipantSpacing(): number {
  // T09：间距随测量宽度自适应；此值仅作为通道下界供 UI 参考
  return SEQUENCE_MIN_CHANNEL
}

export function sequenceHeaderHeight(): number {
  return SEQUENCE_HEADER_HEIGHT
}

/* ---------------- 时序图专用布局（C3：SequenceSemanticModel） ---------------- */

/** 相邻参与者之间的最小通道宽（自消息回环 + 基数标签需要空间） */
const SEQUENCE_MIN_CHANNEL = 84

export function layoutSequenceDocument(document: SequenceDocumentV2): GraphLayoutResult {
  const positions: Record<string, { x: number; y: number }> = {}
  const order = sequenceParticipantOrder(document)
  // T09/D06：中心间距由测量宽度驱动（旧实现固定 190，长名称头盒互相重叠）。
  // 相邻规则：下一个盒子在前一个盒子右侧 + 通道宽；不再假设等宽。
  let cursorX = PADDING
  for (const participantId of order) {
    const participant = document.semantic.participants.find((item) => item.id === participantId)
    if (participant === undefined) continue
    const size = measureSequenceParticipantBox(participant)
    positions[participantId] = { x: cursorX, y: PADDING }
    cursorX += size.width + SEQUENCE_MIN_CHANNEL
  }
  return { positions }
}

/** 参与者排布：消息早涉及者靠前，未涉及按声明顺序垫底 */
export function sequenceParticipantOrder(document: SequenceDocumentV2): string[] {
  const byFirstUse = new Map<string, number>()
  const messages = [...document.semantic.messages].sort((a, b) => a.order - b.order)
  messages.forEach((message, index) => {
    if (!byFirstUse.has(message.sourceParticipantId))
      byFirstUse.set(message.sourceParticipantId, index)
    if (!byFirstUse.has(message.targetParticipantId))
      byFirstUse.set(message.targetParticipantId, index)
  })
  const declarationIndex = new Map(
    document.semantic.participants.map((participant, index) => [participant.id, index]),
  )
  const scoreOf = (id: string): number =>
    byFirstUse.get(id) ?? 1_000_000 + (declarationIndex.get(id) ?? 0)
  return document.semantic.participants
    .map((participant) => participant.id)
    .sort((a, b) => scoreOf(a) - scoreOf(b))
}

/** 参与者头盒尺寸（时序专用语义） */
export function measureSequenceParticipantBox(participant: SequenceParticipant): {
  width: number
  height: number
} {
  // 修正（T04/D06）：各行（构造型/名称）用各自渲染 token 分别测量取最大值——
  // 历史实现把两行字符合计，且 CJK 正则误含 ASCII 区间导致英文双计宽。
  const stereotypeWidth =
    participant.stereotype !== undefined && participant.stereotype.length > 0
      ? measureTextWidth(`«${participant.stereotype}»`, TEXT_TOKENS.stereotype)
      : 0
  const nameWidth = measureTextWidth(participant.name, TEXT_TOKENS.nodeTitle)
  const width = Math.max(110, stereotypeWidth, nameWidth) + 24
  return { width, height: participant.kind === 'actor' ? 64 : 52 }
}
