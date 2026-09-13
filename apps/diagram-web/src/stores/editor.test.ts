import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  applyLayoutCommand,
  removeEntitySnapshotCommand,
  type DiagramDocumentV2,
} from '@digitalscopelab/diagram-core'

import { useEditorStore } from './editor'

/**
 * T02 / D02 回归：ER undo/redo 必须把命令栈结果写回 document，
 * 且 semantic 与 views 均可完整恢复（深比较，不只看 stack flags）。
 * 注：每个命令都会 touch metadata.updatedAt，比较时排除该字段。
 */

function snapshot(document: DiagramDocumentV2): string {
  const { metadata: _metadata, ...rest } = document
  return JSON.stringify(rest)
}

const SAMPLE_SQL = `CREATE TABLE users (
  id INT PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE
);
CREATE TABLE orders (
  id INT PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id)
);`

describe('editor store undo/redo 契约（D02）', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  function setup() {
    const store = useEditorStore()
    store.generateFromSql(SAMPLE_SQL)
    expect(store.hasResult).toBe(true)
    return store
  }

  it('notation 切换后 undo 真正恢复文档（R02 语义）', async () => {
    const store = setup()
    const before = snapshot(store.document!)
    store.setNotation('chen')
    expect(store.notation).toBe('chen')
    // setNotation 首次进入 chen 会异步触发一次自动布局（额外一条命令），等待其落定
    await vi.waitFor(() => expect(store.chenLayoutRunning).toBe(false))
    expect(snapshot(store.document!)).not.toBe(before)

    store.undo() // 撤销 chen 自动布局
    store.undo() // 撤销 notation 切换
    expect(store.notation).toBe('relational')
    expect(snapshot(store.document!)).toBe(before)

    store.redo()
    expect(store.notation).toBe('chen')
  })

  it('拖拽移动 undo 恢复原坐标', () => {
    const store = setup()
    const nodeId = store.document!.semantic.entities[0]!.id
    const from = { ...store.document!.views.relational.positions[nodeId]! }

    store.beginDrag(nodeId)
    store.updateDrag(120, 64)
    store.commitDrag()
    expect(store.document!.views.relational.positions[nodeId]).toEqual({
      x: from.x + 120,
      y: from.y + 64,
    })

    store.undo()
    expect(store.document!.views.relational.positions[nodeId]).toEqual(from)
  })

  it('自动布局命令 undo 恢复整个 positions map', () => {
    const store = setup()
    const doc = store.document!
    const original = JSON.parse(JSON.stringify(doc.views.relational.positions)) as Record<
      string,
      { x: number; y: number }
    >
    const allIds = doc.semantic.entities.map((entity) => entity.id)
    const moves = allIds.map((id) => ({
      elementId: id,
      from: original[id]!,
      to: { x: original[id]!.x + 500, y: original[id]!.y + 500 },
    }))

    store.applyCommand(applyLayoutCommand('relational', moves))
    for (const id of allIds) {
      expect(store.document!.views.relational.positions[id]).toEqual({
        x: original[id]!.x + 500,
        y: original[id]!.y + 500,
      })
    }

    store.undo()
    expect(store.document!.views.relational.positions).toEqual(original)
  })

  it('删除实体 undo 完整恢复 semantic（含关系）', () => {
    const store = setup()
    const entityCount = store.document!.semantic.entities.length
    const relationCount = store.document!.semantic.relations.length
    expect(relationCount).toBeGreaterThan(0)

    const doomed = store.document!.semantic.entities.find((entity) => entity.name === 'orders')!
    store.selectNode(doomed.id)
    // 复刻 ErCanvas.deleteSelectedNode 的命令路径
    const relations = store.document!.semantic.relations.filter(
      (relation) => relation.sourceEntityId === doomed.id || relation.targetEntityId === doomed.id,
    )
    store.applyCommand(removeEntitySnapshotCommand(doomed, relations))
    expect(store.document!.semantic.entities.length).toBe(entityCount - 1)
    expect(store.document!.semantic.relations.length).toBe(0)

    store.undo()
    expect(store.document!.semantic.entities.length).toBe(entityCount)
    expect(store.document!.semantic.relations.length).toBe(relationCount)
  })

  it('undo 后选中不存在的实体时清空 selection', () => {
    const store = setup()
    store.selectNode('nonexistent-entity-id')
    // 直接执行一个合法命令再 undo：selection 校验发生在写回之后
    store.setNotation('chen')
    store.selectNode('nonexistent-entity-id')
    store.undo()
    expect(store.selectedNodeId).toBeNull()
  })
})
