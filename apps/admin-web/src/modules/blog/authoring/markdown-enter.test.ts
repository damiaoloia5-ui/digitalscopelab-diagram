import { describe, expect, it } from 'vitest'

import { buildEnterPatch } from './markdown-enter'

/** 求光标 offset：title 中第一个 § 处 */
function at(text: string): number {
  return text.indexOf('§')
}

function applyRaw(text: string): { handled: boolean; text: string; cursor: number } {
  const offset = at(text)
  if (offset < 0) throw new Error('测试文本缺少 § 光标标记')
  const source = text.slice(0, offset) + text.slice(offset + 1)
  const patch = buildEnterPatch({ text: source, from: offset, to: offset })
  if (patch === null) return { handled: false, text: source, cursor: offset }
  const next = source.slice(0, patch.from) + patch.insert + source.slice(patch.to)
  return { handled: true, text: next, cursor: patch.nextFrom }
}

/** 断言已处理并返回结果（未处理时本条测试失败） */
function apply(text: string): { text: string; cursor: number } {
  const result = applyRaw(text)
  expect(result.handled).toBe(true)
  return { text: result.text, cursor: result.cursor }
}

describe('buildEnterPatch（智能续行 / Audit #6）', () => {
  it('无序列表行末回车 → 新行带相同前缀', () => {
    const result = apply('- 第一项§')
    expect(result).toEqual({ text: '- 第一项\n- ', cursor: '- 第一项\n- '.length })
    expect(apply('* 项目§').text).toBe('* 项目\n* ')
    expect(apply('+ 项目§').text).toBe('+ 项目\n+ ')
  })

  it('有序列表序号 +1；任务列表恒为未完成', () => {
    expect(apply('1. 第一步§').text).toBe('1. 第一步\n2. ')
    expect(apply('9. 第九步§').text).toBe('9. 第九步\n10. ')
    expect(apply('- [x] 已完成项§').text).toBe('- [x] 已完成项\n- [ ] ')
    expect(apply('- [ ] 未完成项§').text).toBe('- [ ] 未完成项\n- [ ] ')
  })

  it('引用行回车续 `>`；无空格引用续无空格', () => {
    expect(apply('> 引用内容§').text).toBe('> 引用内容\n> ')
    expect(apply('>引用内容§').text).toBe('>引用内容\n>')
  })

  it('缩进保留（嵌套列表）', () => {
    expect(apply('  - 嵌套项§').text).toBe('  - 嵌套项\n  - ')
    expect(apply('    1. 有序§').text).toBe('    1. 有序\n    2. ')
  })

  it('行中回车（光标在内容中间）→ 拆行并续前缀', () => {
    const result = apply('- 第一§项')
    expect(result).toEqual({ text: '- 第一\n- 项', cursor: '- 第一\n- '.length })
  })

  it('空前缀行回车 → 删除前缀退出续行（不插入新前缀）', () => {
    const emptyBullet = apply('- §')
    expect(emptyBullet).toEqual({ text: '', cursor: 0 })
    expect(apply('1. §').text).toBe('')
    expect(apply('> §').text).toBe('')
    expect(apply('- [ ] §').text).toBe('')
    expect(apply('  - §').text).toBe('  ') // 缩进保留，标记删除
  })

  it('光标在标记内部 → 默认行为（null）', () => {
    // 光标位于标记前（前缀未完整输入 / 尚在标记内部）
    expect(buildEnterPatch({ text: '§- item', from: 0, to: 0 })).toBeNull()
    expect(buildEnterPatch({ text: '§1. item', from: 0, to: 0 })).toBeNull()
    expect(buildEnterPatch({ text: '-§ item', from: 1, to: 1 })).toBeNull()
  })

  it('普通行 / 有选区 / 普通文本行中 → null 走默认', () => {
    expect(buildEnterPatch({ text: '普通段落§', from: 4, to: 4 })).toBeNull()
    expect(buildEnterPatch({ text: '- 选区§内容', from: 2, to: 4 })).toBeNull()
    expect(buildEnterPatch({ text: '# 标题§', from: 4, to: 4 })).toBeNull() // 标题不续行
  })

  it('```lang 行末回车 → 自动闭合围栏，光标在中间行', () => {
    const result = apply('```ts§')
    expect(result).toEqual({ text: '```ts\n\n```', cursor: 6 })
    expect(apply('```§').text).toBe('```\n\n```')
  })

  it('已有未闭合围栏时（奇数条围栏在前）→ 不补全；闭合围栏行不补全', () => {
    // 前面已有 1 条围栏（未闭合）→ 当前行视为闭合围栏 → null
    expect(buildEnterPatch({ text: '```ts\ncode§', from: 9, to: 9 })).toBeNull() // 代码内容行
    expect(applyRaw('```ts\nconst a = 1\n```§').handled).toBe(false)
  })

  it('已闭合围栏后再开新围栏 → 仍自动补全', () => {
    const doc = '```ts\nconst a = 1\n```\n\n```py'
    const offset = doc.length
    const patch = buildEnterPatch({ text: doc, from: offset, to: offset })
    expect(patch).not.toBeNull()
    const next = doc.slice(0, patch!.from) + patch!.insert + doc.slice(patch!.to)
    expect(next.endsWith('```py\n\n```')).toBe(true)
    expect(patch!.nextFrom).toBe(offset + 1)
  })
})
