// INVESTIGATION ONLY — reproducible adversarial fixtures and phase timings.
// Fixtures are injected into isolated browser state to separate layout from rendering.
import { chromium } from '../../../../../.diagram-audit-tools/node_modules/@playwright/test/index.mjs'
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
mkdirSync(resolve(here, '../benchmarks'), { recursive: true })
const browser = await chromium.launch({
  headless: true,
  executablePath:
    'C:/Users/Lenovo/AppData/Local/ms-playwright/chromium-1232/chrome-win64/chrome.exe',
})
const page = await browser.newPage({
  viewport: { width: 1366, height: 768 },
  locale: 'zh-CN',
  acceptDownloads: true,
})
await page.route('**/*', (route) =>
  ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
    ? route.continue()
    : route.abort(),
)
const results = {
  browser: browser.version(),
  investigationOnly: true,
  measurements: [],
  regressions: [],
}
const save = () =>
  writeFileSync(
    resolve(here, '../benchmarks/results.json'),
    JSON.stringify(results, null, 2) + '\n',
  )
try {
  await page.goto('http://127.0.0.1:5174/editor/diagram/uml-sequence')
  await page.getByRole('button', { name: '示例文档', exact: true }).click()
  await page.waitForTimeout(250)
  results.regressions.push(
    await page.evaluate(async () => {
      const { useSequenceEditorStore } = await import('/editor/src/stores/sequence-editor.ts')
      const { computeGraphLayout } = await import('/editor/src/services/graph-layout.ts')
      const s = useSequenceEditorStore()
      const output = await computeGraphLayout(s.document)
      return {
        id: 'SEQ-STATE',
        expected: 4,
        pureLayoutPositions: Object.keys(output.positions).length,
        storePositions: Object.keys(s.positions).length,
        transforms: [...document.querySelectorAll('.seq-participant')].map((n) =>
          n.getAttribute('transform'),
        ),
      }
    }),
  )
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 SVG', exact: true }).click()
  await (await dl).saveAs(resolve(here, 'sequence-export.svg'))
  results.regressions.push(
    await page.evaluate(async () => {
      const { routeGraphEdge, elementRect } =
        await import('/editor/src/services/graph-edge-routing.ts')
      const elements = new Map([
        ['a', { id: 'a', kind: 'process', data: { name: 'A' } }],
        ['b', { id: 'b', kind: 'process', data: { name: 'B' } }],
      ])
      const edge = { id: 'ab', kind: 'flow', sourceElementId: 'a', targetElementId: 'b', data: {} }
      const diagonal = (p) =>
        p.some(
          (v, i) => i && Math.abs(v.x - p[i - 1].x) > 0.01 && Math.abs(v.y - p[i - 1].y) > 0.01,
        )
      const near = routeGraphEdge(
        'FLOWCHART',
        elements,
        { a: { x: 0, y: 0 }, b: { x: 5, y: 200 } },
        edge,
      )
      const lane = routeGraphEdge(
        'FLOWCHART',
        elements,
        { a: { x: 0, y: 0 }, b: { x: 240, y: 200 } },
        edge,
        { parallelIndex: 1 },
      )
      const high = routeGraphEdge(
        'FLOWCHART',
        elements,
        { a: { x: 0, y: 0 }, b: { x: 0, y: 200 } },
        edge,
        { parallelIndex: 10 },
      )
      const rect = elementRect('FLOWCHART', elements.get('a'), { x: 0, y: 0 })
      return {
        id: 'ORTHOGONAL',
        nearAligned: { points: near.points, diagonal: diagonal(near.points) },
        parallel: { points: lane.points, diagonal: diagonal(lane.points) },
        highParallel: {
          points: high.points,
          node: rect,
          sourceEndpointOutside: high.points[0].x > rect.width,
        },
      }
    }),
  )
  // Force valid coordinates only in this context to isolate sizing/font defects.
  const longSource =
    'participant 超长中文参与者名称用于验证头盒的宽度是否能够正确参与布局算法\nparticipant AnotherVeryLongParticipantNameThatMustRemainReadable\nopt 开启一个很长的条件判断用来验证片段标题和消息文本不会重叠\n超长中文参与者名称用于验证头盒的宽度是否能够正确参与布局算法 -> AnotherVeryLongParticipantNameThatMustRemainReadable: This is an intentionally long message label that exceeds participant spacing and must be measured before layout\nend'
  writeFileSync(resolve(here, 'sequence-long.txt'), longSource)
  await page.locator('textarea').fill(longSource)
  await page.getByRole('button', { name: '生成时序图', exact: true }).click()
  results.regressions.push(
    await page.evaluate(async () => {
      const { useSequenceEditorStore } = await import('/editor/src/stores/sequence-editor.ts')
      const { computeGraphLayout } = await import('/editor/src/services/graph-layout.ts')
      const s = useSequenceEditorStore()
      const { positions } = await computeGraphLayout(s.document)
      s.document = {
        ...s.document,
        views: { ...s.document.views, relational: { ...s.document.views.relational, positions } },
      }
      s.fitView()
      await new Promise(requestAnimationFrame)
      const nodes = [...document.querySelectorAll('.seq-participant')].map((g) => ({
        id: g.dataset.participantId,
        rect: g.getBoundingClientRect().toJSON(),
        texts: [...g.querySelectorAll('text')].map((t) => ({
          text: t.textContent.trim(),
          font: getComputedStyle(t).font,
          declared: t.getAttribute('font'),
        })),
      }))
      return {
        id: 'SEQ-SIZE',
        fixture: 'sequence-long.txt',
        injectedPositions: true,
        positions,
        nodes,
        overlap: nodes[0].rect.right > nodes[1].rect.left,
      }
    }),
  )
  await page.screenshot({
    path: resolve(here, '../screenshots/sequence-long-isolated.png'),
    fullPage: true,
  })
  save()
  const routes = {
    UML_CLASS: 'uml-class',
    FLOWCHART: 'flowchart',
    DFD: 'dfd',
    ARCHITECTURE: 'architecture',
    FUNCTIONAL_MODULE: 'functional-module',
    UML_ACTIVITY: 'uml-activity',
    UML_USE_CASE: 'uml-use-case',
  }
  for (const [type, slug] of Object.entries(routes)) {
    await page.goto('http://127.0.0.1:5174/editor/diagram/' + slug)
    await page.locator('textarea').waitFor()
    for (const n of [20, 50, 100, 200]) {
      const value = await page.evaluate(
        async ({ type, n }) => {
          const core =
            await import('/editor/@fs/D:/AIProjects/DigitalScopeLab/apps/digitalscopelab-diagram/packages/diagram-core/src/index.ts')
          const layout = await import('/editor/src/services/graph-layout.ts')
          const routing = await import('/editor/src/services/graph-edge-routing.ts')
          const measure = await import('/editor/src/services/graph-measure.ts')
          const exporting = await import('/editor/src/services/graph-export.ts')
          const { createGraphEditorStore } = await import('/editor/src/stores/graph-editor.ts')
          const store = createGraphEditorStore({ type })()
          const t0 = performance.now()
          let parseMs = null
          let semantic
          if (type === 'UML_CLASS') {
            const source = Array.from(
              { length: n },
              (_, i) =>
                'public class Type' +
                i +
                (i ? ' extends Type' + Math.floor((i - 1) / 2) : '') +
                ' { private String name; public void run() {} }',
            ).join('\n')
            const p = performance.now()
            const parsed = core.parseJavaToClassDiagram(source)
            parseMs = performance.now() - p
            semantic = { kind: 'graph', elements: parsed.elements, connections: parsed.connections }
          } else if (type === 'FLOWCHART') {
            const source = Array.from({ length: n }, (_, i) => 'process n' + i + ' 流程节点' + i)
              .concat(
                Array.from(
                  { length: n - 1 },
                  (_, i) => 'n' + i + ' --> n' + (i + 1) + '[业务数据' + i + ']',
                ),
              )
              .join('\n')
            const p = performance.now()
            const parsed = core.parseFlowchartScript(source)
            parseMs = performance.now() - p
            semantic = { kind: 'graph', elements: parsed.elements, connections: parsed.connections }
          } else {
            const kind = {
              DFD: 'process',
              ARCHITECTURE: 'backend',
              FUNCTIONAL_MODULE: 'module',
              UML_ACTIVITY: 'action',
              UML_USE_CASE: 'use-case',
            }[type]
            const edgeKind = {
              DFD: 'data-flow',
              ARCHITECTURE: 'link',
              FUNCTIONAL_MODULE: 'contains',
              UML_ACTIVITY: 'control-flow',
              UML_USE_CASE: 'include',
            }[type]
            semantic = {
              kind: 'graph',
              elements: Array.from({ length: n }, (_, i) =>
                core.newGraphElement(
                  kind,
                  {
                    name: '节点' + i,
                    number: type === 'DFD' ? String(i) : '',
                    ...(type === 'ARCHITECTURE' ? { groupId: 'group-' + Math.floor(i / 10) } : {}),
                  },
                  'n' + i,
                ),
              ),
              connections: Array.from({ length: n - 1 }, (_, i) =>
                core.newGraphConnection(
                  edgeKind,
                  'n' + Math.floor(i / 2),
                  'n' + (i + 1),
                  { label: '数据' + i },
                  'e' + i,
                ),
              ),
            }
            if (type === 'ARCHITECTURE')
              for (let i = 0; i < Math.ceil(n / 10); i++)
                semantic.elements.push(
                  core.newGraphElement('group', { name: '分组' + i }, 'group-' + i),
                )
          }
          let doc = { ...core.createGraphDocument(type), semantic }
          const layoutMs = []
          let positions
          for (let i = 0; i < 3; i++) {
            const p = performance.now()
            positions = (await layout.computeGraphLayout(doc)).positions
            layoutMs.push(performance.now() - p)
          }
          doc = {
            ...doc,
            views: { ...doc.views, relational: { ...doc.views.relational, positions } },
          }
          const em = new Map(semantic.elements.map((e) => [e.id, e]))
          const p = performance.now()
          const edges = semantic.connections.map((e) =>
            routing.routeGraphEdge(type, em, positions, e),
          )
          const routingMs = performance.now() - p
          const rects = semantic.elements
            .filter((e) => !measure.CONTAINER_KINDS.has(e.kind))
            .map((e) => ({ id: e.id, ...routing.elementRect(type, e, positions[e.id]) }))
          let overlaps = 0
          for (let i = 0; i < rects.length; i++)
            for (let j = i + 1; j < rects.length; j++) {
              const a = rects[i],
                b = rects[j]
              if (
                a.x < b.x + b.width &&
                a.x + a.width > b.x &&
                a.y < b.y + b.height &&
                a.y + a.height > b.y
              )
                overlaps++
            }
          const r = performance.now()
          store.document = doc
          await new Promise(requestAnimationFrame)
          await new Promise(requestAnimationFrame)
          const renderMs = performance.now() - r
          const svg = document.querySelector('.graph-canvas')
          const e = performance.now()
          const bounds = exporting.computeGraphBounds(type, semantic.elements, positions, {
            connections: semantic.connections,
          })
          const text = exporting.buildExportSvg(svg, bounds, 'INVESTIGATION ONLY')
          const exportMs = performance.now() - e
          return {
            type,
            n,
            actualNodes: semantic.elements.length,
            edges: edges.length,
            parseMs,
            layoutMs,
            routingMs,
            renderMs,
            exportSvgMs: exportMs,
            exportBytes: new TextEncoder().encode(text).length,
            heapUsed: performance.memory?.usedJSHeapSize ?? null,
            nodeOverlapPairs: overlaps,
            elapsedMs: performance.now() - t0,
          }
        },
        { type, n },
      )
      results.measurements.push(value)
      save()
    }
    if (type === 'ARCHITECTURE')
      await page.screenshot({
        path: resolve(here, '../screenshots/architecture-stress.png'),
        fullPage: true,
      })
  }
  await page.goto('http://127.0.0.1:5174/editor/sql-to-er-diagram')
  await page.locator('textarea').waitFor()
  for (const n of [20, 50, 100, 200]) {
    const value = await page.evaluate(async (n) => {
      const c =
        await import('/editor/@fs/D:/AIProjects/DigitalScopeLab/apps/digitalscopelab-diagram/packages/diagram-core/src/index.ts')
      const { computeLayout } = await import('/editor/src/services/layout.ts')
      const { computeChenLayout } = await import('/editor/src/services/chen-layout.ts')
      const { buildSvg } = await import('/editor/src/services/export.ts')
      const sql = Array.from(
        { length: n },
        (_, i) =>
          'CREATE TABLE t' +
          i +
          ' (id INT PRIMARY KEY, name VARCHAR(80)' +
          (i ? ', parent_id INT, FOREIGN KEY(parent_id) REFERENCES t' + (i - 1) + '(id)' : '') +
          ');',
      ).join('\n')
      const a = performance.now()
      const model = c.parseSqlToErModel(sql)
      const parseMs = performance.now() - a
      const doc = c.erModelToDocument(model.model)
      const b = performance.now()
      const view = c.projectRelational(doc)
      const positions = await computeLayout(view, 'LR')
      const relationalLayoutMs = performance.now() - b
      for (const node of view.nodes) node.position = positions.positions.get(node.id)
      const d = performance.now()
      const svg = buildSvg(view)
      const exportSvgMs = performance.now() - d
      const e = performance.now()
      const chen = await computeChenLayout(doc)
      const chenLayoutMs = performance.now() - e
      return {
        type: 'ER',
        n,
        parseMs,
        relationalLayoutMs,
        chenLayoutMs,
        chenElements: Object.keys(chen.positions).length,
        exportSvgMs,
        exportBytes: new TextEncoder().encode(svg).length,
        heapUsed: performance.memory?.usedJSHeapSize ?? null,
      }
    }, n)
    results.measurements.push(value)
    save()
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
      measurements: results.measurements.length,
      regressions: results.regressions,
      failure: results.failure,
    },
    null,
    2,
  ) + '\n',
)
