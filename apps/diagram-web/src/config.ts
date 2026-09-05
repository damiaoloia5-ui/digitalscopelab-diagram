import { resolvePublicConfig } from '@digitalscopelab/config'

/**
 * 应用公共配置（全 app 唯一环境变量入口，业务代码禁止直接读 import.meta.env）。
 * 开发缺省：API 同源走 Vite 代理，站点为本地地址。
 */
export const publicConfig = resolvePublicConfig({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_SITE_URL: import.meta.env.VITE_SITE_URL ?? 'http://localhost:5174',
})
