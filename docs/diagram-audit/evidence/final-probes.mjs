// INVESTIGATION ONLY. Clarifies isolated layout/DOM behavior; all non-localhost requests blocked.
import { chromium } from '../../../../../.diagram-audit-tools/node_modules/@playwright/test/index.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const browser = await chromium.launch({
  headless: true,
  executablePath:
    'C:/Users/Lenovo/AppData/Local/ms-playwright/chromium-1232/chrome-win64/chrome.exe',
})
const context = await browser.newContext({
  viewport: { width: 1366, height: 768 },
  locale: 'zh-CN',
})
await context.route('**/*', (r) =>
  ['localhost', '127.0.0.1'].includes(new URL(r.request().url()).hostname)
    ? r.continue()
    : r.abort(),
)
const page = await context.newPage()
const out = { investigationOnly: true }
try {
  await page.goto('http://127.0.0.1:5174/editor/sql-to-er-diagram')
  await page.locator('.er-canvas__toolbar').waitFor()
  out.chenDirection = await page.evaluate(async () => {
    const { useEditorStore } = await import('/editor/src/stores/editor.ts')
    const { computeChenLayout } = await import('/editor/src/services/chen-layout.ts')
    const s = useEditorStore()
    const a = structuredClone(JSON.parse(JSON.stringify(s.document)))
    a.settings.chen.direction = 'LR'
    const lr = await computeChenLayout(a)
    a.settings.chen.direction = 'TB'
    const tb = await computeChenLayout(a)
    return { identical: JSON.stringify(lr) === JSON.stringify(tb), lr, tb }
  })
  await page.locator('.er-canvas__toolbar button').nth(2).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(600)
  // Bring the target into the viewport; no semantic or node-position changes.
  await page.evaluate(async () => {
    const { useEditorStore } = await import('/editor/src/stores/editor.ts')
    useEditorStore().document.views.chen.viewport = { x: 200, y: 100, zoom: 0.3 }
  })
  const entity = page.locator('.chen-shape[data-chen-id]').first()
  const box = await entity.boundingBox()
  const before = await entity.locator('g').first().getAttribute('transform')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 35, { steps: 5 })
  await page.mouse.up()
  out.chenDrag = {
    viewportAdjusted: true,
    box,
    before,
    after: await entity.locator('g').first().getAttribute('transform'),
  }
  await page.goto('http://127.0.0.1:5174/editor/diagram/uml-class')
  await page.getByRole('button', { name: '示例文档', exact: true }).click()
  await page.waitForTimeout(800)
  out.classStable = await page.evaluate(async () => {
    const { buildExportSvg, computeGraphBounds } =
      await import('/editor/src/services/graph-export.ts')
    const s = document
      .querySelector('#app')
      .__vue_app__.config.globalProperties.$pinia._s.get('graph-editor-UML_CLASS')
    const bounds = computeGraphBounds('UML_CLASS', s.elements, s.positions, {
      connections: s.connections,
    })
    return {
      bounds,
      svg: buildExportSvg(document.querySelector('.graph-canvas'), bounds),
      font: getComputedStyle(document.querySelector('.graph-node text')).font,
    }
  })
  await page.setContent(out.classStable.svg.replace(/^<\?xml[^>]+>/, ''))
  out.classStable.exportFont = await page
    .locator('text')
    .first()
    .evaluate((n) => getComputedStyle(n).font)
  delete out.classStable.svg
  await page.goto('http://127.0.0.1:5173/')
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await page.waitForTimeout(250)
  out.landingEnglish = await page.evaluate(() => ({
    lang: document.documentElement.lang,
    title: document.title,
    text: document.body.innerText,
    head: document.head.innerHTML,
  }))
  await page.screenshot({ path: resolve(here, '../screenshots/landing-en-US.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  out.landingMobile = await page.evaluate(() => ({
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  await page.screenshot({
    path: resolve(here, '../screenshots/landing-mobile.png'),
    fullPage: true,
  })
  const bench = JSON.parse(readFileSync(resolve(here, '../benchmarks/results.json')))
  out.architectureOverlap = bench.measurements
    .filter((x) => x.type === 'ARCHITECTURE')
    .map((x) => ({ n: x.n, nonContainerOverlaps: x.nodeOverlapPairs }))
} finally {
  writeFileSync(resolve(here, 'final-probes.json'), JSON.stringify(out, null, 2) + '\n')
  await browser.close()
}
process.stdout.write(
  JSON.stringify(
    {
      chenDirectionIdentical: out.chenDirection?.identical,
      chenDrag: out.chenDrag,
      classStable: out.classStable,
      english: out.landingEnglish?.lang,
      mobile: out.landingMobile,
      architecture: out.architectureOverlap,
    },
    null,
    2,
  ),
)
