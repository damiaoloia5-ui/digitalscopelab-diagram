import { resolvePublicConfig } from '@digitalscopelab/config'

/**
 * 应用公共配置（全 app 唯一环境变量入口，业务代码禁止直接读 import.meta.env）。
 * 开发缺省：API 同源走 Vite 代理，站点为本地地址。
 */
const isLocalReview =
  typeof window !== 'undefined' &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)

export const publicConfig = resolvePublicConfig({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  // 本地评审（dev 或 preview，hostname 判定）→ 编辑器实际端口 3601；
  // 生产回退当前源（禁止把 localhost 打进产物）
  VITE_SITE_URL:
    import.meta.env.VITE_SITE_URL ??
    (isLocalReview
      ? 'http://localhost:3601'
      : typeof window !== 'undefined'
        ? window.location.origin
        : ''),
})
