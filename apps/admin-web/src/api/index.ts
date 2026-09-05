import { createApiClient } from '@digitalscopelab/api-client'

/** 统一 API 客户端：默认同源（开发环境经 Vite 代理转发到 api-server） */
export const api = createApiClient({ baseUrl: import.meta.env.VITE_API_BASE_URL ?? '' })
