/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 主站地址（缺省：开发环境指向本地 5173，生产环境回退当前站点根路径） */
  readonly VITE_MAIN_WEB_URL?: string
  /** 统一 API 基地址；空/缺省 = 同源（开发环境由 Vite 代理转发） */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
