<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsButton, DsInput, DsLogo } from '@digitalscopelab/ui'

import { useAdminUserStore } from '@/stores/admin-user'

/** 管理后台登录（手机验证码；非 ADMIN 账户会被拒绝进入） */

const router = useRouter()
const adminStore = useAdminUserStore()

const phone = ref('')
const code = ref('')
const sending = ref(false)
const submitting = ref(false)
const countdown = ref(0)
const error = ref<string | null>(null)
const devHint = ref<string | null>(null)

let timer: ReturnType<typeof setInterval> | undefined

async function handleSend(): Promise<void> {
  if (!/^1[3-9]\d{9}$/.test(phone.value)) {
    error.value = '请输入正确的手机号'
    return
  }
  sending.value = true
  error.value = null
  try {
    const data = await adminStore.sendCode(phone.value)
    // devCode 提示仅存在于开发构建（生产构建经 DCE 剔除，服务端生产也不返回该字段）
    devHint.value =
      import.meta.env.DEV && data.devCode !== undefined ? `开发环境验证码：${data.devCode}` : null
    countdown.value = data.resendAfterSeconds
    timer = setInterval(() => {
      countdown.value -= 1
      if (countdown.value <= 0 && timer !== undefined) {
        clearInterval(timer)
        timer = undefined
      }
    }, 1000)
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '发送失败'
  } finally {
    sending.value = false
  }
}

async function handleLogin(): Promise<void> {
  submitting.value = true
  error.value = null
  try {
    await adminStore.login(phone.value, code.value)
    if (!adminStore.isAdmin) {
      error.value = '该账户不是管理员'
      await adminStore.logout()
      return
    }
    void router.replace('/')
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '登录失败'
  } finally {
    submitting.value = false
  }
}

onBeforeUnmount(() => {
  if (timer !== undefined) clearInterval(timer)
})
</script>

<template>
  <div class="login">
    <div class="login__card">
      <div class="login__brand">
        <DsLogo :show-text="false" :size="26" />
        <span class="login__title">DigitalScope Admin</span>
      </div>
      <h1 class="login__heading">管理后台登录</h1>
      <p class="login__desc">DigitalScopeLab 生态统一管理 · 仅限管理员账户（手机验证码登录）</p>

      <form class="login__form" @submit.prevent="handleLogin">
        <DsInput v-model="phone" label="手机号" type="tel" :maxlength="11" />
        <div class="login__row">
          <DsInput v-model="code" label="验证码" :maxlength="6" />
          <button
            type="button"
            class="login__send"
            :disabled="phone.length !== 11 || sending || countdown > 0"
            @click="handleSend"
          >
            {{ countdown > 0 ? `${countdown}s` : sending ? '发送中…' : '获取验证码' }}
          </button>
        </div>
        <p v-if="devHint !== null" class="login__dev">{{ devHint }}</p>
        <p v-if="error !== null" class="login__error" role="alert">{{ error }}</p>
        <DsButton type="submit" :disabled="!/^\d{6}$/.test(code) || submitting">
          {{ submitting ? '登录中…' : '登录' }}
        </DsButton>
      </form>
    </div>
  </div>
</template>

<style scoped>
.login {
  min-height: 100dvh;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(circle at 70% 20%, rgba(36, 86, 230, 0.08), transparent 50%),
    var(--ds-color-canvas);
  padding: 20px;
}

.login__card {
  width: 380px;
  max-width: 100%;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  box-shadow: var(--ds-shadow-md);
  padding: 28px;
}

.login__brand {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-bottom: 20px;
}

.login__title {
  font-size: 14px;
  font-weight: 700;
}

.login__heading {
  font-size: 19px;
}

.login__desc {
  margin: 6px 0 20px;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

.login__form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.login__row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.login__row > :first-child {
  flex: 1;
}

.login__send {
  flex: none;
  height: 40px;
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, var(--ds-color-primary) 36%, var(--ds-color-line));
  border-radius: 10px;
  background-color: var(--ds-color-primary-soft);
  color: var(--ds-color-primary-strong);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.login__send:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.login__dev {
  font-size: 12px;
  color: var(--ds-color-teal);
  font-family: var(--ds-font-mono);
}

.login__error {
  font-size: 12.5px;
  color: #b42318;
}
</style>
