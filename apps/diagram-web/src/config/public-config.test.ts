import { afterEach, describe, expect, it } from 'vitest'

import { resolvePublicConfig } from '@digitalscopelab/config'

/**
 * D16 回归：本地 dev runtime 配置（只含 environment）不得把生产 API 带进页面。
 * dev server 由 vite.config.ts 的 localDevRuntimeConfig 中间件提供该 payload。
 */

function setRuntimeConfig(raw: unknown) {
  ;(globalThis as { window?: unknown }).window = { __DIGITALSCOPE_CONFIG__: raw }
}

afterEach(() => {
  delete (globalThis as { window?: unknown }).window
})

describe('resolvePublicConfig 本地/dev 配置优先级', () => {
  it('dev runtime 只声明 environment 时，API 回退同源（空 base）', () => {
    setRuntimeConfig({ environment: 'development' })
    const config = resolvePublicConfig({})
    expect(config.apiBaseUrl).toBe('')
    expect(config.environment).toBe('development')
    expect(config.analyticsEndpoint).toBe('/api/v1/analytics/events')
  })

  it('无 runtime 配置时使用构建期 env（.env 缺省开发路径）', () => {
    setRuntimeConfig(undefined)
    const config = resolvePublicConfig({ VITE_API_BASE_URL: undefined })
    expect(config.apiBaseUrl).toBe('')
  })

  it('生产 artifact 的 runtime 覆盖仍然有效（部署模型 ADR-018 不受影响）', () => {
    setRuntimeConfig({
      environment: 'production',
      apiBaseUrl: 'https://api.digitalscopelab.com',
      siteUrl: 'https://diagram.digitalscopelab.com',
    })
    const config = resolvePublicConfig({ VITE_API_BASE_URL: undefined })
    expect(config.apiBaseUrl).toBe('https://api.digitalscopelab.com')
    expect(config.siteUrl).toBe('https://diagram.digitalscopelab.com')
    expect(config.environment).toBe('production')
  })

  it('siteUrl 尾斜杠被规范化', () => {
    setRuntimeConfig({ environment: 'development', siteUrl: 'http://localhost:5174/' })
    expect(resolvePublicConfig({}).siteUrl).toBe('http://localhost:5174')
  })
})
