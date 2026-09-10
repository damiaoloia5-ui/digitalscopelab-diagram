// INVESTIGATION ONLY — real UI downloads, re-import, geometry and local navigation.
import { chromium } from '../../../../../.diagram-audit-tools/node_modules/@playwright/test/index.mjs'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
mkdirSync(resolve(here, 'exports'), { recursive: true })
const browser = await chromium.launch({
  headless: true,
  executablePath:
    'C:/Users/Lenovo/AppData/Local/ms-playwright/chromium-1232/chrome-win64/chrome.exe',
})
const context = await browser.newContext({
  viewport: { width: 1366, height: 768 },
  locale: 'zh-CN',
  acceptDownloads: true,
})
await context.route('**/*', (route) =>
  ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
    ? route.continue()
    : route.abort(),
)
const page = await context.newPage()
const result = { exports: [], interactions: [], network: [], errors: [], sequencePerf: [] }
page.on('pageerror', (e) => result.errors.push(e.message))
page.on('requestfailed', (r) =>
  result.network.push({ url: r.url(), error: r.failure()?.errorText }),
)
page.on('response', (r) => {
  if (r.status() >= 400) result.network.push({ url: r.url(), status: r.status() })
})
const save = () =>
  writeFileSync(
    resolve(here, 'export-interaction-results.json'),
    JSON.stringify(result, null, 2) + '\n',
  )
try {
  for (const slug of [
    'sql-to-er-diagram',
    'uml-sequence',
    'uml-class',
    'uml-use-case',
    'uml-activity',
    'flowchart',
    'dfd',
    'architecture',
    'functional-module',
  ]) {
    await page.goto(
      'http://127.0.0.1:5174/editor/' + (slug === 'sql-to-er-diagram' ? slug : 'diagram/' + slug),
    )
    await page.locator('textarea').waitFor()
    if (slug !== 'sql-to-er-diagram') {
      await page.getByRole('button', { name: '示例文档', exact: true }).click()
      await page.waitForFunction(
        () => document.querySelectorAll('.graph-node,.seq-participant').length > 0,
      )
    }
    const entry = { slug, downloads: [] }
    for (const extension of ['SVG', 'PNG', 'JSON']) {
      const button = page.getByRole('button', {
        name: slug === 'sql-to-er-diagram' ? extension : '导出 ' + extension,
        exact: true,
      })
      const d = page.waitForEvent('download')
      const start = Date.now()
      await button.click()
      const download = await d
      const file = resolve(here, 'exports', slug + '.' + extension.toLowerCase())
      await download.saveAs(file)
      const buffer = readFileSync(file)
      const info = {
        extension,
        bytes: buffer.length,
        totalDownloadMs: Date.now() - start,
        file: 'exports/' + slug + '.' + extension.toLowerCase(),
      }
      if (extension === 'PNG') {
        info.width = buffer.readUInt32BE(16)
        info.height = buffer.readUInt32BE(20)
      }
      if (extension === 'SVG') info.viewBox = buffer.toString().match(/viewBox="([^"]+)"/)?.[1]
      if (extension === 'JSON') {
        const doc = JSON.parse(buffer)
        info.type = doc.type
        info.version = doc.version
      }
      entry.downloads.push(info)
    }
    const json = readFileSync(resolve(here, 'exports', slug + '.json'))
    await page
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'audit-roundtrip.json', mimeType: 'application/json', buffer: json })
    entry.reimport = await page.evaluate(() => {
      const stores = [
        ...document.querySelector('#app').__vue_app__.config.globalProperties.$pinia._s,
      ].filter(([, s]) => s.document)
      return stores.map(([id, s]) => ({
        id,
        type: s.document.type,
        version: s.document.version,
        parseError: s.parseError ?? null,
      }))
    })
    result.exports.push(entry)
    save()
  }
  await page.goto('http://127.0.0.1:5174/editor/diagram/functional-module')
  await page.getByRole('button', { name: '示例文档', exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('.graph-node').length > 0)
  async function state() {
    return page.evaluate(() => {
      const s = document
        .querySelector('#app')
        .__vue_app__.config.globalProperties.$pinia._s.get('graph-editor-FUNCTIONAL_MODULE')
      return {
        direction: s.document.settings.direction,
        viewport: JSON.parse(JSON.stringify(s.viewport)),
        positions: JSON.stringify(s.positions),
        nodeCount: s.elements.length,
      }
    })
  }
  const initial = await state()
  await page.getByRole('button', { name: /方向：/ }).click()
  const direction = await state()
  await page.getByRole('button', { name: '自动布局', exact: true }).click()
  await page.waitForTimeout(500)
  const layout = await state()
  await page.getByRole('button', { name: '重置视图', exact: true }).click()
  const reset = await state()
  const canvas = page.locator('.graph-canvas')
  const box = await canvas.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -150)
  await page.waitForTimeout(150)
  const zoom = await state()
  await page.mouse.move(box.x + box.width - 30, box.y + box.height - 40)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 75, box.y + box.height - 65)
  await page.mouse.up()
  const pan = await state()
  await page.getByRole('button', { name: '适应画布', exact: true }).click()
  const fit = await state()
  result.interactions.push({
    slug: 'functional-module',
    initial,
    direction,
    layout,
    reset,
    zoom,
    pan,
    fit,
  })
  await page.goto('http://127.0.0.1:5174/editor/diagram/uml-sequence')
  await page.locator('textarea').waitFor()
  for (const n of [20, 50, 100, 200]) {
    result.sequencePerf.push(
      await page.evaluate(async (n) => {
        const c =
          await import('/editor/@fs/D:/AIProjects/DigitalScopeLab/apps/digitalscopelab-diagram/packages/diagram-core/src/index.ts')
        const { computeGraphLayout } = await import('/editor/src/services/graph-layout.ts')
        const { useSequenceEditorStore } = await import('/editor/src/stores/sequence-editor.ts')
        const { buildExportSvg, computeGraphBounds } =
          await import('/editor/src/services/graph-export.ts')
        const source = Array.from({ length: 6 }, (_, i) => 'participant 服务' + i)
          .concat(
            Array.from(
              { length: n },
              (_, i) => '服务' + (i % 6) + ' -> 服务' + ((i + 1) % 6) + ': 消息' + i,
            ),
          )
          .join('\n')
        const p = performance.now()
        const parsed = c.parseSequenceScript(source)
        const parseMs = performance.now() - p
        let doc = { ...c.sampleSequenceDocument(), semantic: parsed.semantic }
        const l = performance.now()
        const { positions } = await computeGraphLayout(doc)
        const layoutMs = performance.now() - l
        const s = useSequenceEditorStore()
        const r = performance.now()
        s.document = {
          ...doc,
          views: { ...doc.views, relational: { ...doc.views.relational, positions } },
        }
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        const renderMs = performance.now() - r
        const e = performance.now()
        const bounds = computeGraphBounds('UML_SEQUENCE', [], positions, {
          maxY: 150 + (n + 1) * 64 + 60,
        })
        const svg = buildExportSvg(document.querySelector('.seq-canvas'), bounds)
        const exportMs = performance.now() - e
        return {
          n,
          participants: 6,
          parseMs,
          layoutMs,
          renderMs,
          exportSvgMs: exportMs,
          bytes: new TextEncoder().encode(svg).length,
          heapUsed: performance.memory?.usedJSHeapSize ?? null,
          bounds,
        }
      }, n),
    )
    save()
  }
  await page.goto('http://127.0.0.1:5174/editor/diagram/dfd')
  await page.getByRole('button', { name: '示例文档', exact: true }).click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'English', exact: true }).click()
  result.englishDfd = await page.evaluate(() => ({
    text: document.body.innerText,
    lang: document.documentElement.lang,
    selectOptions: [...document.querySelectorAll('option')].map((o) => o.textContent),
    meta: document.head.innerHTML,
  }))
  await page
    .getByRole('button', { name: /过程|Process/, exact: false })
    .first()
    .click()
    .catch(() => {})
  result.englishNewNode = await page.evaluate(() => document.body.innerText)
  await page.goto('http://127.0.0.1:5174/editor/diagram/uml-class')
  await page.getByRole('button', { name: /Sample document|示例文档/, exact: true }).click()
  await page.waitForTimeout(300)
  const before404 = await page.evaluate(() => document.head.innerHTML)
  await page.evaluate(async () => {
    const r = await import('/editor/src/router/index.ts')
    await r.default.push('/audit-missing-page')
  })
  result.notFound = {
    before: before404,
    after: await page.evaluate(() => document.head.innerHTML),
    text: await page.locator('body').innerText(),
  }
} catch (e) {
  result.failure = e.stack
  process.exitCode = 1
} finally {
  save()
  await browser.close()
}
process.stdout.write(
  JSON.stringify(
    {
      exports: result.exports.map((e) => ({ slug: e.slug, downloads: e.downloads })),
      sequencePerf: result.sequencePerf,
      network: result.network,
      errors: result.errors,
      failure: result.failure,
    },
    null,
    2,
  ),
)
