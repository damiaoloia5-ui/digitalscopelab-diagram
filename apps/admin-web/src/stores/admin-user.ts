import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { AuthSessionData, PublicUser, SendCodeData } from '@digitalscopelab/types'

import { api } from '@/api'

/** 管理后台会话状态（复用统一账户体系，ADMIN 角色方可进入） */

export const useAdminUserStore = defineStore('admin-user', () => {
  const user = ref<PublicUser | null>(null)
  const initialized = ref(false)
  /** 登录后用于提示管理员的 devCode（仅 development 由服务端返回） */
  let lastDevCode: string | undefined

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
    lastDevCode = data.devCode
    return data
  }

  function devCode(): string | undefined {
    return lastDevCode
  }

  async function login(phone: string, code: string): Promise<void> {
    const data = await api.post<AuthSessionData>('/api/v1/auth/sms/login', { phone, code })
    user.value = data.user
  }

  async function logout(): Promise<void> {
    await api.post('/api/v1/auth/logout')
    user.value = null
  }

  return { user, initialized, isAdmin, fetchMe, sendCode, devCode, login, logout }
})
