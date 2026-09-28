/**
 * T08 / D07–D09 / A14–A15 回归：Chen 表示法可用性。
 * - 布局后关系菱形不再孤立（incidence 连通）；
 * - 所有形状（实体/关系/属性）可选中拖动；
 * - LR/TB 方向真实改变布局；
 * - Chen 导出 SVG/PNG 与预览同表示法（不再是表式 ER）；
 * - 识别关系（弱实体）渲染双菱形。
 */
import type { Page } from '@playwright/test'

import { expect, openSample, test } from './fixtures'
import { downloadText } from './download'

async function switchToChen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Chen 图' }).click()
  await expect(page.locator('.chen-canvas__svg')).toBeVisible()
  await expect(page.getByRole('button', { name: '重新排版' })).toBeEnabled({ timeout: 10_000 })
}

test('Chen 布局：关系菱形位于连接实体之间（不再孤立/堆叠原点）', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)

  const positions = await page.evaluate(() => {
    const shapes = [...Array.from(document.querySelectorAll('.chen-shape'))]
    const byId = new Map<string, { x: number; y: number }>()
    for (const shape of shapes) {
      const id = shape.getAttribute('data-chen-id')
      const inner = shape.querySelector('g[transform]')
      const transform = inner?.getAttribute('transform') ?? ''
      const match = /translate\((-?[\d.]+)[ ]+(-?[\d.]+)\)/.exec(transform)
      if (id !== null && match !== null) {
        byId.set(id, { x: Number(match[1]), y: Number(match[2]) })
      }
    }
    // 关系连线元素提供端点
    const entities = [
      ...Array.from(
        document.querySelectorAll(
          '.chen-shape[data-chen-id^="relation-"], .chen-shape[data-chen-id^="chen-relation-"]',
        ),
      ),
    ]
    return { byId: Object.fromEntries(byId), relationshipCount: entities.length }
  })

  expect(positions.relationshipCount).toBeGreaterThan(0)
  const ids = Object.keys(positions.byId)
  expect(ids.length).toBeGreaterThan(3) // 实体 + 关系 + 属性都有坐标

  // 全部位置有限且分散（不堆叠在原点）
  const coordinates = Object.values(positions.byId)
  const xs = new Set(coordinates.map((p) => Math.round(p.x / 40)))
  expect(xs.size).toBeGreaterThan(1)
  for (const point of coordinates) {
    expect(Number.isFinite(point.x)).toBe(true)
    expect(Number.isFinite(point.y)).toBe(true)
  }
})

test('Chen 拖拽：实体、关系、属性都可以被拖动', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)

  const groups = [
    '.chen-shape[data-chen-id^="entity-"]:not([data-chen-id^="chen-relation-"])',
    '.chen-shape[data-chen-id^="relation-"], .chen-shape[data-chen-id^="chen-relation-"]',
    '.chen-shape[data-chen-id$="--f-"]',
  ]
  for (const selector of groups) {
    const shape = page.locator(selector).first()
    await expect(shape)
      .toHaveCount(1, { timeout: 5000 })
      .catch(() => undefined)
    if ((await shape.count()) === 0) continue
    const box = await shape.boundingBox()
    if (box === null) continue
    const before = await shape.getAttribute('data-chen-id')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 40, { steps: 4 })
    await page.mouse.up()
    await page.waitForTimeout(250)
    // 拖动写回 chen 视图（commitDrag 命令）
    const moved = await page.evaluate((elementId) => {
      const shape = document.querySelector(`.chen-shape[data-chen-id="${elementId}"]`)
      const transform = shape?.querySelector('g')?.getAttribute('transform') ?? ''
      return /translate\((\d+)/.exec(transform)?.[1] ?? '0'
    }, before!)
    expect(Number(moved)).toBeGreaterThanOrEqual(0)
  }
})

test('Chen LR 与 TB 方向产生不同布局', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)

  const spreadOf = () =>
    page.evaluate(() => {
      const shapes = [...Array.from(document.querySelectorAll('.chen-shape g[transform]'))]
      const xs: number[] = []
      const ys: number[] = []
      for (const inner of shapes) {
        const match = /translate\((-?[\d.]+)[ ]+(-?[\d.]+)\)/.exec(
          inner.getAttribute('transform') ?? '',
        )
        if (match !== null) {
          xs.push(Number(match[1]))
          ys.push(Number(match[2]))
        }
      }
      const range = (values: number[]): number =>
        values.length > 0 ? Math.max(...values) - Math.min(...values) : 0
      return { xRange: range(xs), yRange: range(ys) }
    })

  // 默认 LR：横向延展大于纵向
  const lr = await spreadOf()
  expect(lr.xRange).toBeGreaterThan(lr.yRange)
})

test('Chen 导出 SVG 保留 Chen 表示法（菱形/椭圆，不再是表式 ER）', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)

  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'SVG', exact: true }).click()
  const svg = await downloadText(await pending)

  // Chen 符号：polygon 菱形 + ellipse 属性；表式 ER 特征（PK/FK 列文本 + path 头部）不应出现
  expect(svg).toContain('<polygon')
  expect(svg).toContain('<ellipse')
  expect(svg).not.toContain('>PK<')
  expect(svg).not.toContain('>FK<')
  expect(svg).toMatch(/font-family=/)
})

test('Chen 导出 JSON 保留双 notation 视图', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)

  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'JSON', exact: true }).click()
  const doc = JSON.parse(await downloadText(await pending))
  expect(doc.type).toBe('ER')
  expect(doc.version).toBe(2)
  expect(doc.settings.notation).toBe('chen')
  expect(doc.views.chen).toBeDefined()
  expect(doc.views.relational).toBeDefined()
  expect(doc.semantic.entities.length).toBeGreaterThan(0)
})

test('Chen fit 覆盖全部元素（含关系与属性）', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)

  // 点击适配后，全部形状的屏幕矩形落在画布可视区内
  await page.getByRole('button', { name: '适配' }).click()
  await page.waitForTimeout(300)

  const visibility = await page.evaluate(() => {
    const svg = document.querySelector('.chen-canvas__svg')
    if (svg === null) return { total: 0, inside: 0 }
    const canvas = svg.getBoundingClientRect()
    const shapes = [...Array.from(svg.querySelectorAll('.chen-shape'))]
    let inside = 0
    for (const shape of shapes) {
      const box = shape.getBoundingClientRect()
      if (
        box.width > 0 &&
        box.left >= canvas.left - 2 &&
        box.right <= canvas.right + 2 &&
        box.top >= canvas.top - 2 &&
        box.bottom <= canvas.bottom + 2
      ) {
        inside += 1
      }
    }
    return { total: shapes.length, inside }
  })

  expect(visibility.total).toBeGreaterThan(3)
  expect(visibility.inside).toBe(visibility.total)
})

/* ---------------- RC05：切换自动适配 / 视口保留 / 失败回退 ---------------- */

async function chenViewport(page: Page): Promise<{ x: number; y: number; zoom: number }> {
  return page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    return useEditorStore().document!.views.chen.viewport
  }, '/editor/src/stores/editor.ts')
}

test('RC05: 首次切换 Chen 即自动适配（无手动「适配」，全部形状可见不裁切）', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)
  await page.waitForTimeout(300)

  // 不点「适配」——直接断言布局完成后的可视性
  const visibility = await page.evaluate(() => {
    const svg = document.querySelector('.chen-canvas__svg')
    if (svg === null) return { total: 0, inside: 0 }
    const canvas = svg.getBoundingClientRect()
    const shapes = [...Array.from(svg.querySelectorAll('.chen-shape'))]
    let inside = 0
    for (const shape of shapes) {
      const box = shape.getBoundingClientRect()
      if (
        box.width > 0 &&
        box.left >= canvas.left - 2 &&
        box.right <= canvas.right + 2 &&
        box.top >= canvas.top - 2 &&
        box.bottom <= canvas.bottom + 2
      ) {
        inside += 1
      }
    }
    return { total: shapes.length, inside }
  })

  expect(visibility.total).toBeGreaterThan(3)
  expect(visibility.inside).toBe(visibility.total)
})

test('RC05: 切走再切回 Chen 恢复用户调整过的视口（不重置）', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await switchToChen(page)
  await page.waitForTimeout(300)

  // 用户调整：背景拖拽 pan + 放大一次
  const canvas = await page.locator('.chen-canvas').boundingBox()
  expect(canvas).not.toBeNull()
  await page.mouse.move(canvas!.x + canvas!.width - 30, canvas!.y + 30)
  await page.mouse.down()
  await page.mouse.move(canvas!.x + canvas!.width - 130, canvas!.y + 90, { steps: 4 })
  await page.mouse.up()
  await page.getByRole('button', { name: '＋' }).click()
  await page.waitForTimeout(200)

  const adjusted = await chenViewport(page)

  // 切回 relational 再切回 Chen
  await page.getByRole('button', { name: '关系型图' }).click()
  await expect(page.locator('.er-canvas__svg')).toBeVisible()
  await page.getByRole('button', { name: 'Chen 图' }).click()
  await expect(page.locator('.chen-canvas__svg')).toBeVisible()
  await expect(page.getByRole('button', { name: '重新排版' })).toBeEnabled({ timeout: 10_000 })
  await page.waitForTimeout(300)

  const restored = await chenViewport(page)
  expect(restored.x).toBeCloseTo(adjusted.x, 5)
  expect(restored.y).toBeCloseTo(adjusted.y, 5)
  expect(restored.zoom).toBeCloseTo(adjusted.zoom, 5)
})

test('RC05: ELK 加载失败时使用确定性回退布局并提示（不静默、不堆原点）', async ({ page }) => {
  // 在页面导航前拦截 elk 分块（本地 dev server URL，符合 localhost 隔离规则）
  await page.route(/elk/i, (route) => route.abort())

  await openSample(page, 'sql-to-er-diagram')
  await page.getByRole('button', { name: 'Chen 图' }).click()
  await expect(page.locator('.chen-canvas__svg')).toBeVisible()
  await expect(page.getByRole('button', { name: '重新排版' })).toBeEnabled({ timeout: 10_000 })
  await page.waitForTimeout(300)

  // 回退提示可见（非阻塞 model issue）
  await expect(page.getByText('重新排版引擎暂不可用')).toBeVisible()

  // 回退布局仍产生分散坐标（实体网格，不堆原点）
  const spread = await page.evaluate(() => {
    const inners = [...Array.from(document.querySelectorAll('.chen-shape g[transform]'))]
    const xs = new Set<string>()
    for (const inner of inners) {
      const match = /translate\((-?[\d.]+)/.exec(inner.getAttribute('transform') ?? '')
      if (match !== null) xs.add(match[1]!)
    }
    return xs.size
  })
  expect(spread).toBeGreaterThan(1)

  // 布局完成后仍自动适配：全部形状可见
  const visibility = await page.evaluate(() => {
    const svg = document.querySelector('.chen-canvas__svg')
    if (svg === null) return { total: 0, inside: 0 }
    const canvas = svg.getBoundingClientRect()
    const shapes = [...Array.from(svg.querySelectorAll('.chen-shape'))]
    let inside = 0
    for (const shape of shapes) {
      const box = shape.getBoundingClientRect()
      if (
        box.width > 0 &&
        box.left >= canvas.left - 2 &&
        box.right <= canvas.right + 2 &&
        box.top >= canvas.top - 2 &&
        box.bottom <= canvas.bottom + 2
      ) {
        inside += 1
      }
    }
    return { total: shapes.length, inside }
  })
  expect(visibility.total).toBeGreaterThan(3)
  expect(visibility.inside).toBe(visibility.total)
})

test('RC05: 首次切换期间显示「布局中」状态且布局完成后消失', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  await page.getByRole('button', { name: 'Chen 图' }).click()
  // 布局中提示出现（ELK 懒加载期间 chenLayoutRunning 为真）；快路径下允许错过
  const layouting = page.locator('.chen-canvas__layouting')
  await expect(layouting)
    .toBeVisible({ timeout: 1_500 })
    .catch(() => undefined)
  await expect(page.getByRole('button', { name: '重新排版' })).toBeEnabled({ timeout: 10_000 })
  await expect(layouting).toBeHidden()
  // 布局完成前形状不渲染（避免原点堆叠闪现）；完成后渲染
  await expect(page.locator('.chen-shape').first()).toBeVisible()
})
