// INVESTIGATION ONLY. These assertions express required behavior and intentionally expose current defects.
import {
  test,
  expect,
} from '../../../../../.diagram-audit-tools/node_modules/@playwright/test/index.mjs'
test.beforeEach(async ({ context }) => {
  await context.route('**/*', (r) =>
    ['127.0.0.1', 'localhost'].includes(new URL(r.request().url()).hostname)
      ? r.continue()
      : r.abort(),
  )
})
async function sample(page, slug) {
  await page.goto('/editor/' + slug)
  await page.locator('textarea').waitFor()
  if (slug !== 'sql-to-er-diagram')
    await page.getByRole('button', { name: '示例文档', exact: true }).click()
  await page.waitForTimeout(600)
}
test('R01 Chen switches on a real mouse click', async ({ page }) => {
  await sample(page, 'sql-to-er-diagram')
  await page.locator('.er-canvas__toolbar button').nth(2).click()
  await expect(page.locator('.chen-canvas__svg')).toBeVisible({ timeout: 1200 })
})
test('R02 ER undo changes the document', async ({ page }) => {
  await sample(page, 'sql-to-er-diagram')
  await page.evaluate(async () => {
    const { useEditorStore } = await import('/editor/src/stores/editor.ts')
    const s = useEditorStore()
    s.setNotation('chen')
  })
  const changed = await page.evaluate(async () => {
    const { useEditorStore } = await import('/editor/src/stores/editor.ts')
    const s = useEditorStore()
    const before = JSON.stringify(s.document)
    s.undo()
    return before !== JSON.stringify(s.document)
  })
  expect(changed).toBe(true)
})
test('R03 fresh sequence participants have distinct positions', async ({ page }) => {
  await sample(page, 'diagram/uml-sequence')
  const transforms = await page
    .locator('.seq-participant')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('transform')))
  expect(transforms.length).toBeGreaterThan(1)
  expect(new Set(transforms).size).toBe(transforms.length)
})
test('R04 sequence SVG export includes all participants horizontally', async ({ page }) => {
  await sample(page, 'diagram/uml-sequence')
  const w = await page.evaluate(async () => {
    const { computeGraphBounds } = await import('/editor/src/services/graph-export.ts')
    const { computeGraphLayout } = await import('/editor/src/services/graph-layout.ts')
    const { useSequenceEditorStore } = await import('/editor/src/stores/sequence-editor.ts')
    const s = useSequenceEditorStore()
    const { positions } = await computeGraphLayout(s.document)
    return computeGraphBounds('UML_SEQUENCE', [], positions, { maxY: 562 }).width
  })
  expect(w).toBeGreaterThan(700)
})
test('R05 participant declared 13px font renders as 13px', async ({ page }) => {
  await sample(page, 'diagram/uml-sequence')
  const size = await page
    .locator('.seq-participant text')
    .first()
    .evaluate((n) => getComputedStyle(n).fontSize)
  expect(size).toBe('13px')
})
test('R06 every functional tree segment is orthogonal', async ({ page }) => {
  await sample(page, 'diagram/functional-module')
  const count = await page.locator('.graph-edge').evaluateAll(
    (groups) =>
      groups.filter((g) => {
        const pts = [...g.querySelectorAll('polyline')[1].points]
        return pts.some(
          (p, i) =>
            i > 0 && Math.abs(p.x - pts[i - 1].x) > 0.01 && Math.abs(p.y - pts[i - 1].y) > 0.01,
        )
      }).length,
  )
  expect(count).toBe(0)
})
test('R07 sequence toolbar fits a 390px viewport', async ({ page }) => {
  await sample(page, 'diagram/uml-sequence')
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})
test('R08 graph sample JSON export retains document type', async ({ page }) => {
  await sample(page, 'diagram/functional-module')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 JSON', exact: true }).click()
  const stream = await (await pending).createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const doc = JSON.parse(Buffer.concat(chunks).toString())
  expect(doc.type).toBe('FUNCTIONAL_MODULE')
  expect(doc.version).toBe(2)
})
test('R09 graph fit button changes the viewport', async ({ page }) => {
  await sample(page, 'diagram/functional-module')
  await page.getByRole('button', { name: '重置视图', exact: true }).click()
  const before = await page.locator('.graph-canvas > g').first().getAttribute('transform')
  await page.getByRole('button', { name: '适应画布', exact: true }).click()
  await expect(page.locator('.graph-canvas > g').first()).not.toHaveAttribute('transform', before)
})
