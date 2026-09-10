// INVESTIGATION ONLY — real Chromium inspection, no product-source changes.
import { chromium } from '../../../../../.diagram-audit-tools/node_modules/@playwright/test/index.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
mkdirSync(resolve(here, '../screenshots'), { recursive: true })
const browser = await chromium.launch({
  headless: true,
  executablePath:
    'C:/Users/Lenovo/AppData/Local/ms-playwright/chromium-1232/chrome-win64/chrome.exe',
})
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, locale: 'zh-CN' })
await page.route('**/*', (route) =>
  ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
    ? route.continue()
    : route.abort(),
)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const network = []
page.on('response', (r) => {
  if (r.status() >= 400) network.push({ url: r.url(), status: r.status() })
})
const route = process.argv[2] || 'sql-to-er-diagram'
await page.goto('http://127.0.0.1:5174/editor/' + route)
await page.locator('textarea, .graph-canvas').first().waitFor()
await page.waitForTimeout(1500)
const result = await page.evaluate(() => ({
  title: document.title,
  text: document.body.innerText,
  buttons: [...document.querySelectorAll('button')]
    .filter((b) => b.getBoundingClientRect().width > 0)
    .map((b) => ({ text: b.innerText, title: b.title, disabled: b.disabled })),
  svg: [...document.querySelectorAll('svg')].map((s) => ({
    class: s.getAttribute('class'),
    aria: s.getAttribute('aria-label'),
    bbox: s.getBoundingClientRect().toJSON(),
  })),
}))
writeFileSync(
  resolve(here, 'probe-' + route.replaceAll('/', '-') + '.json'),
  JSON.stringify(result, null, 2),
)
await page.screenshot({
  path: resolve(here, '../screenshots/probe-' + route.replaceAll('/', '-') + '.png'),
  fullPage: true,
})
if (route === 'sql-to-er-diagram') {
  await page.locator('.er-canvas__toolbar button').nth(2).click()
  await page.waitForTimeout(1000)
  result.afterChen = await page.evaluate(async () => {
    const m = await import('/editor/src/stores/editor.ts')
    const s = m.useEditorStore()
    return {
      notation: s.notation,
      chenCount: document.querySelectorAll('.chen-shape').length,
      positions: s.document.views.chen.positions,
      viewport: s.view.viewport,
      buttons: [...document.querySelectorAll('.er-canvas__toolbar button')].map((b) => ({
        text: b.textContent,
        title: b.title,
        disabled: b.disabled,
      })),
    }
  })
  await page.screenshot({ path: resolve(here, '../screenshots/chen-click.png'), fullPage: true })
}
result.errors = errors
result.network = network
writeFileSync(
  resolve(here, 'probe-' + route.replaceAll('/', '-') + '.json'),
  JSON.stringify(result, null, 2),
)
process.stdout.write(JSON.stringify(result, null, 2))
await browser.close()
