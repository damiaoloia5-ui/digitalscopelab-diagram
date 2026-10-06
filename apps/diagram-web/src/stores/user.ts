import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import type { AuthSessionData, PublicIdentity, SendCodeData } from '@digitalscopelab/types'

import { api } from '@/api'

/**
 * 当前登录用户状态。
 * initialized 用于区分「尚未查询」与「已确认未登录」。
 */

export const useUserStore = defineStore('user', () => {
  const user = ref<AuthSessionData['user'] | null>(null)
  const identities = ref<PublicIdentity[]>([])
  const initialized = ref(false)

  const isLoggedIn = computed(() => user.value !== null)
  const phoneMasked = computed(
    () => identities.value.find((item) => item.provider === 'PHONE')?.identifier,
  )

  async function fetchMe(): Promise<void> {
    try {
      const data = await api.get<AuthSessionData>('/api/v1/auth/me')
      user.value = data.user
      identities.value = data.identities
    } catch {
      user.value = null
      identities.value = []
    } finally {
      initialized.value = true
    }
  }

  async function sendSmsCode(phone: string): Promise<SendCodeData> {
    return api.post<SendCodeData>('/api/v1/auth/sms/send', { phone })
  }

  async function loginBySmsCode(phone: string, code: string): Promise<void> {
    await api.post<AuthSessionData>('/api/v1/auth/sms/login', { phone, code })
    await fetchMe()
  }

  async function loginByPassword(phone: string, password: string): Promise<void> {
    await api.post<AuthSessionData>('/api/v1/auth/password/login', { phone, password })
    await fetchMe()
  }

  /** AUTH-V2 〇-0：用户名+密码登录（AUTH-V2 A2：连续失败后须附带图形验证码） */
  async function loginByUsername(
    username: string,
    password: string,
    captcha?: { id?: string; answer?: string },
  ): Promise<void> {
    const body: Record<string, unknown> = { username, password }
    if (captcha?.id !== undefined && captcha.answer !== undefined && captcha.answer.length > 0) {
      body.captcha = { id: captcha.id, answer: captcha.answer }
    }
    await api.post<AuthSessionData>('/api/v1/auth/username/login', body)
    await fetchMe()
  }

  /** AUTH-V2 B1：邮箱验证码登录（国际轨，登录即注册） */
  async function loginByEmailCode(email: string, code: string): Promise<void> {
    await api.post<AuthSessionData>('/api/v1/auth/email/login', { email, code })
    await fetchMe()
  }

  /** AUTH-V2 〇-0：用户名+密码注册（登录即会话） */
  async function registerByUsername(input: {
    username: string
    password: string
    displayName?: string
  }): Promise<void> {
    await api.post<AuthSessionData>('/api/v1/auth/username/register', input)
    await fetchMe()
  }

  /**
   * 登出（W1.1/C09 · P-A1 纪律）：服务端会话销毁失败（网络/会话已过期 401）
   * 不得阻塞本地清理——先请求后清理，请求吞错（Cookie 随过期自然失效；
   * 服务端孤儿会话按 TTL 回收），保证界面始终回到诚实的游客态。
   */
  async function logout(): Promise<void> {
    try {
      await api.post('/api/v1/auth/logout')
    } catch {
      /* 服务端不可达或会话已失效：本地态照清 */
    }
    user.value = null
    identities.value = []
  }

  return {
    user,
    identities,
    initialized,
    isLoggedIn,
    phoneMasked,
    fetchMe,
    sendSmsCode,
    loginBySmsCode,
    loginByPassword,
    loginByUsername,
    loginByEmailCode,
    registerByUsername,
    logout,
  }
})
