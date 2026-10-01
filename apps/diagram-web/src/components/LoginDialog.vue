<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { WechatLoginPollData, WechatQrData } from '@digitalscopelab/types'
import { DsButton, DsDialog, DsInput, DsTag } from '@digitalscopelab/ui'

import { tracker } from '@digitalscopelab/analytics'

import { api } from '@/api'
import { useI18n } from '@/locales'
import { useUserStore } from '@/stores/user'

/**
 * 登录对话框：短信验证码 / 手机密码 / 微信扫码。
 * 微信在 Mock 渠道下提供"模拟扫码确认"按钮（服务端仅在非生产环境挂载该入口）。
 */

const { t } = useI18n()
type LoginTab = 'sms' | 'password' | 'wechat'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; success: [] }>()

const userStore = useUserStore()

interface AuthCapabilities {
  sms: { enabled: boolean; mock: boolean }
  wechat: { enabled: boolean; mock: boolean }
  email?: { enabled: boolean; mock: boolean }
}

const capabilities = ref<AuthCapabilities | null>(null)

onMounted(async () => {
  try {
    capabilities.value = await api.get<AuthCapabilities>('/api/v1/auth/capabilities')
  } catch {
    capabilities.value = null
  }
})

const tab = ref<LoginTab>('sms')
const phone = ref('')
const smsCode = ref('')
const password = ref('')
const submitting = ref(false)
const sending = ref(false)
const resendCountdown = ref(0)
const formError = ref<string | undefined>(undefined)
const phoneError = ref<string | undefined>(undefined)

const wechatQr = ref<WechatQrData | null>(null)
const wechatLoading = ref(false)

const phoneValid = computed(() => /^1[3-9]\d{9}$/.test(phone.value))
const canSubmitSms = computed(
  () => phoneValid.value && /^\d{6}$/.test(smsCode.value) && !submitting.value,
)
const canSubmitPassword = computed(
  () => phoneValid.value && password.value.length >= 8 && !submitting.value,
)

let countdownTimer: ReturnType<typeof setInterval> | undefined
let pollTimer: ReturnType<typeof setInterval> | undefined

watch(
  () => props.open,
  (open) => {
    if (open) {
      formError.value = undefined
      smsCode.value = ''
      password.value = ''
    } else {
      stopWechatPoll()
    }
  },
)

function switchTab(next: LoginTab): void {
  tab.value = next
  formError.value = undefined
  if (next === 'wechat') {
    void startWechatLogin()
  } else {
    stopWechatPoll()
  }
}

function toApiClientError(error: unknown): ApiClientError {
  return error instanceof ApiClientError
    ? error
    : new ApiClientError('UNKNOWN', t.value.auth.loginFailed, 0)
}

async function handleSendCode(): Promise<void> {
  if (!phoneValid.value) {
    phoneError.value = t.value.auth.invalidPhone
    return
  }
  phoneError.value = undefined
  sending.value = true
  formError.value = undefined
  try {
    const result = await userStore.sendSmsCode(phone.value)
    // Mock 短信通道（开发/评审环境）：验证码由接口随响应返回——自动回填，
    // 免去翻服务端日志；真实短信通道无 devCode 字段，行为不变
    if (typeof result.devCode === 'string' && /^\d{6}$/.test(result.devCode)) {
      smsCode.value = result.devCode
    }
    resendCountdown.value = 60
    countdownTimer = setInterval(() => {
      resendCountdown.value -= 1
      if (resendCountdown.value <= 0 && countdownTimer !== undefined) {
        clearInterval(countdownTimer)
        countdownTimer = undefined
      }
    }, 1000)
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    sending.value = false
  }
}

async function handleLogin(): Promise<void> {
  if (tab.value === 'sms' && !canSubmitSms.value) return
  if (tab.value === 'password' && !canSubmitPassword.value) return

  submitting.value = true
  formError.value = undefined
  try {
    if (tab.value === 'sms') {
      await userStore.loginBySmsCode(phone.value, smsCode.value)
      tracker().track({ type: 'login_success', props: { method: 'sms' } })
    } else {
      await userStore.loginByPassword(phone.value, password.value)
      tracker().track({ type: 'login_success', props: { method: 'password' } })
    }
    emit('success')
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    submitting.value = false
  }
}

async function startWechatLogin(): Promise<void> {
  wechatLoading.value = true
  wechatQr.value = null
  formError.value = undefined
  try {
    wechatQr.value = await api.post<WechatQrData>('/api/v1/auth/wechat/qrcode')
    stopWechatPoll()
    pollTimer = setInterval(() => void pollWechat(), 1500)
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    wechatLoading.value = false
  }
}

async function pollWechat(): Promise<void> {
  if (wechatQr.value === null) return
  try {
    const result = await api.post<WechatLoginPollData>('/api/v1/auth/wechat/poll', {
      ticket: wechatQr.value.ticket,
    })
    if (result.status === 'confirmed') {
      stopWechatPoll()
      await userStore.fetchMe()
      tracker().track({ type: 'login_success', props: { method: 'wechat' } })
      emit('success')
    }
  } catch (error) {
    stopWechatPoll()
    formError.value = toApiClientError(error).message
  }
}

async function simulateScanConfirm(): Promise<void> {
  if (wechatQr.value === null) return
  try {
    await api.post('/api/v1/auth/wechat/mock/confirm', { ticket: wechatQr.value.ticket })
  } catch (error) {
    formError.value = toApiClientError(error).message
  }
}

function stopWechatPoll(): void {
  if (pollTimer !== undefined) {
    clearInterval(pollTimer)
    pollTimer = undefined
  }
}

function refreshWechat(): void {
  void startWechatLogin()
}

function handleClose(): void {
  if (countdownTimer !== undefined) {
    clearInterval(countdownTimer)
    countdownTimer = undefined
    resendCountdown.value = 0
  }
  stopWechatPoll()
  emit('close')
}

onBeforeUnmount(() => {
  stopWechatPoll()
  if (countdownTimer !== undefined) clearInterval(countdownTimer)
})
</script>

<template>
  <DsDialog :open="open" :title="t.dialog.login.title" :width="400" @close="handleClose">
    <div class="login">
      <div class="login__tabs" role="tablist">
        <button
          type="button"
          class="login__tab"
          role="tab"
          :aria-selected="tab === 'sms'"
          :class="{ 'login__tab--active': tab === 'sms' }"
          @click="switchTab('sms')"
        >
          {{ t.dialog.login.tabSms }}
        </button>
        <button
          type="button"
          class="login__tab"
          role="tab"
          :aria-selected="tab === 'password'"
          :class="{ 'login__tab--active': tab === 'password' }"
          @click="switchTab('password')"
        >
          {{ t.dialog.login.tabPassword }}
        </button>
        <button
          type="button"
          class="login__tab"
          role="tab"
          :aria-selected="tab === 'wechat'"
          :class="{ 'login__tab--active': tab === 'wechat' }"
          @click="switchTab('wechat')"
        >
          {{ t.dialog.login.tabWechat }}
        </button>
      </div>

      <form v-if="tab !== 'wechat'" class="login__form" @submit.prevent="handleLogin">
        <DsInput
          v-model="phone"
          :label="t.auth.phone"
          type="tel"
          :placeholder="t.auth.phonePlaceholder"
          :maxlength="11"
          :error="phoneError"
          autocomplete="tel"
        />

        <div v-if="tab === 'sms'" class="login__field">
          <DsInput
            v-model="smsCode"
            :label="t.auth.code"
            :placeholder="t.auth.codePlaceholder"
            :maxlength="6"
            autocomplete="one-time-code"
          />
          <button
            type="button"
            class="login__send"
            :disabled="!phoneValid || sending || resendCountdown > 0"
            @click="handleSendCode"
          >
            {{
              resendCountdown > 0
                ? t.auth.resendIn.replace('{s}', String(resendCountdown))
                : sending
                  ? t.auth.sending
                  : t.auth.getCode
            }}
          </button>
        </div>

        <DsInput
          v-else
          v-model="password"
          :label="t.auth.password"
          type="password"
          :placeholder="t.auth.passwordPlaceholder"
          :maxlength="128"
          autocomplete="current-password"
        />

        <p v-if="formError" class="login__error" role="alert">{{ formError }}</p>

        <DsButton
          type="submit"
          class="login__submit"
          :disabled="tab === 'sms' ? !canSubmitSms : !canSubmitPassword"
        >
          {{ submitting ? t.auth.signingIn : t.auth.loginOrRegister }}
        </DsButton>

        <p class="login__hint">
          {{ t.dialog.login.hint }}
        </p>
      </form>

      <div v-else class="login__wechat">
        <div class="login__qr">
          <svg
            v-if="wechatQr !== null"
            class="login__qr-art"
            viewBox="0 0 64 64"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="6"
              y="6"
              width="22"
              height="22"
              rx="3"
              stroke="currentColor"
              stroke-width="3"
            />
            <rect
              x="36"
              y="6"
              width="22"
              height="22"
              rx="3"
              stroke="currentColor"
              stroke-width="3"
            />
            <rect
              x="6"
              y="36"
              width="22"
              height="22"
              rx="3"
              stroke="currentColor"
              stroke-width="3"
            />
            <path d="M36 36h8v8h-8zM48 48h10v10H48z" fill="currentColor" opacity="0.5" />
          </svg>
          <span v-else class="login__qr-loading">{{ wechatLoading ? t.auth.generating : '' }}</span>
        </div>

        <template v-if="wechatQr !== null">
          <p class="login__wechat-tip">{{ t.dialog.login.wechatTip }}</p>
          <code class="login__wechat-ticket" :title="wechatQr.qrPayload">
            {{ wechatQr.ticket.slice(0, 18) }}…
          </code>
          <DsTag v-if="wechatQr.mock" tone="warning">{{ t.dialog.login.mockTag }}</DsTag>
          <DsButton v-if="wechatQr.mock" variant="secondary" size="sm" @click="simulateScanConfirm">
            {{ t.auth.mockConfirm }}
          </DsButton>
          <button type="button" class="login__wechat-refresh" @click="refreshWechat">
            {{ t.dialog.login.refreshQr }}
          </button>
        </template>

        <p v-if="formError" class="login__error" role="alert">{{ formError }}</p>
      </div>
    </div>
  </DsDialog>
</template>

<style scoped>
.login__tabs {
  display: flex;
  gap: 4px;
  padding: 3px;
  background-color: var(--ds-color-canvas);
  border-radius: 10px;
  margin-bottom: 18px;
}

.login__tab {
  flex: 1;
  padding: 8px 4px;
  border: none;
  border-radius: 8px;
  background: none;
  font-size: 13px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.login__tab--active {
  background-color: var(--ds-color-surface);
  color: var(--ds-color-text);
  box-shadow: var(--ds-shadow-sm);
}

.login__form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.login__field {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.login__field > :first-child {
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
  transition: opacity 0.15s ease;
}

.login__send:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.login__error {
  font-size: 12.5px;
  color: #b42318;
  line-height: 1.5;
}

.login__submit {
  margin-top: 4px;
  width: 100%;
}

.login__hint {
  font-size: 12px;
  color: var(--ds-color-text-muted);
  line-height: 1.6;
  text-align: center;
}

.login__wechat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 8px 0 4px;
}

.login__qr {
  width: 148px;
  height: 148px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-md);
  color: var(--ds-color-text-secondary);
  background-color: var(--ds-color-canvas);
}

.login__qr-art {
  width: 92px;
  height: 92px;
}

.login__qr-loading {
  font-size: 13px;
  color: var(--ds-color-text-muted);
}

.login__wechat-tip {
  font-size: 13.5px;
  color: var(--ds-color-text-secondary);
}

.login__wechat-ticket {
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
  background-color: var(--ds-color-canvas);
  border: 1px dashed var(--ds-color-line);
  border-radius: 6px;
  padding: 3px 8px;
}

.login__wechat-refresh {
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--ds-color-primary);
  cursor: pointer;
}

.login__wechat-refresh:hover {
  text-decoration: underline;
}
</style>
