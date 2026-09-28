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
    // DIAGRAM-ONBOARDING-01：默认以「回访用户」身份进入（首访模板选择器/引导不弹出），
    // 既有用例不受遮罩影响；onboarding 专项用例在页面级 init script 中显式清除标记。
    await context.addInitScript(() => {
      const types = [
        'UML_CLASS',
        'FLOWCHART',
        'UML_SEQUENCE',
        'UML_USE_CASE',
        'UML_ACTIVITY',
        'DFD',
        'ARCHITECTURE',
        'FUNCTIONAL_MODULE',
      ]
      for (const type of types) window.localStorage.setItem(`dsl-diagram-firstrun-${type}`, '1')
      window.localStorage.setItem('dsl-diagram-coach-v1', '1')
    })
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
  // 等内容真实渲染（节点/ER 画布出现）——冷启动时 ELK 首次编译可超过固定等待，
  // 导出/拖动类用例在空文档上执行会得到退化结果
  if (slug === 'sql-to-er-diagram') {
    await page.locator('.er-canvas__svg').waitFor({ timeout: 20_000 })
  } else {
    await page.locator('.graph-node, .seq-participant').first().waitFor({ timeout: 20_000 })
  }
  await page.waitForTimeout(400)
}
