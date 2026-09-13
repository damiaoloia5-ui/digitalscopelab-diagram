/**
 * A03 本地隔离验收（D16）：
 * 1. dev server 提供的 /config.js 是本地配置，不含生产 API 基址；
 * 2. 页面运行时 publicConfig 不指向生产 API；
 * 3. 全程无生产外联（由 fixtures 的 blockNetwork 保证，出现即失败）；
 * 4. 断网游客仍可打开编辑器并生成示例图。
 */
import { expect, test } from './fixtures'

test('dev /config.js serves local development runtime config', async ({ request }) => {
  const res = await request.get('/editor/config.js')
  expect(res.status()).toBe(200)
  const body = await res.text()
  expect(body).toContain("'development'")
  expect(body).not.toContain('api.digitalscopelab.com')
  expect(body).not.toContain("'production'")
})

test('page publicConfig never points at the production API in dev', async ({ page }) => {
  await page.goto('/editor/diagram/uml-class')
  await page.locator('textarea').waitFor()
  const cfg = await page.evaluate(async (url) => {
    const { publicConfig } = await import(url)
    return { apiBaseUrl: publicConfig.apiBaseUrl, environment: publicConfig.environment }
  }, '/editor/src/config.ts')
  expect(cfg.apiBaseUrl).toBe('')
  expect(cfg.environment).toBe('development')
})

test('guest offline can still open editor and render sample', async ({ page }) => {
  await page.goto('/editor/diagram/uml-class')
  await page.getByRole('button', { name: '示例文档', exact: true }).click()
  await expect(page.locator('.graph-canvas')).toBeVisible()
  await expect(page.locator('.graph-node').first()).toBeVisible()
})
