/**
 * T16 / A24–A26 / D17–D18 回归：产品壳。
 * - 首页（Landing）九类真实入口、无工程措辞（RC/Staging/内部验收/API 端点）；
 * - 手绘图种不暴露源码面板、无假生成按钮；
 * - 生成型页面源码面板保留；
 * - 390/768/1366/1920 无横向溢出。
 */
import { expect, test } from './fixtures'

test('首页列出全部 9 类图种入口且无假能力', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await expect(page.locator('#modules')).toBeVisible()

  const links = await page
    .locator('.modules__item-link')
    .evaluateAll((nodes) => nodes.map((node) => (node as HTMLAnchorElement).href))
  expect(links.length).toBe(9)
  const hrefs = links.join(' ')
  expect(hrefs).toContain('sql-to-er-diagram')
  expect(hrefs).toContain('diagram/uml-class')
  expect(hrefs).toContain('diagram/uml-sequence')
  expect(hrefs).toContain('diagram/flowchart')
  expect(hrefs).toContain('diagram/uml-use-case')
  expect(hrefs).toContain('diagram/uml-activity')
  expect(hrefs).toContain('diagram/dfd')
  expect(hrefs).toContain('diagram/architecture')
  expect(hrefs).toContain('diagram/functional-module')
})

test('首页无工程阶段措辞（RC/内部/Staging/健康端点/技术栈）', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await page.waitForTimeout(400)
  const body = await page.evaluate(() => document.body.innerText)
  // 注意：不用裸 'RC'（SQL 示例的 VARCHAR 会误命中），检查完整词组
  expect(body).not.toContain('Release Candidate')
  expect(body).not.toContain('即将公开测试')
  expect(body).not.toContain('Staging')
  expect(body).not.toContain('内部验收')
  expect(body).not.toContain('Internal access')
  expect(body).not.toContain('/health')
  expect(body).not.toContain('monorepo')
  expect(body).not.toContain('prisma')
  expect(body).not.toContain('express')
})

test('手绘图种（用例图）无源码面板、无假生成按钮', async ({ page }) => {
  await page.goto('/editor/diagram/uml-use-case')
  await page.getByRole('button', { name: '示例文档', exact: true }).waitFor()
  await expect(page.locator('textarea')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /生成/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '示例文档', exact: true })).toBeEnabled()
})

test('生成型图种（类图）保留源码面板与生成按钮', async ({ page }) => {
  await page.goto('/editor/diagram/uml-class')
  await page.locator('textarea').waitFor()
  await expect(page.getByRole('button', { name: /生成/ })).toBeVisible()
})

test.describe('响应式：四档视口无横向溢出', () => {
  const viewports: Array<[number, number]> = [
    [390, 844],
    [768, 1024],
    [1366, 768],
    [1920, 1080],
  ]

  for (const slug of ['diagram/uml-sequence', 'diagram/uml-class', 'sql-to-er-diagram']) {
    for (const [width, height] of viewports) {
      test(`${slug} @ ${width}x${height} 无页面溢出`, async ({ page }) => {
        test.setTimeout(60_000)
        await page.setViewportSize({ width, height })
        await page.goto(`/editor/${slug}`, { waitUntil: 'domcontentloaded' })
        // 移动端源码面板默认收起（按钮不可见），以画布工具栏按钮为就绪信号
        await page.getByRole('button').first().waitFor({ timeout: 30_000 })
        await page.waitForTimeout(500)
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        )
        expect(overflow).toBeLessThanOrEqual(1)
      })
    }
  }

  test('首页 @ 390x844 无页面溢出', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('http://localhost:5173/')
    await page.waitForTimeout(500)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
})
