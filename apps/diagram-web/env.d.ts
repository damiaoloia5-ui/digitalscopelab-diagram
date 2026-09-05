/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 主站地址（缺省：开发环境指向本地 5173，生产环境回退当前站点根路径） */
  readonly VITE_MAIN_WEB_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
