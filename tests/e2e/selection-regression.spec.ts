/**
 * DSL-P2-01 回归：单击选中语义（pointer-native）。
 *
 * 历史缺陷：容器/svg 级 setPointerCapture 会把合成 click 重定向到捕获元素，
 * 导致「pointerdown 选中 → click.self/命中测试落空 → 立即清除」。
 * 本组用例全部使用真实鼠标序列（mouse.down/up、真实坐标点击），
 * 不允许用 store 直调冒充 UI 交互。
 */
import type { Page } from '@playwright/test'

import { expect, openSample, test } from './fixtures'

/** 等待可能迟到一帧的清除路径（若回归，选中会在此窗口内被清掉） */
async function settle(page: Page) {
  await page.waitForTimeout(400)
}

async function erSelectedNodeId(page: Page): Promise<string | null> {
  return page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    return useEditorStore().selectedNodeId
  }, '/editor/src/stores/editor.ts')
}

async function erEntityCount(page: Page): Promise<number> {
  return page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    return useEditorStore().document!.semantic.entities.length
  }, '/editor/src/stores/editor.ts')
}

test('ER: single click selects a node and the selection persists', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const node = page.locator('.er-node').first()
  const box = await node.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.click(box!.x + box!.width / 2, box!.y + 10)

  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)
  expect(await erSelectedNodeId(page)).not.toBeNull()
  // 属性面板对鼠标用户可达（v-if selectedEntity）
  await expect(page.locator('aside.props')).toBeVisible()
})

test('ER: clicking node B replaces the selection of node A', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const nodes = page.locator('.er-node')
  const a = await nodes.nth(0).boundingBox()
  const b = await nodes.nth(1).boundingBox()
  expect(a).not.toBeNull()
  expect(b).not.toBeNull()

  await page.mouse.click(a!.x + a!.width / 2, a!.y + 10)
  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)

  await page.mouse.click(b!.x + b!.width / 2, b!.y + 10)
  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)
  const selected = await erSelectedNodeId(page)
  expect(selected).not.toBeNull()
  // 选中的是 B（第二个节点），不是 A
  const dataId = await page
    .locator('.er-node.er-node--selected')
    .first()
    .getAttribute('data-node-id')
  expect(dataId).toBe(selected)
})

test('ER: background click clears the selection', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const node = page.locator('.er-node').first()
  const box = await node.boundingBox()
  await page.mouse.click(box!.x + box!.width / 2, box!.y + 10)
  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)

  // 空白画布区域（右下角，远离节点）
  const svg = page.locator('.er-canvas__svg')
  const canvas = await svg.boundingBox()
  expect(canvas).not.toBeNull()
  await page.mouse.click(canvas!.x + canvas!.width - 20, canvas!.y + canvas!.height - 20)

  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(0)
  expect(await erSelectedNodeId(page)).toBeNull()
  await expect(page.locator('aside.props')).toBeHidden()
})

test('ER: dragging a selected node keeps it selected', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const node = page.locator('.er-node').first()
  const box = await node.boundingBox()
  expect(box).not.toBeNull()

  await page.mouse.click(box!.x + box!.width / 2, box!.y + 10)
  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)

  await page.mouse.move(box!.x + box!.width / 2, box!.y + 10)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width / 2 + 60, box!.y + 70, { steps: 5 })
  await page.mouse.up()
  await settle(page)

  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)
  expect(await erSelectedNodeId(page)).not.toBeNull()
})

test('ER: Delete removes the selected entity, undo restores, redo re-removes', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const before = await erEntityCount(page)
  const node = page.locator('.er-node').first()
  const box = await node.boundingBox()
  await page.mouse.click(box!.x + box!.width / 2, box!.y + 10)
  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)

  await page.keyboard.press('Delete')
  await settle(page)
  expect(await erEntityCount(page)).toBe(before - 1)

  await page.keyboard.press('Control+z')
  await settle(page)
  expect(await erEntityCount(page)).toBe(before)

  await page.keyboard.press('Control+y')
  await settle(page)
  expect(await erEntityCount(page)).toBe(before - 1)

  // undo 后选中语义仍可用
  await page.keyboard.press('Control+z')
  await page.mouse.click(box!.x + box!.width / 2, box!.y + 10)
  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)
})

test('ER: edge pointerdown does not clear the node selection', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const node = page.locator('.er-node').first()
  const box = await node.boundingBox()
  await page.mouse.click(box!.x + box!.width / 2, box!.y + 10)
  await settle(page)
  await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)

  const edge = page.locator('.er-edge').first()
  const edgeBox = await edge.boundingBox()
  if (edgeBox !== null) {
    await page.mouse.click(edgeBox!.x + edgeBox!.width / 2, edgeBox!.y + edgeBox!.height / 2)
    await settle(page)
    // 边不参与选中，也不得清空已选节点
    await expect(page.locator('.er-node.er-node--selected')).toHaveCount(1)
  }
})

test('ER: property panel close button clears the selection', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const node = page.locator('.er-node').first()
  const box = await node.boundingBox()
  await page.mouse.click(box!.x + box!.width / 2, box!.y + 10)
  await expect(page.locator('aside.props')).toBeVisible()

  await page.locator('.props__close').click()
  await settle(page)
  expect(await erSelectedNodeId(page)).toBeNull()
})

/* ---------------- GraphCanvas（共享图形编辑器） ---------------- */

/** 当前选中的实心选中环（export-hide 且无 dasharray；pendingSource 为虚线环） */
function graphSelectionRing(page: Page) {
  return page.locator('.graph-node > rect.export-hide:not([stroke-dasharray])')
}

/** 等示例布局完成：节点可见 + 边集合在 300ms 内稳定 */
async function graphSampleReady(page: Page) {
  await expect(page.locator('.graph-node').first()).toBeVisible({ timeout: 15_000 })
  for (let i = 0; i < 20; i++) {
    const a = await page.locator('.graph-edge polyline').count()
    await page.waitForTimeout(300)
    const b = await page.locator('.graph-edge polyline').count()
    if (a === b && a > 0) return
  }
}

/** 在画布中找一个不被任何节点/连线覆盖的空白点（避免把节点误当背景） */
async function emptyCanvasPoint(page: Page) {
  const svg = page.locator('.graph-canvas')
  const canvas = await svg.boundingBox()
  if (canvas === null) throw new Error('canvas not found')
  const boxes = await Promise.all(
    (await page.locator('.graph-node, .graph-edge').all()).map((el) =>
      el.boundingBox().catch(() => null),
    ),
  )
  const covered = (x: number, y: number) =>
    boxes.some(
      (b) =>
        b !== null &&
        x >= b.x - 4 &&
        x <= b.x + b.width + 4 &&
        y >= b.y - 4 &&
        y <= b.y + b.height + 4,
    )
  const candidates: Array<[number, number]> = [
    [canvas.x + 8, canvas.y + 8],
    [canvas.x + canvas.width - 8, canvas.y + 8],
    [canvas.x + 8, canvas.y + canvas.height - 8],
    [canvas.x + canvas.width - 8, canvas.y + canvas.height - 8],
    [canvas.x + canvas.width / 2, canvas.y + 6],
    [canvas.x + canvas.width / 2, canvas.y + canvas.height - 6],
  ]
  for (const [x, y] of candidates) {
    if (!covered(x, y)) return { x, y }
  }
  throw new Error('no empty canvas point found for background click')
}

/** 取第一个有实际可点命中区的连线（部分 <g> 零尺寸不可直点） */
async function clickableEdge(page: Page) {
  const edges = await page.locator('.graph-edge').all()
  for (const edge of edges) {
    const hit = edge.locator('polyline').first()
    const box = await hit.boundingBox().catch(() => null)
    if (box !== null && box.width + box.height > 4) return { edge, box }
  }
  return null
}

for (const slug of ['diagram/uml-class', 'diagram/flowchart', 'diagram/dfd']) {
  test(`GraphCanvas(${slug}): node click selects and persists, background clears, drag keeps selection`, async ({
    page,
  }) => {
    await openSample(page, slug)
    await graphSampleReady(page)

    // 单击选中（真实鼠标）
    const node = page
      .locator('.graph-node')
      .filter({ has: page.locator('rect, text, path') })
      .first()
    const box = await node.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.click(box!.x + box!.width / 2, box!.y + Math.min(10, box!.height / 2))
    await settle(page)
    // 选中环持续存在（若 click 清除回归，环会在窗口期内消失）
    expect(await graphSelectionRing(page).count()).toBeGreaterThanOrEqual(1)

    // 背景点击清除（选定的空白点，而非固定角落）
    const bg = await emptyCanvasPoint(page)
    await page.mouse.click(bg.x, bg.y)
    await settle(page)
    expect(await graphSelectionRing(page).count()).toBe(0)

    // 重新选中并拖拽：选中保持
    await page.mouse.click(box!.x + box!.width / 2, box!.y + Math.min(10, box!.height / 2))
    await settle(page)
    await page.mouse.move(box!.x + box!.width / 2, box!.y + Math.min(10, box!.height / 2))
    await page.mouse.down()
    await page.mouse.move(box!.x + box!.width / 2 + 50, box!.y + 60, { steps: 4 })
    await page.mouse.up()
    await settle(page)
    expect(await graphSelectionRing(page).count()).toBeGreaterThanOrEqual(1)
  })

  test(`GraphCanvas(${slug}): edge click selects the connection`, async ({ page }) => {
    await openSample(page, slug)
    await graphSampleReady(page)

    const target = await clickableEdge(page)
    expect(target, 'sample should expose a clickable edge').not.toBeNull()
    // 正交折线的 bbox 中心可能不在线上：取线路上半程的精确屏幕坐标
    const onLine = await target!.edge
      .locator('polyline')
      .first()
      .evaluate((el: SVGGeometryElement) => {
        const p = el.getPointAtLength(el.getTotalLength() / 2)
        const sp = new DOMPoint(p.x, p.y).matrixTransform(el.getScreenCTM()!)
        return { x: sp.x, y: sp.y }
      })
    await page.mouse.click(onLine.x, onLine.y)
    await settle(page)
    // 某条连线进入选中态并保持（重叠命中时以最上层为准，不限定具体哪条）
    await expect(page.locator('.graph-edge polyline[stroke-width="2.2"]')).toHaveCount(1)
    await settle(page)
    await expect(page.locator('.graph-edge polyline[stroke-width="2.2"]')).toHaveCount(1)
  })

  test(`GraphCanvas(${slug}): pending connection cancelled by background click`, async ({
    page,
  }) => {
    await openSample(page, slug)
    await graphSampleReady(page)

    const edgesBefore = await page.locator('.graph-edge').count()
    expect(edgesBefore).toBeGreaterThan(0)

    // 进入连线模式（调色板「→…」类按钮）
    const connectButton = page.getByRole('button', { name: /^→/ }).first()
    if ((await connectButton.count()) > 0) {
      await connectButton.click()
      // 背景点击 → 取消连线模式
      const bg = await emptyCanvasPoint(page)
      await page.mouse.click(bg.x, bg.y)
      await settle(page)

      // 取消后：不产生新连线，且节点选中恢复可用
      expect(await page.locator('.graph-edge').count()).toBe(edgesBefore)
      const node = page
        .locator('.graph-node')
        .filter({ has: page.locator('rect, text, path') })
        .first()
      const box = await node.boundingBox()
      await page.mouse.click(box!.x + box!.width / 2, box!.y + Math.min(10, box!.height / 2))
      await settle(page)
      expect(await graphSelectionRing(page).count()).toBeGreaterThanOrEqual(1)
    }
  })
}
