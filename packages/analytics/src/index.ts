/**
 * 轻量事件采集客户端（P11）。
 *
 * 原则：
 * - 只采集产品漏斗事件（见服务端 ANALYTICS_EVENT_TYPES），不含任何敏感信息；
 * - 缓冲批量上报（≤20 条），页面隐藏时用 sendBeacon 兜底；
 * - 采集失败完全静默（统计绝不影响功能）。
 */

export type AnalyticsEventType =
  | 'page_view'
  | 'parse_success'
  | 'parse_failure'
  | 'diagram_created'
  | 'diagram_generated'
  | 'diagram_opened'
  | 'diagram_saved'
  | 'diagram_exported'
  | 'export_png'
  | 'export_svg'
  | 'export_json'
  | 'save_cloud'
  | 'login_success'
  | 'register_success'

export interface AnalyticsEvent {
  type: AnalyticsEventType
  props?: Record<string, string | number | boolean>
}

export interface TrackerConfig {
  /** 上报端点（默认同源 /api/v1/analytics/events；跨源端点自动改用 fetch keepalive） */
  endpoint?: string
  /** 缓冲条数上限（达到即上报） */
  flushAt?: number
  /** 缓冲时长上限（毫秒） */
  flushIntervalMs?: number
}

const VISITOR_KEY = 'dsl-visitor-id'
const MAX_BATCH = 20

function getVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY)
    if (existing !== null && existing.length >= 8) return existing
    const generated = cryptoRandomId()
    localStorage.setItem(VISITOR_KEY, generated)
    return generated
  } catch {
    return 'anonymous'
  }
}

function cryptoRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 24)
  }
  return `v-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
}

export interface AnalyticsTracker {
  track(event: AnalyticsEvent): void
  flush(): void
}

export function createTracker(config: TrackerConfig = {}): AnalyticsTracker {
  const endpoint = config.endpoint ?? '/api/v1/analytics/events'
  const flushAt = Math.min(config.flushAt ?? 8, MAX_BATCH)
  const flushIntervalMs = config.flushIntervalMs ?? 5000

  const buffer: Array<AnalyticsEvent & { visitorId: string }> = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let installed = false

  function isCrossOrigin(target: string): boolean {
    if (target.startsWith('/')) return false
    try {
      return new URL(target).origin !== window.location.origin
    } catch {
      return false
    }
  }

  function send(events: Array<AnalyticsEvent & { visitorId: string }>): void {
    if (events.length === 0) return
    const payload = JSON.stringify({ events })
    const crossOrigin = isCrossOrigin(endpoint)
    try {
      // 同源：sendBeacon（页面卸载也可靠）；跨源：SameSite=Lax Cookie 不随 beacon 携带，
      // 且 beacon 不可声明 credentials —— 统一改用 fetch keepalive + credentials: include
      if (!crossOrigin && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' })
        if (navigator.sendBeacon(endpoint, blob)) return
      }
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: payload,
        credentials: 'include',
        keepalive: true,
      }).catch(() => undefined)
    } catch {
      // 统计失败静默
    }
  }

  function flush(): void {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
    const events = buffer.splice(0, buffer.length)
    send(events)
  }

  function ensureLifecycleHooks(): void {
    if (installed || typeof window === 'undefined') return
    installed = true
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
  }

  function track(event: AnalyticsEvent): void {
    buffer.push({ ...event, visitorId: getVisitorId() })
    ensureLifecycleHooks()
    if (buffer.length >= flushAt) {
      flush()
      return
    }
    if (timer === undefined) {
      timer = setTimeout(flush, flushIntervalMs)
    }
  }

  return { track, flush }
}

/** 应用级单例（各 app 入口先 initTracker 配置端点，之后统一 tracker() 取用） */
let singleton: AnalyticsTracker | undefined

export function initTracker(config: TrackerConfig = {}): AnalyticsTracker {
  singleton = createTracker(config)
  return singleton
}

export function tracker(): AnalyticsTracker {
  singleton ??= createTracker()
  return singleton
}
