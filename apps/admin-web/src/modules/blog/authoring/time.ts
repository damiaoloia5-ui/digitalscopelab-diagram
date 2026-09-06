/**
 * 写作工作台时间展示（Authoring v1 Phase B）：相对时间与问候语。
 * 纯函数；显示口径为中文（admin 当前唯一界面语言）。
 */

/** 相对时间：3 分钟内「刚刚」，其后分钟/小时/天，超 7 天回退日期 */
export function formatRelativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return '—'
  const diffSeconds = Math.round((now.getTime() - then) / 1000)
  if (diffSeconds < 180) return '刚刚'
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)} 分钟前`
  const diffHours = Math.floor(diffSeconds / 3600)
  if (diffHours < 24) return `${diffHours} 小时前`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays <= 7) return `${diffDays} 天前`
  return new Date(iso).toLocaleDateString('zh-CN')
}

/** 问候语：按本地小时段（5-11 早上 / 11-13 中午 / 13-18 下午 / 其余晚上） */
export function greeting(date: Date = new Date()): string {
  const hour = date.getHours()
  if (hour >= 5 && hour < 11) return '早上好'
  if (hour >= 11 && hour < 13) return '中午好'
  if (hour >= 13 && hour < 18) return '下午好'
  return '晚上好'
}

/** 保存胶囊时间：Saved hh:mm */
export function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** 日期短格式（Recent Published 列表用） */
export function formatShortDate(iso: string | null): string {
  if (iso === null) return '—'
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return '—'
  return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}
