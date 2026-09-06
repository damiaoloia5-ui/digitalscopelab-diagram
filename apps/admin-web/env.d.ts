/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 统一 API 基地址；空/缺省 = 同源（开发环境由 Vite 代理转发） */
  readonly VITE_API_BASE_URL?: string
  /** Blog 公开站地址（发布后查看文章）；空 = 未配置（隐藏外链入口） */
  readonly VITE_BLOG_WEB_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** 由 vite.config.ts 的 define 注入：生产构建的构建时刻 */
declare const __BUILD_TIMESTAMP__: string
