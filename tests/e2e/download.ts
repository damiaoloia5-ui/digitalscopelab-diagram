import { readFileSync } from 'node:fs'

import type { Download } from '@playwright/test'

/**
 * 读取浏览器下载产物的文本内容（导出回归共用辅助）。
 * 使用 Playwright 管理的下载临时文件路径（download.path()），
 * 测试自身不构造任何可执行命令或外部路径。
 */
export async function downloadText(download: Download): Promise<string> {
  const path = await download.path()
  if (path === null) throw new Error('download path unavailable')
  return readFileSync(path, 'utf8')
}
