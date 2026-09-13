import { defineConfig, devices } from '@playwright/test'

/**
 * 正式 E2E / 浏览器回归入口（T01）。
 *
 * 隔离策略：
 * - webServer 只启动本地 dev server（diagram-web:5174）；
 * - dev server 的 /config.js 被本地 runtime 配置覆盖（D16 修复），
 *   任何生产 API 基址不会进入页面；
 * - tests/e2e 中的 blockNetworkFixture 会把非 localhost 请求全部 abort，
 *   出现任何生产外联即测试失败（A03）。
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    // 审计环境对齐：应用默认语言跟随浏览器 locale，回归基线使用 zh-CN 断言文案
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @digitalscopelab/diagram-web dev --host localhost --port 5174',
      url: 'http://localhost:5174/editor/',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'pnpm --filter @digitalscopelab/main-web dev --host localhost --port 5173',
      url: 'http://localhost:5173/',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
