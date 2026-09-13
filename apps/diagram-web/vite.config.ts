import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'

/**
 * 本地开发隔离（D16 修复）：dev server 拦截 /config.js，注入本地 runtime 配置。
 * 注意 Vite 会把 index.html 中的 src="/config.js" 重写为 base 前缀（/editor/config.js），
 * 两个路径都必须拦截，否则页面会读到 public/config.js 的生产值。
 * 生产构建（apply: 'serve' 不参与 build）继续使用 public/config.js 生产值，
 * Staging/Production 部署模型（ADR-018）不受影响。
 */
function localDevRuntimeConfig(): Plugin {
  return {
    name: 'local-dev-runtime-config',
    apply: 'serve',
    configureServer(server) {
      const devConfigPaths = new Set(['/config.js', '/editor/config.js'])
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0] ?? ''
        if (!devConfigPaths.has(path)) {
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
  // Phase 5（ADR-020/022）：Diagram 编辑器整站挂 /editor 子路径，
  // diagram.digitalscopelab.com 根路径由 Diagram Landing（apps/main-web）承担
  base: '/editor/',
  plugins: [vue(), localDevRuntimeConfig()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5174,
    proxy: {
      '/api': 'http://localhost:3000',
      '/health': 'http://localhost:3000',
    },
  },
})
