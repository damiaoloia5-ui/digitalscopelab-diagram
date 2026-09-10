// INVESTIGATION ONLY. Independent red-baseline regressions; no product dependency changes.
import { defineConfig } from '../../../../../.diagram-audit-tools/node_modules/@playwright/test/index.mjs'
export default defineConfig({
  testDir: '.',
  testMatch: 'regressions.spec.mjs',
  workers: 1,
  retries: 0,
  timeout: 15000,
  outputDir: '../../../tmp/audit-playwright-results',
  reporter: [['list'], ['json', { outputFile: 'regression-results.json' }]],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 1366, height: 768 },
    locale: 'zh-CN',
    launchOptions: {
      executablePath:
        process.env.AUDIT_CHROMIUM ||
        'C:/Users/Lenovo/AppData/Local/ms-playwright/chromium-1232/chrome-win64/chrome.exe',
    },
  },
})
