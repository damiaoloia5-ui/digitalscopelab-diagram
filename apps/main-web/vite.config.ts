import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'

/**
 * 本地开发隔离（D16 修复）：dev server 拦截 /config.js，注入本地 runtime 配置。
 * 生产构建（apply: 'serve' 不参与 build）继续使用 public/config.js 生产值，
 * Staging/Production 部署模型（ADR-018）不受影响。
 */
function localDevRuntimeConfig(): Plugin {
  return {
    name: 'local-dev-runtime-config',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0] ?? ''
        if (path !== '/config.js') {
          next()
          return
        }
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8')
        // environment 必须显式为 development；apiBaseUrl/siteUrl 不设置，
        // 使 resolvePublicConfig 回退到构建期 env 缺省（同源 /api 走 Vite 代理）。
        res.end("window.__DIGITALSCOPE_CONFIG__ = { environment: 'development' }\n")
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), localDevRuntimeConfig()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
    },
  },
})
