import { resolvePublicConfig } from '@digitalscopelab/config'

/**
 * 应用公共配置（全 app 唯一环境变量入口，业务代码禁止直接读 import.meta.env）。
 * 开发缺省：API 同源走 Vite 代理，站点为本地地址。
 */
export const publicConfig = resolvePublicConfig({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  // 开发缺省本地地址；生产缺省回退当前源（禁止把 localhost 打进产物）
  VITE_SITE_URL:
    import.meta.env.VITE_SITE_URL ??
    (import.meta.env.DEV ? 'http://localhost:5174' : window.location.origin),
})
