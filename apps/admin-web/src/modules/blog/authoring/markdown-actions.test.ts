import { describe, expect, it } from 'vitest'

import {
  buildToolbarPatch,
  insertBlock,
  insertLink,
  wrapSelection,
  type ActionTarget,
  type TextPatch,
} from './markdown-actions'

function target(text: string, from: number, to = from): ActionTarget {
  return { text, from, to }
}

function req(patch: TextPatch | null): TextPatch {
  if (patch === null) throw new Error('patch 不应为 null')
  return patch
}

function apply(text: string, patch: TextPatch | null): string {
  const value = req(patch)
  return text.slice(0, value.from) + value.insert + text.slice(value.to)
}

describe('wrapSelection（内联包裹）', () => {
  it('有选区：包裹并保持选中', () => {
    const patch = wrapSelection(target('abc 重点 def', 4, 6), '**', '**', '文本')
    expect(patch).toMatchObject({ from: 4, to: 6, insert: '**重点**', nextFrom: 6, nextTo: 8 })
    expect(apply('abc 重点 def', patch)).toBe('abc **重点** def')
  })

  it('无选区：插占位并选中占位文本', () => {
    const patch = wrapSelection(target('abc', 3), '`', '`', 'code')
    expect(patch).toMatchObject({ from: 3, to: 3, insert: '`code`', nextFrom: 4, nextTo: 8 })
  })

  it('链接：无选区选中 text；有选区选中 url 占位', () => {
    expect(insertLink(target('看', 1))).toMatchObject({
      insert: '[text](url)',
      nextFrom: 2,
      nextTo: 6,
    })
    expect(insertLink(target('看 这里', 2, 4))).toMatchObject({
      insert: '[这里](url)',
      nextFrom: 7,
      nextTo: 10,
    })
  })
})

describe('toggleLinePrefix（行前缀切换）', () => {
  it('空行加 H2；再次点击取消', () => {
    const added = buildToolbarPatch(target('标题行', 0), 'h2')
    expect(added).toMatchObject({ insert: '## 标题行', nextFrom: 3, nextTo: 3 })

    const removed = buildToolbarPatch(target('## 标题行', 0), 'h2')
    expect(removed).toMatchObject({ insert: '标题行' })
  })

  it('H1 改 H2 是替换而非取消', () => {
    const patch = buildToolbarPatch(target('# 一级', 0), 'h2')
    expect(patch?.insert).toBe('## 一级')
  })

  it('列表互转：引用转无序列表；有序转任务', () => {
    expect(buildToolbarPatch(target('> 引用行', 0), 'ul')?.insert).toBe('- 引用行')
    expect(buildToolbarPatch(target('1. 有序', 0), 'task')?.insert).toBe('- [ ] 有序')
  })

  it('保持缩进与多行选区', () => {
    expect(buildToolbarPatch(target('  缩进行', 2), 'ul')?.insert).toBe('  - 缩进行')
    const multi = buildToolbarPatch(target('a\nb\nc', 0, 5), 'ul')
    expect(multi?.insert).toBe('- a\n- b\n- c')
  })
})

describe('insertBlock（块模板）', () => {
  it('空文档直接插入；行中先换行空行；末尾补换行', () => {
    expect(insertBlock(target('', 0), '---', 3, 0)).toMatchObject({
      insert: '---',
      nextFrom: 3,
      nextTo: 3,
    })
    expect(insertBlock(target('正文', 2), '---', 3, 0)?.insert).toBe('\n\n---')
    expect(insertBlock(target('正文X后续', 2), '---', 3, 0)?.insert).toBe('\n\n---\n')
  })

  it('代码块选中语言占位', () => {
    const patch = buildToolbarPatch(target('', 0), 'code-block')
    expect(patch?.insert.startsWith('```ts')).toBe(true)
    expect(patch?.nextFrom).toBe(3)
    expect(patch?.nextTo).toBe(5)
  })

  it('表格/Callout/Math 选中各自占位', () => {
    const table = req(buildToolbarPatch(target('', 0), 'table'))
    expect(apply('', table).slice(table.nextFrom, table.nextTo)).toBe('列一')
    const callout = req(buildToolbarPatch(target('', 0), 'callout'))
    expect(apply('', callout).slice(callout.nextFrom, callout.nextTo)).toBe('标题')
    const math = req(buildToolbarPatch(target('', 0), 'math'))
    expect(apply('', math).slice(math.nextFrom, math.nextTo)).toBe('E = mc^2')
  })
})
