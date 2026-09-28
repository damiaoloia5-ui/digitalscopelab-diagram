/**
 * 审计回归 R01–R09 正式化（自 docs/diagram-audit/evidence/regressions.spec.mjs 迁移）。
 *
 * R01–R07 在缺陷修复前必须为红（红基线即审计证据）；R08/R09 为绿。
 * 修复按 T02/T03/T04/T05/T06/T09/T16 逐项转绿，禁止删除或弱化断言。
 * 断言优先使用 UI 可见状态（05 测试策略），不依赖 store introspection。
 */
import { expect, openSample, test } from './fixtures'
import { downloadText } from './download'

test('R01 Chen switches on a real mouse click', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await page.locator('.er-canvas__toolbar button').nth(2).click()
  await expect(page.locator('.chen-canvas__svg')).toBeVisible({ timeout: 1200 })
})

test('R02 ER undo changes the document', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  // 切到 Chen（真实鼠标），再点撤销：文档必须回到 relational（画布切回 ER 表式）
  await page.getByRole('button', { name: 'Chen 图' }).click()
  await expect(page.locator('.chen-canvas__svg')).toBeVisible()
  await page.getByRole('button', { name: '↶' }).click()
  await expect(page.locator('.er-canvas__svg')).toBeVisible({ timeout: 3000 })
  await expect(page.locator('.chen-canvas__svg')).toHaveCount(0)
})

test('R03 fresh sequence participants have distinct positions', async ({ page }) => {
  await openSample(page, 'diagram/uml-sequence')
  const transforms = await page
    .locator('.seq-participant')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('transform')))
  expect(transforms.length).toBeGreaterThan(1)
  expect(new Set(transforms).size).toBe(transforms.length)
})

test('R04 sequence SVG export includes all participants horizontally', async ({ page }) => {
  await openSample(page, 'diagram/uml-sequence')
  // 真实下载链路（T05 场景 bounds 取景）：SVG viewBox 必须覆盖最右参与者（不再 96px）
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 SVG', exact: true }).click()
  const svg = await downloadText(await pending)
  const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1]
  expect(viewBox).toBeDefined()
  const parts = viewBox!.trim().split(/\s+/)
  const viewBoxWidth = Number(parts[2])
  expect(Number.isFinite(viewBoxWidth)).toBe(true)
  expect(viewBoxWidth).toBeGreaterThan(700)
})

test('R05 participant declared 13px font renders as 13px', async ({ page }) => {
  await openSample(page, 'diagram/uml-sequence')
  const size = await page
    .locator('.seq-participant text')
    .first()
    .evaluate((n) => getComputedStyle(n).fontSize)
  expect(size).toBe('13px')
})

test('R06 every functional tree segment is orthogonal', async ({ page }) => {
  await openSample(page, 'diagram/functional-module')
  const count = await page.locator('.graph-edge').evaluateAll(
    (groups) =>
      groups.filter((g) => {
        const polyline = g.querySelectorAll('polyline')[1]
        if (polyline === undefined) return false
        const pts = [...Array.from(polyline.points)].map((p) => ({ x: p.x, y: p.y }))
        return pts.some(
          (p, i) =>
            i > 0 && Math.abs(p.x - pts[i - 1]!.x) > 0.01 && Math.abs(p.y - pts[i - 1]!.y) > 0.01,
        )
      }).length,
  )
  expect(count).toBe(0)
})

test('R07 sequence toolbar fits a 390px viewport', async ({ page }) => {
  await openSample(page, 'diagram/uml-sequence')
  await page.setViewportSize({ width: 390, height: 844 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
})

test('R08 graph sample JSON export retains document type', async ({ page }) => {
  await openSample(page, 'diagram/functional-module')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON 文档', exact: true }).click()
  const json = await downloadText(await pending)
  const doc = JSON.parse(json)
  expect(doc.type).toBe('FUNCTIONAL_MODULE')
  expect(doc.version).toBe(2)
})

test('R09 graph fit button changes the viewport', async ({ page }) => {
  await openSample(page, 'diagram/functional-module')
  await page.getByRole('button', { name: '重置视图', exact: true }).click()
  const before = await page.locator('.graph-canvas > g').first().getAttribute('transform')
  expect(before).toBeTruthy()
  await page.getByRole('button', { name: '适应画布', exact: true }).click()
  await expect(page.locator('.graph-canvas > g').first()).not.toHaveAttribute(
    'transform',
    before as string,
  )
})
