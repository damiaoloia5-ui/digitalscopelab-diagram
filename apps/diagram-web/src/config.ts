import { resolvePublicConfig } from '@digitalscopelab/config'

/**
 * 应用公共配置（全 app 唯一环境变量入口，业务代码禁止直接读 import.meta.env）。
 * 开发缺省：API 同源走 Vite 代理，站点为本地地址。
 */
const isLocalReview =
  typeof window !== 'undefined' &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)

/** 本地评审 QA 拓扑的 API 端口（与 open-local-review.ps1 的 api 标准端口一致） */
const LOCAL_REVIEW_API_BASE = 'http://localhost:3010'

const resolved = resolvePublicConfig({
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

// 本地评审 API 重写（登录注册 E2E 定位）：public/config.js 是生产规范值且
// resolvePublicConfig 中运行时配置优先于环境变量——localhost 下若不重写，
// 登录/云端保存等全部 API 调用会打到生产 api.digitalscopelab.com。
// hostname 判定（非 DEV 分支）保证 preview 模式同样生效、生产零变化；
// 显式设置 VITE_API_BASE_URL 时尊重开发者意图不覆盖。
if (isLocalReview && import.meta.env.VITE_API_BASE_URL === undefined) {
  resolved.apiBaseUrl = LOCAL_REVIEW_API_BASE
}

export const publicConfig = resolved
