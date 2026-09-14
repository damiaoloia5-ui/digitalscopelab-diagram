/**
 * T17 / A27 回归：Landing SEO 基线（对真实 dev 产物断言）。
 * - 双语 URL：/ 与 /en 均可访问，语言互切；
 * - canonical 自指 diagram.digitalscopelab.com（不再指 apex）；
 * - hreflang zh/en/x-default 双向；
 * - 404：无上一页残留 canonical/OG，且 noindex；
 * - 源 HTML（禁 JS）有独有正文与 H1。
 */
import { expect, test } from './fixtures'

test('双语 URL：/en 英文版可用且语言切换走 URL', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await page.locator('#modules').waitFor()

  // 切到英文（按钮触发路由跳转）
  await page.getByRole('button', { name: 'English' }).click()
  await expect(page).toHaveURL(/\/en$/)
  await expect(page.locator('#modules')).toBeVisible()
  const headingEn = await page.locator('.hero__title').first().innerText()
  expect(headingEn.trim().length).toBeGreaterThan(0)

  // 再切回中文
  await page.getByRole('button', { name: '中文' }).click()
  await expect(page).toHaveURL(/localhost:5173\/?$/)
})

test('canonical 自指 diagram 子域并带 hreflang 双向', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await page.locator('#modules').waitFor()

  const links = await page.evaluate(() =>
    Array.from(document.querySelectorAll('link[rel="canonical"], link[rel="alternate"]')).map(
      (element) => ({
        rel: element.getAttribute('rel'),
        hreflang: element.getAttribute('hreflang'),
        href: element.getAttribute('href'),
      }),
    ),
  )
  const canonical = links.find((link) => link.rel === 'canonical' && link.hreflang === null)
  // dev 环境 siteUrl 是本机 origin（生产为 diagram.digitalscopelab.com，
  // 由静态 index.html 与 config.js 值保证）；关键断言：绝不指向 apex 主站
  expect(canonical?.href).toBeTruthy()
  expect(canonical?.href).not.toMatch(/^https:\/\/digitalscopelab\.com/)
  expect(canonical?.href).toContain('localhost:5173')

  const zh = links.find((link) => link.hreflang === 'zh-CN')
  const en = links.find((link) => link.hreflang === 'en-US')
  const fallback = links.find((link) => link.hreflang === 'x-default')
  expect(zh?.href).toMatch(/localhost:5173\/?$/)
  expect(en?.href).toMatch(/localhost:5173\/en$/)
  expect(fallback).toBeDefined()
})

test('/en 页面 canonical 自指 /en', async ({ page }) => {
  await page.goto('http://localhost:5173/en')
  await page.locator('#modules').waitFor()
  const canonical = await page.evaluate(() =>
    document.querySelector('link[rel="canonical"]:not([hreflang])')?.getAttribute('href'),
  )
  expect(canonical).toMatch(/\/en$/)
})

test('404 页面无残留 meta 且 noindex', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await page.locator('#modules').waitFor()
  await page.goto('http://localhost:5173/this-page-does-not-exist')
  await page.waitForTimeout(400)

  const seo = await page.evaluate(() => ({
    title: document.title,
    canonical:
      document.querySelector('link[rel="canonical"]:not([hreflang])')?.getAttribute('href') ?? null,
    ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute('content') ?? null,
    ogUrl: document.querySelector('meta[property="og:url"]')?.getAttribute('content') ?? null,
    robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null,
    heading: document.querySelector('h1')?.textContent ?? null,
  }))
  expect(seo.title).toContain('404')
  expect(seo.canonical).toBeNull()
  expect(seo.ogTitle).toBeNull()
  expect(seo.ogUrl).toBeNull()
  expect(seo.robots).toContain('noindex')
  expect(seo.heading).toBeTruthy()
})

test('源 HTML（禁 JS）有独有正文与 H1', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('http://localhost:5173/')
  const h1 = await page.locator('h1').first().innerText()
  expect(h1).toContain('DigitalScope Diagram')
  const links = await page.locator('#app a')
  expect(await links.count()).toBeGreaterThanOrEqual(9)
  await context.close()
})

/* ---------------- RC05：定位升级回归（工作台级主 CTA + 多图种 SEO） ---------------- */

test('RC05: Hero 主 CTA 进入工作台，次级查看图表；三步上手 CTA 不再深链 ER', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await page.locator('#modules').waitFor()

  const primary = page.locator('.hero__actions a, .hero__actions button').first()
  const primaryText = (await primary.innerText()).trim()
  expect(primaryText).toContain('工作台')
  const primaryHref = await primary.getAttribute('href')
  expect(primaryHref).not.toBeNull()
  expect(primaryHref).not.toContain('#')

  const secondary = page.locator('.hero__actions a, .hero__actions button').nth(1)
  const secondaryHref = await secondary.getAttribute('href')
  expect(secondaryHref).toContain('#modules')

  const quickstartCta = page.locator('.quickstart__cta a, .quickstart__cta button').first()
  expect((await quickstartCta.innerText()).trim()).toContain('工作台')
  const quickHref = await quickstartCta.getAttribute('href')
  expect(quickHref).not.toContain('sql-to-er-diagram')
})

test('RC05: SPA meta description 表达多图种工作台（SQL→ER 仅为示例能力）', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await page.locator('#modules').waitFor()
  const zhDesc = await page.evaluate(
    () => document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
  )
  expect(zhDesc).toContain('图表工作台')
  expect(zhDesc).toContain('UML')

  await page.goto('http://localhost:5173/en')
  await page.locator('#modules').waitFor()
  const enDesc = await page.evaluate(
    () => document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '',
  )
  expect(enDesc).toContain('workbench')
  expect(enDesc).toContain('UML')
})

test('RC05: 能力卡齐全且 SQL → ER capability 仍存在', async ({ page }) => {
  await page.goto('http://localhost:5173/')
  await page.locator('#modules').waitFor()
  const cards = page.locator('#modules a[class*=item], #modules a[class*=card], #modules a')
  expect(await cards.count()).toBeGreaterThanOrEqual(9)
  const body = await page.locator('#modules').innerText()
  expect(body).toContain('SQL → ER')
})
