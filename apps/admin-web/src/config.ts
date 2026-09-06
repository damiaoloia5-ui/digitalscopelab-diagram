import { resolvePublicConfig } from '@digitalscopelab/config'

/** 应用公共配置（全 app 唯一环境变量入口） */
export const publicConfig = {
  ...resolvePublicConfig({
    VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
    // 开发缺省本地地址；生产缺省回退当前源（禁止把 localhost 打进产物）
    VITE_SITE_URL:
      import.meta.env.VITE_SITE_URL ??
      (import.meta.env.DEV ? 'http://localhost:5175' : window.location.origin),
  }),
  /** Blog 公开站地址（发布后「查看文章」跳转用）；开发缺省本地 3100，生产必须显式配置 */
  blogWebUrl: (
    import.meta.env.VITE_BLOG_WEB_URL ?? (import.meta.env.DEV ? 'http://localhost:3100' : '')
  ).replace(/\/+$/, ''),
}
