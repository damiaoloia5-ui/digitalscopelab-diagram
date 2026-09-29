/**
 * GRAPH-DRAG-EDGE-01（P1）回归：拖动节点时边实时跟随。
 *
 * 必须以真实鼠标事件驱动（pointerdown → pointermove → pointerup）：
 * 1. 拖动中（pointerup 之前）边几何已变化——修复前边完全冻结；
 * 2. pointerup 提交后无跳变（几何与拖动中一致，容差=网格吸附 8px）；
 * 3. undo 恢复原始几何，redo 恢复移动后几何；
 * 4. 覆盖四条渲染路径：Graph×7 / ER relational / Chen / Sequence。
 */
import { expect, openSample, test } from './fixtures'
import type { Page } from '@playwright/test'

/** 收集画布内全部边几何的数值签名（path d / polyline points / line x1y1x2y2） */
async function edgeSignature(page: Page, canvasSelector: string): Promise<number[]> {
  return page
    .locator(
      `${canvasSelector} polyline[points], ${canvasSelector} path[d], ${canvasSelector} line`,
    )
    .evaluateAll((elements) => {
      const values: number[] = []
      for (const element of elements) {
        const geometry =
          element.getAttribute('d') ??
          element.getAttribute('points') ??
          `${element.getAttribute('x1')},${element.getAttribute('y1')},${element.getAttribute('x2')},${element.getAttribute('y2')}`
        for (const match of geometry.matchAll(/-?\d+(?:\.\d+)?/g)) {
          values.push(Number(match[0]))
        }
      }
      return values
    })
}

function maxDelta(a: number[], b: number[]): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY
  let max = 0
  for (let index = 0; index < a.length; index += 1) {
    max = Math.max(max, Math.abs(a[index]! - b[index]!))
  }
  return max
}

const SNAP_TOLERANCE = 9 // 网格吸附 8px + 1px 渲染余量

/** 对一个可拖节点执行真实鼠标拖动并断言边跟随；返回 (before, mid, after) 签名 */
async function dragAndAssertEdgeFollows(
  page: Page,
  options: { canvasSelector: string; nodeSelector: string; dx: number; dy: number },
): Promise<{ before: number[]; after: number[] }> {
  const { canvasSelector, nodeSelector, dx, dy } = options
  const node = page.locator(nodeSelector).first()
  await node.waitFor({ state: 'visible' })
  const box = await node.boundingBox()
  expect(box, `节点可见：${nodeSelector}`).not.toBeNull()

  const before = await edgeSignature(page, canvasSelector)

  const startX = box!.x + box!.width / 2
  const startY = box!.y + box!.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + dx, startY + dy, { steps: 8 })

  // 核心：pointerup 之前，边几何必须已经变化（修复前此处完全冻结）
  const mid = await edgeSignature(page, canvasSelector)
  expect(maxDelta(before, mid), '拖动中（pointerup 前）边几何应实时跟随变化').toBeGreaterThan(5)

  await page.mouse.up()
  const after = await edgeSignature(page, canvasSelector)

  // 无跳变：提交后几何与拖动中一致（容差=网格吸附）
  expect(
    maxDelta(mid, after),
    'pointerup 提交后边几何不得跳变（容差=网格吸附 8px）',
  ).toBeLessThanOrEqual(SNAP_TOLERANCE)
  expect(maxDelta(before, after)).toBeGreaterThan(5)

  return { before, after }
}

test.describe('GRAPH-DRAG-EDGE-01 · 四画布拖动边实时跟随', () => {
  test('Graph（流程图）：拖决策节点，正交边跟随 + undo/redo', async ({ page }) => {
    await openSample(page, 'diagram/flowchart')
    // 冷启动（vite 首次编译）时示例应用与布局可能慢一步，等节点就绪再取样
    await page.locator(`${'.graph-canvas'} .graph-node`).first().waitFor({ state: 'visible' })
    await page.waitForTimeout(400)
    const canvas = '.graph-canvas'
    // 决策节点（示例含 3 条连接边）
    const node = page.locator(`${canvas} .graph-node[data-element-id="review"]`)
    await node.waitFor({ state: 'visible' })

    const { before, after } = await dragAndAssertEdgeFollows(page, {
      canvasSelector: canvas,
      nodeSelector: `${canvas} .graph-node[data-element-id="review"]`,
      dx: 80,
      dy: 48,
    })
    expect(after).not.toEqual(before)

    // undo 恢复原始几何
    await page.getByRole('button', { name: '撤销' }).click()
    const undone = await edgeSignature(page, canvas)
    expect(maxDelta(before, undone)).toBeLessThanOrEqual(SNAP_TOLERANCE)

    // redo 恢复移动后几何
    await page.getByRole('button', { name: '重做' }).click()
    const redone = await edgeSignature(page, canvas)
    expect(maxDelta(after, redone)).toBeLessThanOrEqual(SNAP_TOLERANCE)
  })

  test('ER relational：拖实体节点，关系边跟随 + undo', async ({ page }) => {
    await openSample(page, 'sql-to-er-diagram')
    const canvas = '.er-canvas__svg'
    const { before } = await dragAndAssertEdgeFollows(page, {
      canvasSelector: canvas,
      nodeSelector: `${canvas} .er-node`,
      dx: 70,
      dy: 40,
    })

    await page.getByRole('button', { name: '↶' }).click()
    const undone = await edgeSignature(page, canvas)
    expect(maxDelta(before, undone)).toBeLessThanOrEqual(SNAP_TOLERANCE)
  })

  test('Chen：拖实体形状，关系连线与属性连线跟随', async ({ page }) => {
    await openSample(page, 'sql-to-er-diagram')
    await page.getByRole('button', { name: 'Chen 图' }).click()
    await page.locator('.chen-canvas__svg').waitFor({ state: 'visible' })
    await page.waitForTimeout(600)

    // 拖实体（矩形实心命中区稳定；关系菱形 <g> 的 bbox 中心可能落在空白处，
    // pointerdown 的 closest('.chen-shape') 会落空）
    await dragAndAssertEdgeFollows(page, {
      canvasSelector: '.chen-canvas__svg',
      nodeSelector: '.chen-canvas__svg .chen-shape[data-chen-id^="entity-"]',
      dx: 64,
      dy: 40,
    })
  })

  test('Sequence：水平拖参与者，消息线与激活条跟随 + undo', async ({ page }) => {
    await openSample(page, 'diagram/uml-sequence')
    const canvas = '.seq-canvas'
    const participant = page.locator(`${canvas} .seq-participant`).nth(1)
    await participant.waitFor({ state: 'visible' })
    const box = await participant.boundingBox()
    expect(box).not.toBeNull()

    const before = await edgeSignature(page, canvas)
    const startY = box!.y + box!.height / 2

    await page.mouse.move(box!.x + box!.width / 2, startY)
    await page.mouse.down()
    await page.mouse.move(box!.x + box!.width / 2 + 90, startY, { steps: 8 })

    const mid = await edgeSignature(page, canvas)
    expect(maxDelta(before, mid), '拖动中消息线几何应实时跟随').toBeGreaterThan(5)

    await page.mouse.up()
    const after = await edgeSignature(page, canvas)
    expect(maxDelta(mid, after), '提交后不得跳变').toBeLessThanOrEqual(1)

    await page.getByRole('button', { name: '撤销' }).click()
    const undone = await edgeSignature(page, canvas)
    expect(maxDelta(before, undone)).toBeLessThanOrEqual(1)
  })
})
