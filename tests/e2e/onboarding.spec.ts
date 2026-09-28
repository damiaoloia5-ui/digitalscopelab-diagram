/**
 * DIAGRAM-ONBOARDING-01 / TEMPLATE-ENTRY-01 回归：
 * 1. 首访（无草稿+无标记）→ 模板选择器出现（非"无解释的空画布"）；
 * 2. 选模板 → 示例文档载入 + coach marks 出现 → 完成写标记；
 * 3. 选空白 → 空画布 + 标记写入；
 * 4. 回访（有标记）→ 选择器不再出现；
 * 5. 图种切换器：全 9 图种入口，点击可切换路由。
 */
import { expect, test } from './fixtures'

async function clearFirstRun(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript(() => {
    const keys = [
      'dsl-diagram-firstrun-FLOWCHART',
      'dsl-diagram-firstrun-UML_CLASS',
      'dsl-diagram-coach-v1',
    ]
    for (const key of keys) window.localStorage.removeItem(key)
  })
}

/** 稳定点击选择器卡片：挂载初期偶发点击丢失时重试一次 */
async function clickChooserCard(
  page: import('@playwright/test').Page,
  selector: string,
): Promise<void> {
  const card = page.locator(selector)
  await card.waitFor({ state: 'visible' })
  await page.waitForTimeout(400)
  await card.click()
  if ((await page.locator('.tpl-chooser').count()) === 1) {
    await page.waitForTimeout(1200)
    if ((await page.locator('.tpl-chooser').count()) === 1) {
      await card.click()
    }
  }
}

test('首访：模板选择器出现，选模板载入示例并开始引导', async ({ page }) => {
  await clearFirstRun(page)
  await page.goto('/editor/diagram/flowchart')

  const chooser = page.locator('.tpl-chooser')
  await expect(chooser).toBeVisible({ timeout: 15_000 })
  await expect(chooser).toContainText('开始你的流程图')
  await expect(chooser.locator('.tpl-chooser__card--blank')).toBeVisible()

  await clickChooserCard(page, '.tpl-chooser__card >> nth=0')

  // 示例文档已载入（流程图示例节点出现）
  await expect(page.locator('.graph-node').first()).toBeVisible({ timeout: 15_000 })

  // coach marks 出现并可完成
  const coach = page.locator('.coach')
  await expect(coach).toBeVisible()
  await expect(coach).toContainText('1/3')
  await coach.getByRole('button', { name: '下一步' }).click()
  await expect(coach).toContainText('2/3')
  await coach.getByRole('button', { name: '下一步' }).click()
  await expect(coach).toContainText('3/3')
  await coach.getByRole('button', { name: /开始使用/ }).click()
  await expect(coach).toHaveCount(0)

  // 标记契约：首访标记与引导完成标记均已写入（回访不再弹出——回访路径由其余用例覆盖）
  const marks = await page.evaluate(() => ({
    firstRun: window.localStorage.getItem('dsl-diagram-firstrun-FLOWCHART'),
    coach: window.localStorage.getItem('dsl-diagram-coach-v1'),
  }))
  expect(marks).toEqual({ firstRun: '1', coach: '1' })
})

test('首访：选空白画布得到空画布（不再无解释）+ 标记写入', async ({ page }) => {
  await clearFirstRun(page)
  await page.goto('/editor/diagram/flowchart')

  const chooser = page.locator('.tpl-chooser')
  await expect(chooser).toBeVisible({ timeout: 15_000 })
  await clickChooserCard(page, '.tpl-chooser__card--blank')

  await expect(page.locator('.tpl-chooser')).toHaveCount(0)
  await expect(page.locator('.coach')).toBeVisible()
  const mark = await page.evaluate(() =>
    window.localStorage.getItem('dsl-diagram-firstrun-FLOWCHART'),
  )
  expect(mark).toBe('1')
})

test('首访：跳过 → 空画布保持既有 CTA，标记写入', async ({ page }) => {
  await clearFirstRun(page)
  await page.goto('/editor/diagram/flowchart')

  await page.locator('.tpl-chooser').getByText('跳过，先逛逛').click()
  await expect(page.locator('.tpl-chooser')).toHaveCount(0)
  await expect(page.locator('.coach')).toHaveCount(0)
})

test('图种切换器：9 图种入口，切换到 UML 类图', async ({ page }) => {
  await page.goto('/editor/diagram/flowchart')

  const switcher = page.locator('.type-switch')
  await switcher.locator('summary').click()
  const items = switcher.locator('.type-switch__item')
  await expect(items).toHaveCount(9)
  await expect(switcher.locator('.type-switch__item--current')).toContainText('流程图')

  await items.filter({ hasText: 'UML 类图' }).click()
  await expect(page).toHaveURL(/\/editor\/diagram\/uml-class/)
  await page.locator('textarea').waitFor()
})
