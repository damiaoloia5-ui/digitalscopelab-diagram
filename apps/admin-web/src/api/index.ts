import { createApiClient } from '@digitalscopelab/api-client'

import { publicConfig } from '@/config'

/** 统一 API 客户端：开发同源代理；生产来自 VITE_API_BASE_URL */
export const api = createApiClient({ baseUrl: publicConfig.apiBaseUrl })
