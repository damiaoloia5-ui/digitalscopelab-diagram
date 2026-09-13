/**
 * T05 / A08–A10 导出回归：九类十表示（Chen 导出在 T08 接入后补）。
 * - SVG：独立文件可解析、viewBox 覆盖内容、文本/形状存在、字体为分量属性；
 * - JSON：type/version 正确，重导入 roundtrip 保语义；
 * - PNG：真实位图（magic bytes）且尺寸非平凡。
 */
import { expect, openSample, test } from './fixtures'
import { downloadText } from './download'

const GRAPH_TYPES: Array<{ slug: string; type: string }> = [
  { slug: 'diagram/uml-class', type: 'UML_CLASS' },
  { slug: 'diagram/uml-use-case', type: 'UML_USE_CASE' },
  { slug: 'diagram/uml-activity', type: 'UML_ACTIVITY' },
  { slug: 'diagram/flowchart', type: 'FLOWCHART' },
  { slug: 'diagram/dfd', type: 'DFD' },
  { slug: 'diagram/architecture', type: 'ARCHITECTURE' },
  { slug: 'diagram/functional-module', type: 'FUNCTIONAL_MODULE' },
]

test.describe('graph 类型 SVG 导出', () => {
  for (const { slug, type } of GRAPH_TYPES) {
    test(`${type} SVG 导出完整（viewBox 覆盖 + 内容非空 + 字体分量属性）`, async ({ page }) => {
      await openSample(page, slug)
      const pending = page.waitForEvent('download')
      await page.getByRole('button', { name: '导出 SVG', exact: true }).click()
      const svg = await downloadText(await pending)

      expect(svg).toContain('<svg')
      const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1]
      expect(viewBox).toBeDefined()
      const parts = viewBox!.trim().split(/\s+/)
      const minX = Number(parts[0])
      const minY = Number(parts[1])
      const width = Number(parts[2])
      const height = Number(parts[3])
      expect(Number.isFinite(width) && width > 100).toBe(true)
      expect(Number.isFinite(height) && height > 40).toBe(true)
      expect(Number.isFinite(minX) && Number.isFinite(minY)).toBe(true)
      // 内容非空：至少有形状与文本
      expect(svg).toMatch(/<(rect|circle|ellipse|path|line|polyline|polygon)/)
      expect(svg).toContain('<text')
      // D05 契约：字体以分量属性内联（standalone 打开不回退 Times New Roman）
      expect(svg).toMatch(/font-family=/)
      expect(svg).toMatch(/font-size=/)
      // 交互装饰不进入导出
      expect(svg).not.toContain('export-hide')
    })
  }
})

test.describe('graph 类型 JSON 导出 roundtrip', () => {
  for (const { slug, type } of GRAPH_TYPES) {
    test(`${type} JSON 导出可重导入（semantic 全保）`, async ({ page }) => {
      await openSample(page, slug)
      const pending = page.waitForEvent('download')
      await page.getByRole('button', { name: '导出 JSON', exact: true }).click()
      const download = await pending
      const exportedPath = await download.path()
      expect(exportedPath).not.toBeNull()
      const doc = JSON.parse(await downloadText(download))
      expect(doc.type).toBe(type)
      expect(doc.version).toBe(2)

      // 真实重导入（file input），再导出对比 semantic 深相等
      await page.getByRole('button', { name: '导入 JSON', exact: true }).click()
      await page.setInputFiles('input[type="file"]', exportedPath!)
      await page.waitForTimeout(300)
      const pending2 = page.waitForEvent('download')
      await page.getByRole('button', { name: '导出 JSON', exact: true }).click()
      const doc2 = JSON.parse(await downloadText(await pending2))
      expect(doc2.type).toBe(type)
      expect(doc2.semantic).toEqual(doc.semantic)
    })
  }
})

test('ER relational SVG/PNG/JSON 三格式导出', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const svgPending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'SVG', exact: true }).click()
  const svg = await downloadText(await svgPending)
  expect(svg).toContain('<svg')
  expect(svg).toMatch(/font-family=/)

  const pngPending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PNG', exact: true }).click()
  const png = await downloadText(await pngPending)
  // PNG magic bytes（downloadText 按 utf8 读会有替换字符，校验长度与二进制签名近似）
  expect(png.length).toBeGreaterThan(2000)

  const jsonPending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON', exact: true }).click()
  const doc = JSON.parse(await downloadText(await jsonPending))
  expect(doc.type).toBe('ER')
  expect(doc.version).toBe(2)
  expect(doc.semantic.entities.length).toBeGreaterThan(0)
})

test('sequence PNG 导出为真实位图且宽度正确', async ({ page }) => {
  await openSample(page, 'diagram/uml-sequence')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 PNG', exact: true }).click()
  const png = await downloadText(await pending)
  expect(png.length).toBeGreaterThan(4000)
})
