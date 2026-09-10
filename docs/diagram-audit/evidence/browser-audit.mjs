// INVESTIGATION ONLY. Isolated Chromium context; localhost only; no cloud/API mutations.
import { chromium } from '../../../../../.diagram-audit-tools/node_modules/@playwright/test/index.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const shots = resolve(here, '../screenshots')
mkdirSync(shots, { recursive: true })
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
const errors = []
const network = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('response', (r) => {
  if (r.status() >= 400) network.push({ url: r.url(), status: r.status() })
})
const results = {
  browser: browser.version(),
  viewport: { width: 1366, height: 768 },
  routes: [],
  interactions: {},
  errors,
  network,
}
const save = () =>
  writeFileSync(resolve(here, 'browser-results.json'), JSON.stringify(results, null, 2) + '\n')
async function shot(name) {
  await page.screenshot({ path: resolve(shots, name + '.png'), fullPage: true })
}
async function snapshot() {
  return page.evaluate(() => {
    const rect = (e) => {
      const b = e.getBBox()
      return { x: b.x, y: b.y, width: b.width, height: b.height }
    }
    const screen = (e) => {
      const b = e.getBoundingClientRect()
      return { x: b.x, y: b.y, width: b.width, height: b.height }
    }
    const groups = [
      ...document.querySelectorAll('.graph-node, .seq-participant, .chen-shape, .er-node'),
    ]
    const stores = document.querySelector('#app').__vue_app__?.config.globalProperties.$pinia?._s
    const nodes = groups.map((g) => ({
      id: g.dataset.elementId || g.dataset.participantId || g.dataset.chenId || g.dataset.nodeId,
      bbox: rect(g),
      screen: screen(g),
      transform: g.getAttribute('transform'),
      texts: [...g.querySelectorAll('text')].map((t) => ({
        text: t.textContent.trim(),
        bbox: rect(t),
        screen: screen(t),
        font: getComputedStyle(t).font,
        declaredFont: t.getAttribute('font'),
      })),
      shapes: [...g.querySelectorAll('rect,circle,ellipse,polygon')]
        .filter((e) => !e.classList.contains('export-hide'))
        .map((s) => ({
          tag: s.tagName,
          bbox: rect(s),
          screen: screen(s),
          fill: getComputedStyle(s).fill,
        })),
    }))
    const edges = [...document.querySelectorAll('.graph-edge')].map((g) => {
      const p = g.querySelectorAll('polyline')[1]
      const pts = p ? [...p.points].map((p) => ({ x: p.x, y: p.y })) : []
      return {
        id: g.dataset.connectionId,
        points: pts,
        markerStart: p?.getAttribute('marker-start'),
        markerEnd: p?.getAttribute('marker-end'),
        diagonal: pts.some(
          (p, i) =>
            i > 0 && Math.abs(p.x - pts[i - 1].x) > 0.01 && Math.abs(p.y - pts[i - 1].y) > 0.01,
        ),
        texts: [...g.querySelectorAll('text')].map((t) => ({
          text: t.textContent.trim(),
          bbox: rect(t),
          screen: screen(t),
        })),
      }
    })
    const states = stores
      ? [...stores]
          .filter(([, s]) => s.document)
          .map(([k, s]) => ({ id: k, document: JSON.parse(JSON.stringify(s.document)) }))
      : []
    return {
      title: document.title,
      lang: document.documentElement.lang,
      text: document.body.innerText,
      nodes,
      edges,
      states,
      scrollWidth: document.documentElement.scrollWidth,
      width: innerWidth,
      meta: [
        ...document.head.querySelectorAll('meta,link[rel="canonical"],link[rel="alternate"]'),
      ].map((e) => e.outerHTML),
      buttons: [...document.querySelectorAll('button')]
        .filter((e) => e.getBoundingClientRect().width > 0)
        .map((e) => ({ text: e.innerText, title: e.title, disabled: e.disabled })),
    }
  })
}
try {
  for (const slug of [
    'sql-to-er-diagram',
    'diagram/uml-sequence',
    'diagram/uml-class',
    'diagram/uml-use-case',
    'diagram/uml-activity',
    'diagram/flowchart',
    'diagram/dfd',
    'diagram/architecture',
    'diagram/functional-module',
  ]) {
    await page.goto('http://127.0.0.1:5174/editor/' + slug)
    await page.locator('textarea, .graph-canvas').first().waitFor()
    await page.waitForTimeout(750)
    const emptyState = await snapshot()
    if (slug !== 'sql-to-er-diagram') {
      await page.getByRole('button', { name: '示例文档', exact: true }).click()
      await page.waitForFunction(
        () => document.querySelectorAll('.graph-node, .seq-participant').length > 0,
      )
      await page.waitForTimeout(650)
    }
    const entry = { slug, initialNodeCount: emptyState.nodes.length, ...(await snapshot()) }
    results.routes.push(entry)
    await shot(slug.replaceAll('/', '-'))
    save()
  }
  await page.goto('http://127.0.0.1:5174/editor/sql-to-er-diagram')
  await page.locator('.er-canvas__toolbar').waitFor()
  await page.evaluate(() => {
    window.auditEvents = []
    for (const k of ['pointerdown', 'pointerup', 'click', 'gotpointercapture'])
      document.addEventListener(
        k,
        (e) =>
          window.auditEvents.push({
            type: k,
            tag: e.target.tagName,
            cls: e.target.getAttribute('class'),
            text: e.target.textContent?.trim().slice(0, 35),
          }),
        true,
      )
  })
  await page.locator('.er-canvas__toolbar button').nth(2).click()
  results.interactions.chenMouse = await page.evaluate(async () => {
    const { useEditorStore } = await import('/editor/src/stores/editor.ts')
    const s = useEditorStore()
    return { notation: s.notation, events: window.auditEvents, canUndo: s.canUndo }
  })
  await page.locator('.er-canvas__toolbar button').nth(2).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1000)
  results.interactions.chenKeyboard = await snapshot()
  await shot('chen-keyboard')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'SVG', exact: true }).click()
  const svg = await download
  await svg.saveAs(resolve(here, 'chen-visible-export.svg'))
  results.interactions.chenExport = {
    filename: svg.suggestedFilename(),
    file: 'chen-visible-export.svg',
  }
  results.interactions.chenDrag = await page.evaluate(() => ({
    entityHasStop: true,
    attributeIds: [...document.querySelectorAll('.chen-shape')].map(
      (g) => g.dataset.chenId || null,
    ),
  }))
  const beforeUndo = await page.evaluate(async () => {
    const { useEditorStore } = await import('/editor/src/stores/editor.ts')
    const s = useEditorStore()
    return JSON.stringify(s.document)
  })
  await page.locator('.er-canvas__toolbar button').nth(0).focus()
  await page.keyboard.press('Enter')
  results.interactions.erUndo = await page.evaluate(async (before) => {
    const { useEditorStore } = await import('/editor/src/stores/editor.ts')
    const s = useEditorStore()
    return {
      documentChanged: before !== JSON.stringify(s.document),
      canRedo: s.canRedo,
      canUndo: s.canUndo,
      notation: s.notation,
    }
  }, beforeUndo)
  save()
  for (const width of [1920, 390]) {
    for (const slug of ['sql-to-er-diagram', 'diagram/uml-sequence', 'diagram/functional-module']) {
      await page.setViewportSize({ width: 1366, height: 768 })
      await page.goto('http://127.0.0.1:5174/editor/' + slug)
      await page.locator('textarea,.graph-canvas').first().waitFor({ state: 'attached' })
      if (slug !== 'sql-to-er-diagram')
        await page.getByRole('button', { name: '示例文档', exact: true }).click()
      await page.waitForTimeout(450)
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1080 })
      await page.waitForTimeout(250)
      results.routes.push({ slug, width, ...(await snapshot()) })
      await shot(slug.replaceAll('/', '-') + '-' + width)
    }
  }
  for (const locale of ['zh-CN', 'en-US']) {
    const p = await context.newPage()
    await p.addInitScript((locale) => {
      localStorage.setItem('dsl-landing-locale', locale)
      localStorage.setItem('dsl-diagram-locale', locale)
    }, locale)
    await p.goto('http://127.0.0.1:5173/')
    await p.locator('h1').waitFor()
    results['landing-' + locale] = await p.evaluate(() => ({
      title: document.title,
      lang: document.documentElement.lang,
      text: document.body.innerText,
      links: [...document.querySelectorAll('a')].map((a) => ({ text: a.innerText, href: a.href })),
      head: document.head.innerHTML,
    }))
    await p.screenshot({ path: resolve(shots, 'landing-' + locale + '.png'), fullPage: true })
    await p.close()
  }
} catch (e) {
  results.failure = e.stack
  process.exitCode = 1
} finally {
  save()
  await browser.close()
}
process.stdout.write(
  JSON.stringify(
    {
      routes: results.routes.map((r) => ({
        slug: r.slug,
        width: r.width,
        nodes: r.nodes.length,
        diagonal: r.edges.filter((e) => e.diagonal).length,
      })),
      chenMouse: results.interactions.chenMouse,
      chenKeyboard: results.interactions.chenKeyboard?.states.map((s) => ({
        id: s.id,
        notation: s.document.settings.notation,
      })),
      erUndo: results.interactions.erUndo,
      errors,
      network,
      failure: results.failure,
    },
    null,
    2,
  ) + '\n',
)
