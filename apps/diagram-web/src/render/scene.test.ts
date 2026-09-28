import { describe, expect, it } from 'vitest'

import { parseSequenceScript, type SequenceDocumentV2 } from '@digitalscopelab/diagram-core'

import { layoutSequenceDocument } from '../services/graph-layout'
import { sequenceExportBounds } from '../services/graph-export'
import { SEQUENCE_CANVAS, buildSequenceScene } from './scene'

/**
 * T05 / D04 回归：时序导出取景必须覆盖全部内容几何
 * （此前导出宽度退化为 96px —— 空元素列表 + maxY 的取景根本不读 positions）。
 */

function documentFromSource(source: string): SequenceDocumentV2 {
  const result = parseSequenceScript(source)
  const base: SequenceDocumentV2 = {
    version: 2,
    type: 'UML_SEQUENCE',
    metadata: {
      id: 'test',
      name: 'test',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      source: 'import',
    },
    semantic: result.semantic,
    views: { relational: { positions: {}, viewport: { x: 0, y: 0, zoom: 1 } } },
    settings: { direction: 'LR', snapToGrid: false },
  } as unknown as SequenceDocumentV2
  base.views.relational.positions = layoutSequenceDocument(base).positions
  return base
}

const SAMPLE = `participant 用户
participant 登录页
participant 认证服务
participant 用户库

用户 -> 登录页: 输入账号密码
登录页 -> 认证服务: 校验凭据
认证服务 --> 登录页: 签发会话`

describe('buildSequenceScene 场景 bounds（D04）', () => {
  it('四参与者导出宽度覆盖最右参与者（不再 96px）', () => {
    const document = documentFromSource(SAMPLE)
    const bounds = sequenceExportBounds(document)
    expect(bounds.width).toBeGreaterThan(700)
    const scene = buildSequenceScene(document)
    const rightmost = Math.max(...scene.participants.map((p) => p.x + p.width))
    expect(bounds.minX + bounds.width).toBeGreaterThanOrEqual(rightmost)
  })

  it('场景 bounds 覆盖每个参与者头盒', () => {
    const document = documentFromSource(SAMPLE)
    const scene = buildSequenceScene(document)
    for (const participant of scene.participants) {
      expect(participant.width).toBeGreaterThan(0)
      expect(scene.bounds.minX).toBeLessThanOrEqual(participant.x)
      expect(scene.bounds.maxX).toBeGreaterThanOrEqual(participant.x + participant.width)
    }
  })

  it('长名称参与者扩大 bounds（测量驱动）', () => {
    const short = documentFromSource('participant A\nparticipant B\nA->B: hi')
    const long = documentFromSource(
      'participant A\nparticipant VeryLongParticipantNameThatExceedsDefaultWidth\nA->B: hi',
    )
    const shortScene = buildSequenceScene(short)
    const longScene = buildSequenceScene(long)
    expect(longScene.bounds.maxX).toBeGreaterThan(shortScene.bounds.maxX)
  })

  it('自消息回环纳入 bounds（右伸标签 + 左回折）', () => {
    const document = documentFromSource('participant A\nparticipant B\nA->A: 自检')
    const scene = buildSequenceScene(document)
    const a = scene.participants.find((p) => p.id.includes('A')) ?? scene.participants[0]!
    // 标签在中心右侧 42px 起
    expect(scene.bounds.maxX).toBeGreaterThanOrEqual(a.centerX + 42)
  })

  it('组合片段外扩纳入 bounds', () => {
    const document = documentFromSource(
      'participant A\nparticipant B\nA->B: one\nloop 重试\nA->B: two\nend',
    )
    const scene = buildSequenceScene(document)
    expect(scene.fragments.length).toBe(1)
    const fragment = scene.fragments[0]!
    // 片段水平外扩 70px 可能超过参与者盒
    expect(scene.bounds.minX).toBeLessThanOrEqual(fragment.x)
    expect(scene.bounds.maxX).toBeGreaterThanOrEqual(fragment.x + fragment.width)
  })

  it('负坐标被原样保留（不强制归零）', () => {
    const document = documentFromSource('participant A\nparticipant B\nA->B: hi')
    document.views.relational.positions = {
      [document.semantic.participants[0]!.id]: { x: -300, y: 40 },
      [document.semantic.participants[1]!.id]: { x: 100, y: 40 },
    }
    const scene = buildSequenceScene(document)
    expect(scene.bounds.minX).toBeLessThanOrEqual(-300)
  })

  it('空文档 bounds 为零盒（不抛错）', () => {
    const document = documentFromSource('participant A')
    document.semantic.participants = []
    document.views.relational.positions = {}
    const scene = buildSequenceScene(document)
    expect(scene.bounds).toEqual({ minX: 0, minY: 0, maxX: 0, maxY: 0 })
  })

  it('生命线只延伸到最末消息（画布常数单一来源）', () => {
    const document = documentFromSource('participant A\nparticipant B\nA->B: hi')
    const scene = buildSequenceScene(document)
    const lastOrder = Math.max(...document.semantic.messages.map((m) => m.order))
    const lifelineBottom = 150 + lastOrder * 64 + SEQUENCE_CANVAS.lifelineTail
    expect(scene.bounds.maxY).toBeGreaterThanOrEqual(lifelineBottom)
  })
})

describe('buildSequenceScene 拖动预览（GRAPH-DRAG-EDGE-01 / P-D2）', () => {
  it('preview 位移进入参与者有效 x/centerX，消息几何随之派生', () => {
    const document = documentFromSource(SAMPLE)
    const committed = buildSequenceScene(document)
    const dragged = committed.participants[1]!
    const preview = { participantId: dragged.id, dx: 120 }

    const effective = buildSequenceScene(document, preview)

    const moved = effective.participants.find((p) => p.id === dragged.id)!
    expect(moved.x).toBe(dragged.x + 120)
    expect(moved.centerX).toBe(dragged.centerX + 120)
    // 其余参与者不受影响
    const other = effective.participants.find((p) => p.id === committed.participants[0]!.id)!
    expect(other.x).toBe(committed.participants[0]!.x)
    // 下游几何按有效 centerX 派生（边跟随）：被拖参与者的激活条 x 随移
    const movedActivation = effective.activations.find(
      (a) => a.x >= moved.x && a.x <= moved.x + moved.width,
    )
    const committedActivation = committed.activations.find(
      (a) => a.x >= dragged.x && a.x <= dragged.x + dragged.width,
    )
    if (movedActivation !== undefined && committedActivation !== undefined) {
      expect(movedActivation.x - committedActivation.x).toBeCloseTo(120, 0)
    }
    // 不传 preview = committed 语义（导出路径不受影响）
    expect(buildSequenceScene(document).participants[1]!.x).toBe(dragged.x)
  })
})
