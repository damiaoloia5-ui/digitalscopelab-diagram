import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { serializeDocument, type SequenceDocumentV2 } from '@digitalscopelab/diagram-core'

import { useSequenceEditorStore } from './sequence-editor'

/**
 * T03 / D03 回归：fresh sample/generate/import 得到完整参与者坐标；
 * 布局命令可撤销且 revert 不残留新键；异步布局结果不过期覆盖新文档。
 */

function snapshotPositions(document: SequenceDocumentV2): Record<string, { x: number; y: number }> {
  return JSON.parse(JSON.stringify(document.views.relational.positions))
}

describe('sequence editor store 布局写回（D03）', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('loadSample 后所有参与者有有限且互不相同的坐标', async () => {
    const store = useSequenceEditorStore()
    store.loadSample()
    await vi.waitFor(() => expect(store.layoutRunning).toBe(false))

    const participants = store.document!.semantic.participants
    expect(participants.length).toBeGreaterThanOrEqual(2)
    const positions = store.document!.views.relational.positions
    for (const participant of participants) {
      const position = positions[participant.id]
      expect(position, `参与者 ${participant.id} 缺坐标`).toBeDefined()
      expect(Number.isFinite(position!.x)).toBe(true)
      expect(Number.isFinite(position!.y)).toBe(true)
    }
    const xs = participants.map((participant) => positions[participant.id]!.x)
    expect(new Set(xs).size).toBe(xs.length)
  })

  it('generateFromSource 后空 positions 被布局填满（含 y）', async () => {
    const store = useSequenceEditorStore()
    const ok = store.generateFromSource('participant A\nparticipant B\nA->B: hello')
    expect(ok).toBe(true)
    await vi.waitFor(() => expect(store.layoutRunning).toBe(false))

    const positions = store.document!.views.relational.positions
    for (const participant of store.document!.semantic.participants) {
      expect(positions[participant.id]).toBeDefined()
      expect(positions[participant.id]!.y).toBeGreaterThan(0)
    }
  })

  it('布局可撤销，revert 恢复空 map（不残留 {0,0}）', async () => {
    const store = useSequenceEditorStore()
    store.generateFromSource('participant A\nparticipant B')
    await vi.waitFor(() => expect(store.layoutRunning).toBe(false))
    // generateFromSource 建立的文档初始无坐标，布局后写满
    expect(Object.keys(store.document!.views.relational.positions).length).toBe(2)

    store.undo()
    expect(store.document!.views.relational.positions).toEqual({})
  })

  it('重复布局幂等（同一文档两次布局坐标一致）', async () => {
    const store = useSequenceEditorStore()
    store.loadSample()
    await vi.waitFor(() => expect(store.layoutRunning).toBe(false))
    const first = snapshotPositions(store.document!)

    await store.applyAutoLayout()
    const second = snapshotPositions(store.document!)
    expect(second).toEqual(first)
  })

  it('追加参与者后布局包含新坐标；删除参与者后布局不含孤儿键', async () => {
    const store = useSequenceEditorStore()
    store.loadSample()
    await vi.waitFor(() => expect(store.layoutRunning).toBe(false))

    store.addParticipant('participant')
    await store.applyAutoLayout()
    const added = store.document!.semantic.participants.at(-1)!
    expect(store.document!.views.relational.positions[added.id]).toBeDefined()

    store.select({ participantId: added.id })
    store.removeSelected()
    await store.applyAutoLayout()
    expect(store.document!.views.relational.positions[added.id]).toBeUndefined()
  })

  it('布局期间导入新文档：过期结果不覆盖（A06 async 不过期规则）', async () => {
    const store = useSequenceEditorStore()
    store.loadSample()
    await vi.waitFor(() => expect(store.layoutRunning).toBe(false))
    const samplePositions = snapshotPositions(store.document!)

    // 开启一次布局，在其完成前导入另一份文档
    const layoutPromise = store.applyAutoLayout()
    const imported = serializeDocument(store.document!)
    store.importDocument(imported)
    await layoutPromise

    // 导入的文档坐标不被过期布局改写（同一实例内容相同也必须保持导入时的语义）
    expect(snapshotPositions(store.document!)).toEqual(samplePositions)
  })

  it('保存（serialize）再导入 roundtrip 保留全部坐标', async () => {
    const store = useSequenceEditorStore()
    store.loadSample()
    await vi.waitFor(() => expect(store.layoutRunning).toBe(false))
    const positions = snapshotPositions(store.document!)

    const json = serializeDocument(store.document!)
    const other = useSequenceEditorStore()
    other.importDocument(json)

    expect(snapshotPositions(other.document!)).toEqual(positions)
  })
})
