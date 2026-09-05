/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Diagram 产品入口地址（缺省：开发环境指向本地 5174，生产环境回退主站根路径） */
  readonly VITE_DIAGRAM_WEB_URL?: string
  /** 统一 API 基地址；空/缺省 = 同源（开发环境由 Vite 代理转发） */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
