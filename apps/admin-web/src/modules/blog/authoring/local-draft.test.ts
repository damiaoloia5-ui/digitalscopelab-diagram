import { describe, expect, it } from 'vitest'

import type { LocalDraft } from './local-draft'
import { isLocalNewer } from './local-draft'

/** 恢复检测纯函数（IndexedDB 读写为浏览器环境，手动/组件路径验证） */

function draft(overrides: Partial<LocalDraft> = {}): LocalDraft {
  return {
    postId: 'p1',
    title: '标题',
    content: '内容',
    cursorOffset: 12,
    localUpdatedAt: Date.parse('2026-09-06T10:00:00Z'),
    seq: 3,
    ...overrides,
  }
}

describe('isLocalNewer（本地草稿恢复判定）', () => {
  it('无本地记录 → 不恢复', () => {
    expect(isLocalNewer(null, '2026-09-06T09:00:00Z')).toBe(false)
  })

  it('本地更新晚于服务器（超 2s 容差）→ 恢复', () => {
    expect(isLocalNewer(draft(), '2026-09-06T09:59:00Z')).toBe(true)
  })

  it('时钟容差内（≤2s）视为已同步', () => {
    expect(isLocalNewer(draft(), '2026-09-06T10:00:01Z')).toBe(false)
    expect(isLocalNewer(draft(), '2026-09-06T10:00:00Z')).toBe(false)
  })

  it('服务器更新晚于本地 → 不恢复', () => {
    expect(isLocalNewer(draft(), '2026-09-06T11:00:00Z')).toBe(false)
  })

  it('无服务器时间（新建文章首载）→ 恢复', () => {
    expect(isLocalNewer(draft(), null)).toBe(true)
  })
})
