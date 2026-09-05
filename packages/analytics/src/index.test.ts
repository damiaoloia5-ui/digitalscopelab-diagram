import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createTracker, type AnalyticsEvent } from './index'

const fetchMockInstances: RequestInit[] = []

function withFetchMock() {
  const calls: Array<{ url: string; body: unknown }> = []
  const beacon = vi.fn()
  vi.stubGlobal(
    'navigator',
    Object.defineProperty({ sendBeacon: beacon }, 'sendBeacon', { writable: true }),
  )
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) })
      fetchMockInstances.push(init)
      return new Response('{}', { status: 200 })
    }),
  )
  return { calls, beacon }
}

function stubBrowserLocation(origin: string): void {
  vi.stubGlobal('window', {
    location: { origin },
    addEventListener: () => undefined,
  })
  vi.stubGlobal('document', {
    addEventListener: () => undefined,
    visibilityState: 'visible',
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  fetchMockInstances.length = 0
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('createTracker', () => {
  it('达到 flushAt 条数立即批量上报', () => {
    stubBrowserLocation('http://localhost:5173')
    const { calls, beacon } = withFetchMock()
    beacon.mockReturnValue(false) // beacon 不可用走 fetch

    const client = createTracker({ flushAt: 2, flushIntervalMs: 60_000 })
    client.track({ type: 'page_view' })
    expect(calls).toHaveLength(0)
    client.track({ type: 'parse_success', props: { entities: 4 } })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('/api/v1/analytics/events')
    const first = calls[0] as { body: { events: Array<{ visitorId?: string }> } }
    expect(first.body.events).toHaveLength(2)
    expect(first.body.events[1]?.visitorId).toBeTruthy()
  })

  it('超时自动上报（flushIntervalMs）', () => {
    stubBrowserLocation('http://localhost:5173')
    const { beacon } = withFetchMock()
    beacon.mockReturnValue(true)

    const client = createTracker({ flushAt: 10, flushIntervalMs: 1000 })
    client.track({ type: 'login_success' })
    expect(beacon).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1100)
    expect(beacon).toHaveBeenCalled()
  })

  it('flush 主动上报剩余缓冲', () => {
    stubBrowserLocation('http://localhost:5173')
    const { beacon } = withFetchMock()
    beacon.mockReturnValue(true)

    const client = createTracker({ flushAt: 50, flushIntervalMs: 60_000 })
    client.track({ type: 'export_png' })
    client.track({ type: 'export_svg' })
    client.flush()
    expect(beacon).toHaveBeenCalledTimes(1)
    const blob = beacon.mock.calls[0]?.[1] as Blob
    expect(blob).toBeDefined()
  })

  it('采集失败完全静默', () => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down')
      }),
    )
    const client = createTracker({ flushAt: 1 })
    expect(() => {
      client.track({ type: 'diagram_generated' } satisfies AnalyticsEvent)
    }).not.toThrow()
  })
})

describe('transport selection (origin-aware)', () => {
  it('同源端点优先 sendBeacon', () => {
    stubBrowserLocation('http://localhost:5173')
    const { beacon } = withFetchMock()
    beacon.mockReturnValue(true)

    const client = createTracker({ endpoint: '/api/v1/analytics/events', flushAt: 1 })
    client.track({ type: 'page_view' })
    expect(beacon).toHaveBeenCalledTimes(1)
  })

  it('跨源端点禁用 beacon，改用 fetch keepalive + credentials include', () => {
    stubBrowserLocation('http://localhost:5173')
    const { calls, beacon } = withFetchMock()
    beacon.mockReturnValue(true)

    const client = createTracker({
      endpoint: 'https://api.example.test/api/v1/analytics/events',
      flushAt: 1,
    })
    client.track({ type: 'page_view' })

    expect(beacon).not.toHaveBeenCalled()
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe('https://api.example.test/api/v1/analytics/events')
    const init = fetchMockInstances[0]
    expect(init?.credentials).toBe('include')
    expect(init?.keepalive).toBe(true)
  })
})
