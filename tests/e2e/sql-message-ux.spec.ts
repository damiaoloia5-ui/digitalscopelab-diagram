/**
 * SQL-MESSAGE-UX-01 回归：解析反馈的分组呈现与双语。
 * 1. dump 场景：SET/INSERT/DELIMITER 折叠为「已安全忽略」info，不再是错误墙；
 * 2. schema-gap（ALTER MODIFY）以 warning 呈现（不冒充成功）；
 * 3. 结构统计行（X 张表）可见；
 * 4. en 树：解析反馈区域零 CJK 字符。
 */
import type { Page } from '@playwright/test'

import { expect, test } from './fixtures'

const DUMP_SQL = `SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
INSERT INTO seed VALUES (1);
DELIMITER ;;
CREATE TABLE student (
  id BIGINT NOT NULL,
  name VARCHAR(40) NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB;
CREATE TABLE course (
  id BIGINT NOT NULL,
  student_id BIGINT NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk FOREIGN KEY (student_id) REFERENCES student(id)
) ENGINE=InnoDB;
ALTER TABLE course MODIFY COLUMN id INT;
LOCK TABLES student WRITE;
UNLOCK TABLES;
SET FOREIGN_KEY_CHECKS = 1;`

async function fillAndGenerate(page: Page): Promise<void> {
  await page.goto('/editor/sql-to-er-diagram')
  const textarea = page.locator('textarea').first()
  await textarea.waitFor()
  await textarea.fill(DUMP_SQL)
  await page.getByRole('button', { name: /^(生成 ER 图|Generate ER diagram)/ }).click()
  await page.locator('.er-canvas__svg').waitFor({ state: 'visible' })
}

test('zh：dump 语句折叠为「已安全忽略」，schema-gap 为需关注，统计行可见', async ({ page }) => {
  await fillAndGenerate(page)

  // 结构统计行
  await expect(page.getByText(/2 张表/)).toBeVisible()

  // info 折叠组（SET×3 + INSERT + DELIMITER + LOCK + UNLOCK = 7）
  const ignored = page.locator('.sql-summary__group--info summary')
  await expect(ignored).toBeVisible()
  await expect(ignored).toContainText('已安全忽略（7）')

  // warning：ALTER MODIFY → 需关注
  const warning = page.locator('.sql-summary__group--warning .sql-summary__group-title')
  await expect(warning).toContainText('需关注（1）')

  // 零 fatal：dump 不再是红色错误墙
  await expect(page.locator('.sql-summary__group--fatal')).toHaveCount(0)

  // 展开折叠组可见明细（双语模板渲染，非 core 兜底）
  await ignored.click()
  await expect(page.locator('.sql-summary__group--info li').first()).toContainText('SET')
})

test('en：解析反馈区域零 CJK 字符', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('dsl-diagram-locale', 'en-US')
  })
  await fillAndGenerate(page)

  const stats = page.locator('.sql-summary__stats')
  await expect(stats).toBeVisible()
  await expect(stats).toContainText('2 tables')

  await expect(page.locator('.sql-summary__group--fatal')).toHaveCount(0)
  const warning = page.locator('.sql-summary__group--warning .sql-summary__group-title')
  await expect(warning).toContainText('Needs attention (1)')

  const ignored = page.locator('.sql-summary__group--info summary')
  await expect(ignored).toContainText('Safely ignored (7)')
  await ignored.click()
  await expect(page.locator('.sql-summary__group--info li').first()).toContainText('SET')

  // 整个解析反馈区域不含 CJK（含展开后的明细）
  const cjk = await page
    .locator('.workbench__issues')
    .evaluate((el) => /[\u4e00-\u9fff]/.test(el.textContent ?? ''))
  expect(cjk, 'en 树解析反馈不得包含中文字符').toBe(false)
})
