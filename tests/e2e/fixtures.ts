import { test as base, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

/**
 * 共享 E2E fixtures（T01）。
 *
 * blockNetwork：阻断一切非 localhost 请求（A03 本地隔离验收）。
 * 任何对生产域名的请求（含 config.js 误带生产值、遥测、auth 探测）
 * 都会 abort 并记为失败证据，而不是静默放行。
 */
export const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

export const test = base.extend({
  context: async ({ context }, use) => {
    const violations: string[] = []
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        if (!LOCAL_HOSTS.has(url.hostname)) {
          violations.push(`${route.request().method()} ${url.origin}${url.pathname}`)
          void route.abort()
          return
        }
      }
      void route.continue()
    })
    await use(context)
    // afterEach 时机逐条断言，避免遗漏被 abort 的请求
    expect(violations, `检测到非 localhost 请求:\n${violations.join('\n')}`).toEqual([])
  },
})

export { expect }

/** 打开 /editor/<slug> 并载入示例（ER 页自带示例；手绘图种无源码面板）。 */
export async function openSample(page: Page, slug: string) {
  await page.goto('/editor/' + slug)
  // 生成型有源码面板；手绘型（T16 后无 textarea）等待示例按钮可用
  await page
    .locator('textarea')
    .or(page.getByRole('button', { name: '示例文档', exact: true }))
    .first()
    .waitFor()
  if (slug !== 'sql-to-er-diagram') {
    await page.getByRole('button', { name: '示例文档', exact: true }).click()
  }
  await page.waitForTimeout(600)
}
