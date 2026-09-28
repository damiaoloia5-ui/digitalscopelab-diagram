/**
 * T02 / A04 回归：ER 工具栏所有按钮鼠标/键盘各执行一次；
 * 画布 pan、节点拖动不被截获；textarea 焦点时快捷键不误删画布。
 */
import { expect, openSample, test } from './fixtures'

const CANVAS = '.er-canvas__svg > g'

test('every ER toolbar button responds to a real mouse click', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  // notation 切换（Chen）
  await page.getByRole('button', { name: 'Chen 图' }).click()
  await expect(page.locator('.chen-canvas__svg')).toBeVisible()
  // Chen 重新排版（GRAPH-RELAYOUT-01：统一命名）
  const chenArrange = page.getByRole('button', { name: '重新排版' })
  await chenArrange.click()
  await expect(chenArrange).toBeEnabled({ timeout: 10_000 })
  // 切回 relational
  await page.getByRole('button', { name: '关系型图' }).click()
  await expect(page.locator('.er-canvas__svg')).toBeVisible()

  // 重新排版 LR（主按钮，等排版完成再继续）
  const arrange = page.getByRole('button', { name: '重新排版', exact: true })
  await arrange.click()
  await expect(arrange).toBeEnabled({ timeout: 10_000 })
  // 方向切换（次级按钮 ⇢ = 当前 LR，点击切 TB 并重排）
  const directionToggle = page.getByRole('button', { name: '⇢', exact: true })
  await directionToggle.click()
  await expect(arrange).toBeEnabled({ timeout: 10_000 })
  // 再切回 LR（按钮随方向变为 ⇣）
  await page.getByRole('button', { name: '⇣', exact: true }).click()
  await expect(arrange).toBeEnabled({ timeout: 10_000 })

  // 缩放
  const zoomBefore = await page.locator('.er-canvas__zoom').textContent()
  await page.getByRole('button', { name: '＋' }).click()
  await expect(page.locator('.er-canvas__zoom')).not.toHaveText(zoomBefore!)

  // 适配 / 重置
  await page.getByRole('button', { name: '适配' }).click()
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: '重置' }).click()
  await page.waitForTimeout(200)

  // undo 按钮执行一次（TB 布局被撤销 → 文档变化）
  const docBefore = await page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    return JSON.stringify(useEditorStore().document)
  }, '/editor/src/stores/editor.ts')
  await page.getByRole('button', { name: '↶' }).click()
  const docAfter = await page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    return JSON.stringify(useEditorStore().document)
  }, '/editor/src/stores/editor.ts')
  expect(docAfter).not.toBe(docBefore)
})

test('toolbar buttons work with keyboard Enter and Space', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const chenButton = page.getByRole('button', { name: 'Chen 图' })
  await chenButton.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.chen-canvas__svg')).toBeVisible()

  // 键盘切回 relational（Space）
  const back = page.getByRole('button', { name: '关系型图' })
  await back.focus()
  await page.keyboard.press(' ')
  await expect(page.locator('.er-canvas__svg')).toBeVisible()
})

test('background drag still pans the canvas', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')
  const before = await page.locator(CANVAS).first().getAttribute('transform')

  const svg = page.locator('.er-canvas__svg')
  const box = await svg.boundingBox()
  expect(box).not.toBeNull()
  // 从空白处拖动（远离节点区域：右下角）
  await page.mouse.move(box!.x + box!.width - 30, box!.y + box!.height - 30)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width - 130, box!.y + box!.height - 100, { steps: 5 })
  await page.mouse.up()

  const after = await page.locator(CANVAS).first().getAttribute('transform')
  expect(after).not.toBe(before)
})

test('node drag moves exactly one entity (no pan interference)', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const positions = await page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    const doc = useEditorStore().document!
    return JSON.parse(JSON.stringify(doc.views.relational.positions)) as Record<
      string,
      { x: number; y: number }
    >
  }, '/editor/src/stores/editor.ts')

  const node = page.locator('.er-node').first()
  const box = await node.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + 8)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width / 2 + 80, box!.y + 8 + 60, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(200)

  const moved = await page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    const doc = useEditorStore().document!
    return JSON.parse(JSON.stringify(doc.views.relational.positions)) as Record<
      string,
      { x: number; y: number }
    >
  }, '/editor/src/stores/editor.ts')

  const ids = Object.keys(positions)
  const changed = ids.filter(
    (id) => positions[id]!.x !== moved[id]!.x || positions[id]!.y !== moved[id]!.y,
  )
  // 恰好一个实体移动，其他不动（拖动节点不触发 pan）
  expect(changed.length).toBe(1)
})

test('Ctrl+Z inside textarea does not undo the canvas', async ({ page }) => {
  await openSample(page, 'sql-to-er-diagram')

  const textarea = page.locator('textarea').first()
  await textarea.click()
  const docBefore = await page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    return JSON.stringify(useEditorStore().document)
  }, '/editor/src/stores/editor.ts')

  await textarea.press('Control+z')

  const docAfter = await page.evaluate(async (url) => {
    const { useEditorStore } = await import(url)
    return JSON.stringify(useEditorStore().document)
  }, '/editor/src/stores/editor.ts')
  expect(docAfter).toBe(docBefore)
})
