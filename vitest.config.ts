import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: {
      // diagram-web 的 @ 别名（app vite.config.ts 同步；main-web 无测试，暂不需要）
      '@': fileURLToPath(new URL('./apps/diagram-web/src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/*/src/**/*.test.ts', 'apps/diagram-web/src/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
  },
})
