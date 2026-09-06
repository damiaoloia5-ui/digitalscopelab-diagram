import { describe, expect, it } from 'vitest'

import { formatClock, formatRelativeTime, formatShortDate, greeting } from './time'

describe('时间展示纯函数', () => {
  it('相对时间分档', () => {
    const now = new Date('2026-09-06T12:00:00')
    expect(formatRelativeTime('2026-09-06T11:59:30', now)).toBe('刚刚')
    expect(formatRelativeTime('2026-09-06T11:30:00', now)).toBe('30 分钟前')
    expect(formatRelativeTime('2026-09-06T08:00:00', now)).toBe('4 小时前')
    expect(formatRelativeTime('2026-09-04T12:00:00', now)).toBe('2 天前')
    expect(formatRelativeTime('2026-08-20T12:00:00', now)).toBe('2026/8/20')
    expect(formatRelativeTime('not-a-date', now)).toBe('—')
  })

  it('问候语与短日期', () => {
    expect(greeting(new Date('2026-09-06T09:00:00'))).toBe('早上好')
    expect(greeting(new Date('2026-09-06T14:00:00'))).toBe('下午好')
    expect(greeting(new Date('2026-09-06T22:00:00'))).toBe('晚上好')
    expect(formatClock(new Date('2026-09-06T09:05:00'))).toBe('09:05')
    expect(formatShortDate('2026-09-06T00:00:00Z')).toBe('09.06')
    expect(formatShortDate(null)).toBe('—')
  })
})
