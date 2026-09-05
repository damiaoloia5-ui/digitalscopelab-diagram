import { resolvePublicConfig } from '@digitalscopelab/config'

/** 应用公共配置（全 app 唯一环境变量入口） */
export const publicConfig = resolvePublicConfig({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_SITE_URL: import.meta.env.VITE_SITE_URL ?? 'http://localhost:5175',
})
