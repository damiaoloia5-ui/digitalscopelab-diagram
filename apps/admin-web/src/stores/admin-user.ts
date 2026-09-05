import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { AuthSessionData, PublicUser, SendCodeData } from '@digitalscopelab/types'

import { api } from '@/api'

/** 管理后台会话状态（复用统一账户体系，ADMIN 角色方可进入） */

export const useAdminUserStore = defineStore('admin-user', () => {
  const user = ref<PublicUser | null>(null)
  const initialized = ref(false)
  /**
   * 开发验证码提示（仅 development：服务端只在 development/test 返回该字段；
   * 生产构建经 import.meta.env.DEV 门控 + DCE 剔除，产物不含该逻辑）。
   */
  const devHint = ref<string | null>(null)

  const isAdmin = computed(() => user.value?.role === 'ADMIN')

  async function fetchMe(): Promise<void> {
    try {
      const data = await api.get<AuthSessionData>('/api/v1/auth/me')
      user.value = data.user
    } catch {
      user.value = null
    } finally {
      initialized.value = true
    }
  }

  async function sendCode(phone: string): Promise<SendCodeData> {
    const data = await api.post<SendCodeData>('/api/v1/auth/sms/send', { phone })
    if (import.meta.env.DEV && data.devCode !== undefined) {
      devHint.value = data.devCode
    }
    return data
  }

  async function login(phone: string, code: string): Promise<void> {
    const data = await api.post<AuthSessionData>('/api/v1/auth/sms/login', { phone, code })
    user.value = data.user
  }

  async function logout(): Promise<void> {
    await api.post('/api/v1/auth/logout')
  }

  return { user, initialized, isAdmin, fetchMe, sendCode, devHint, login, logout }
})
