<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsButton, DsDialog, DsInput } from '@digitalscopelab/ui'

import { useUserStore } from '@/stores/user'

/**
 * 登录对话框：短信验证码 / 手机密码 两种方式。
 * 微信扫码入口在 Phase 2 接入 Mock Provider 后开放。
 */

type LoginTab = 'sms' | 'password'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; success: [] }>()

const userStore = useUserStore()

const tab = ref<LoginTab>('sms')
const phone = ref('')
const smsCode = ref('')
const password = ref('')
const submitting = ref(false)
const sending = ref(false)
const resendCountdown = ref(0)
const formError = ref<string | undefined>(undefined)
const phoneError = ref<string | undefined>(undefined)

const phoneValid = computed(() => /^1[3-9]\d{9}$/.test(phone.value))
const canSubmitSms = computed(
  () => phoneValid.value && /^\d{6}$/.test(smsCode.value) && !submitting.value,
)
const canSubmitPassword = computed(
  () => phoneValid.value && password.value.length >= 8 && !submitting.value,
)

let countdownTimer: ReturnType<typeof setInterval> | undefined

watch(
  () => props.open,
  (open) => {
    if (open) {
      formError.value = undefined
      smsCode.value = ''
      password.value = ''
    }
  },
)

function switchTab(next: LoginTab): void {
  tab.value = next
  formError.value = undefined
}

function toApiClientError(error: unknown): ApiClientError {
  return error instanceof ApiClientError
    ? error
    : new ApiClientError('UNKNOWN', '登录失败，请稍后重试', 0)
}

async function handleSendCode(): Promise<void> {
  if (!phoneValid.value) {
    phoneError.value = '请输入正确的手机号'
    return
  }
  phoneError.value = undefined
  sending.value = true
  formError.value = undefined
  try {
    await userStore.sendSmsCode(phone.value)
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
    } else {
      await userStore.loginByPassword(phone.value, password.value)
    }
    emit('success')
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    submitting.value = false
  }
}

function handleClose(): void {
  if (countdownTimer !== undefined) {
    clearInterval(countdownTimer)
    countdownTimer = undefined
    resendCountdown.value = 0
  }
  emit('close')
}
</script>

<template>
  <DsDialog :open="open" title="登录 DigitalScopeLab" :width="400" @close="handleClose">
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
          短信验证码
        </button>
        <button
          type="button"
          class="login__tab"
          role="tab"
          :aria-selected="tab === 'password'"
          :class="{ 'login__tab--active': tab === 'password' }"
          @click="switchTab('password')"
        >
          手机密码
        </button>
        <button
          type="button"
          class="login__tab login__tab--disabled"
          role="tab"
          aria-disabled="true"
          disabled
        >
          微信扫码
          <span class="login__tab-flag">即将开放</span>
        </button>
      </div>

      <form class="login__form" @submit.prevent="handleLogin">
        <DsInput
          v-model="phone"
          label="手机号"
          type="tel"
          placeholder="11 位手机号"
          :maxlength="11"
          :error="phoneError"
          autocomplete="tel"
        />

        <div v-if="tab === 'sms'" class="login__field">
          <DsInput
            v-model="smsCode"
            label="验证码"
            placeholder="6 位数字"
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
                ? `${resendCountdown}s 后重发`
                : sending
                  ? '发送中…'
                  : '获取验证码'
            }}
          </button>
        </div>

        <DsInput
          v-else
          v-model="password"
          label="密码"
          type="password"
          placeholder="至少 8 位，含字母和数字"
          :maxlength="128"
          autocomplete="current-password"
        />

        <p v-if="formError" class="login__error" role="alert">{{ formError }}</p>

        <DsButton
          type="submit"
          class="login__submit"
          :disabled="tab === 'sms' ? !canSubmitSms : !canSubmitPassword"
        >
          {{ submitting ? '登录中…' : '登录 / 注册' }}
        </DsButton>

        <p class="login__hint">
          未注册的手机号验证通过后将自动创建账户；当前环境使用 Mock 短信通道。
        </p>
      </form>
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
  padding: 8px 6px;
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

.login__tab--disabled {
  cursor: default;
  color: var(--ds-color-text-muted);
}

.login__tab-flag {
  font-size: 10px;
  margin-left: 4px;
  border: 1px solid var(--ds-color-line);
  border-radius: 4px;
  padding: 0 4px;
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
</style>
