<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { WechatLoginPollData, WechatQrData } from '@digitalscopelab/types'
import { DsButton, DsDialog, DsInput, DsTag } from '@digitalscopelab/ui'

import { tracker } from '@digitalscopelab/analytics'

import { api } from '@/api'
import { publicConfig } from '@/config'
import { useI18n } from '@/locales'
import { useUserStore } from '@/stores/user'

/**
 * 登录/注册对话框（AUTH-V2 A6：双轨分段 + capabilities 驱动）。
 *
 * - 国内轨：短信验证码 / 微信扫码（渠道未接入时按 capabilities 自动隐藏）；
 * - 国际轨：邮箱验证码 / GitHub OAuth；
 * - 密码页签（用户名+密码）两轨共用；连续失败 ≥3 次服务端要求图形验证码；
 * - 注册成功 → 软约束绑定引导（不阻断，密码丢失无法找回的权衡在注册时明示）。
 */

const { t } = useI18n()
const router = useRouter()

type LoginTrack = 'domestic' | 'international'
type LoginTab = 'sms' | 'wechat' | 'password' | 'email' | 'github'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; success: [] }>()

const userStore = useUserStore()

const TRACK_STORAGE_KEY = 'dsl-login-track'

interface AuthCapabilities {
  sms?: { enabled: boolean; mock: boolean }
  wechat?: { enabled: boolean; mock: boolean }
  email?: { enabled: boolean; mock: boolean }
  github?: { enabled: boolean }
}

const capabilities = ref<AuthCapabilities | null>(null)

function initialTrack(): LoginTrack {
  if (typeof window === 'undefined') return 'domestic'
  return window.localStorage.getItem(TRACK_STORAGE_KEY) === 'international'
    ? 'international'
    : 'domestic'
}

const track = ref<LoginTrack>(initialTrack())
const tab = ref<LoginTab>('password')

const showSms = computed(() => capabilities.value?.sms?.enabled === true)
const showWechat = computed(() => capabilities.value?.wechat?.enabled === true)
const showEmail = computed(() => capabilities.value?.email?.enabled === true)
const showGithub = computed(() => capabilities.value?.github?.enabled === true)

function defaultTabFor(next: LoginTrack): LoginTab {
  if (next === 'domestic') {
    if (showSms.value) return 'sms'
    if (showWechat.value) return 'wechat'
    return 'password'
  }
  if (showEmail.value) return 'email'
  if (showGithub.value) return 'github'
  return 'password'
}

const visibleTabs = computed<LoginTab[]>(() =>
  track.value === 'domestic'
    ? ([showSms.value ? 'sms' : null, showWechat.value ? 'wechat' : null, 'password'].filter(
        (item): item is LoginTab => item !== null,
      ) as LoginTab[])
    : ([showEmail.value ? 'email' : null, showGithub.value ? 'github' : null, 'password'].filter(
        (item): item is LoginTab => item !== null,
      ) as LoginTab[]),
)

const tabLabels: Record<LoginTab, () => string> = {
  sms: () => t.value.dialog.login.tabSms,
  wechat: () => t.value.dialog.login.tabWechat,
  password: () => t.value.dialog.login.tabPasswordUsername,
  email: () => t.value.dialog.login.tabEmail,
  github: () => t.value.dialog.login.tabGithub,
}

async function loadCapabilities(): Promise<void> {
  try {
    capabilities.value = await api.get<AuthCapabilities>('/api/v1/auth/capabilities')
    if (tab.value === 'sms' && !showSms.value) tab.value = defaultTabFor(track.value)
    if (tab.value === 'wechat' && !showWechat.value) tab.value = defaultTabFor(track.value)
    if (tab.value === 'email' && !showEmail.value) tab.value = defaultTabFor(track.value)
    if (tab.value === 'github' && !showGithub.value) tab.value = defaultTabFor(track.value)
  } catch {
    capabilities.value = null
  }
}

void loadCapabilities()

/* ---------------- 短信（国内轨） ---------------- */

const phone = ref('')
const smsCode = ref('')
const sending = ref(false)
const resendCountdown = ref(0)
const phoneError = ref<string | undefined>(undefined)
let countdownTimer: ReturnType<typeof setInterval> | undefined

const phoneValid = computed(() => /^1[3-9]\d{9}$/.test(phone.value))
const canSubmitSms = computed(
  () => phoneValid.value && /^\d{6}$/.test(smsCode.value) && !submitting.value,
)

async function handleSendSms(): Promise<void> {
  if (!phoneValid.value) {
    phoneError.value = t.value.auth.invalidPhone
    return
  }
  phoneError.value = undefined
  sending.value = true
  formError.value = undefined
  try {
    await userStore.sendSmsCode(phone.value)
    startCountdown()
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    sending.value = false
  }
}

function startCountdown(): void {
  resendCountdown.value = 60
  if (countdownTimer !== undefined) clearInterval(countdownTimer)
  countdownTimer = setInterval(() => {
    resendCountdown.value -= 1
    if (resendCountdown.value <= 0 && countdownTimer !== undefined) {
      clearInterval(countdownTimer)
      countdownTimer = undefined
    }
  }, 1000)
}

async function handleSmsLogin(): Promise<void> {
  submitting.value = true
  formError.value = undefined
  try {
    await userStore.loginBySmsCode(phone.value, smsCode.value)
    tracker().track({ type: 'login_success', props: { method: 'sms' } })
    emit('success')
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    submitting.value = false
  }
}

/* ---------------- 邮箱验证码（国际轨） ---------------- */

const email = ref('')
const emailCode = ref('')
const emailSending = ref(false)
const emailCountdown = ref(0)
const emailError = ref<string | undefined>(undefined)
let emailCountdownTimer: ReturnType<typeof setInterval> | undefined

const emailValid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value))
const canSubmitEmail = computed(
  () => emailValid.value && /^\d{6}$/.test(emailCode.value) && !submitting.value,
)

async function handleSendEmail(): Promise<void> {
  if (!emailValid.value) {
    emailError.value = t.value.auth.invalidEmail
    return
  }
  emailError.value = undefined
  emailSending.value = true
  formError.value = undefined
  try {
    await api.post('/api/v1/auth/email/login-send', { email: email.value })
    emailCountdown.value = 60
    if (emailCountdownTimer !== undefined) clearInterval(emailCountdownTimer)
    emailCountdownTimer = setInterval(() => {
      emailCountdown.value -= 1
      if (emailCountdown.value <= 0 && emailCountdownTimer !== undefined) {
        clearInterval(emailCountdownTimer)
        emailCountdownTimer = undefined
      }
    }, 1000)
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    emailSending.value = false
  }
}

async function handleEmailLogin(): Promise<void> {
  submitting.value = true
  formError.value = undefined
  try {
    await userStore.loginByEmailCode(email.value, emailCode.value)
    tracker().track({ type: 'login_success', props: { method: 'email' } })
    emit('success')
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    submitting.value = false
  }
}

/* ---------------- GitHub（国际轨，整页跳转） ---------------- */

function startGithubLogin(): void {
  const base = publicConfig.apiBaseUrl
  window.location.href = `${base}/api/v1/auth/github/start`
}

/* ---------------- 微信（国内轨） ---------------- */

const wechatQr = ref<WechatQrData | null>(null)
const wechatLoading = ref(false)
let pollTimer: ReturnType<typeof setInterval> | undefined

async function startWechatLogin(): Promise<void> {
  wechatLoading.value = true
  try {
    wechatQr.value = await api.post<WechatQrData>('/api/v1/auth/wechat/qrcode')
    stopWechatPoll()
    pollTimer = setInterval(() => void pollWechatLogin(), 1500)
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    wechatLoading.value = false
  }
}

async function pollWechatLogin(): Promise<void> {
  if (wechatQr.value === null) return
  try {
    const result = await api.post<WechatLoginPollData>('/api/v1/auth/wechat/poll', {
      ticket: wechatQr.value.ticket,
    })
    if (result.status === 'confirmed') {
      stopWechatPoll()
      tracker().track({ type: 'login_success', props: { method: 'wechat' } })
      emit('success')
    }
  } catch (error) {
    stopWechatPoll()
    formError.value = toApiClientError(error).message
  }
}

async function simulateWechatConfirm(): Promise<void> {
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

/* ---------------- 用户名+密码（两轨共用）+ 图形验证码 ---------------- */

type FormMode = 'login' | 'register'
const mode = ref<FormMode>('login')

const username = ref('')
const password = ref('')
const confirmPassword = ref('')
const nickname = ref('')
const usernameError = ref<string | undefined>(undefined)

const usernameValid = computed(() => /^[a-zA-Z][a-zA-Z0-9_]{2,23}$/.test(username.value))
const passwordValid = computed(() => password.value.length >= 8)
const confirmMatch = computed(
  () =>
    mode.value === 'login' ||
    (password.value.length > 0 && password.value === confirmPassword.value),
)
const canSubmitPassword = computed(
  () =>
    usernameValid.value &&
    passwordValid.value &&
    confirmMatch.value &&
    !submitting.value &&
    (mode.value === 'login' || nickname.value.trim().length <= 40) &&
    (!captchaRequired.value || captchaAnswer.value.trim().length > 0),
)

/* 图形验证码：服务端连续失败 ≥3 次后强制（CAPTCHA_REQUIRED / details.captchaRequired） */
interface CaptchaChallenge {
  id: string
  svg: string
}
const captcha = ref<CaptchaChallenge | null>(null)
const captchaAnswer = ref('')
const captchaRequired = ref(false)
const captchaLoading = ref(false)

async function loadCaptcha(): Promise<void> {
  captchaLoading.value = true
  try {
    const data = await api.post<CaptchaChallenge>('/api/v1/auth/captcha')
    captcha.value = data
    captchaAnswer.value = ''
  } catch {
    captcha.value = null
  } finally {
    captchaLoading.value = false
  }
}

function requireCaptchaFromError(error: ApiClientError): void {
  const details = error.details as { captchaRequired?: boolean } | undefined
  if (error.code === 'CAPTCHA_REQUIRED' || details?.captchaRequired === true) {
    captchaRequired.value = true
    if (captcha.value === null) void loadCaptcha()
  }
}

async function handlePasswordSubmit(): Promise<void> {
  if (!canSubmitPassword.value) return

  submitting.value = true
  formError.value = undefined
  try {
    if (mode.value === 'register') {
      await userStore.registerByUsername({
        username: username.value,
        password: password.value,
        displayName: nickname.value.trim().length > 0 ? nickname.value.trim() : undefined,
      })
      tracker().track({ type: 'register_success', props: { method: 'username' } })
      registerSuccess.value = true
    } else {
      await userStore.loginByUsername(username.value, password.value, {
        id: captcha.value?.id,
        answer: captchaAnswer.value.trim(),
      })
      tracker().track({ type: 'login_success', props: { method: 'username' } })
      emit('success')
    }
  } catch (error) {
    const clientError = toApiClientError(error)
    formError.value = clientError.message
    requireCaptchaFromError(clientError)
  } finally {
    submitting.value = false
  }
}

/* ---------------- 注册成功 → 软约束绑定引导 ---------------- */

const registerSuccess = ref(false)

function goBind(): void {
  emit('success')
  void router.push('/account')
}

/* ---------------- 对话框开合与通用 ---------------- */

const submitting = ref(false)
const formError = ref<string | undefined>(undefined)

function switchTrack(next: LoginTrack): void {
  track.value = next
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(TRACK_STORAGE_KEY, next)
  }
  tab.value = defaultTabFor(next)
  formError.value = undefined
  stopWechatPoll()
}

function switchTab(next: LoginTab): void {
  tab.value = next
  formError.value = undefined
  if (next === 'wechat') {
    void startWechatLogin()
  } else {
    stopWechatPoll()
  }
}

function switchMode(next: FormMode): void {
  mode.value = next
  formError.value = undefined
  usernameError.value = undefined
}

function toApiClientError(error: unknown): ApiClientError {
  return error instanceof ApiClientError
    ? error
    : new ApiClientError('UNKNOWN', t.value.auth.loginFailed, 0)
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      formError.value = undefined
      usernameError.value = undefined
      password.value = ''
      confirmPassword.value = ''
      registerSuccess.value = false
      captchaRequired.value = false
      captcha.value = null
      captchaAnswer.value = ''
      tab.value = defaultTabFor(track.value)
      // GitHub 回调失败的返回标记（login=github_error）
      if (typeof window !== 'undefined' && window.location.search.includes('login=github_error')) {
        formError.value = t.value.dialog.login.githubError
        window.history.replaceState(null, '', window.location.pathname)
      }
    } else {
      stopWechatPoll()
    }
  },
)

onBeforeUnmount(() => {
  stopWechatPoll()
  if (countdownTimer !== undefined) clearInterval(countdownTimer)
  if (emailCountdownTimer !== undefined) clearInterval(emailCountdownTimer)
})
</script>

<template>
  <DsDialog :open="open" :title="t.dialog.login.title" :width="400" @close="emit('close')">
    <div class="login">
      <!-- 注册成功：软约束绑定引导 -->
      <template v-if="registerSuccess">
        <div class="login__registered">
          <h3 class="login__registered-title">{{ t.dialog.login.registerSuccessTitle }}</h3>
          <p class="login__registered-hint">{{ t.dialog.login.registerBindHint }}</p>
          <div class="login__registered-actions">
            <DsButton @click="goBind">{{ t.dialog.login.goBind }}</DsButton>
            <DsButton variant="ghost" @click="emit('success')">
              {{ t.dialog.login.bindLater }}
            </DsButton>
          </div>
        </div>
      </template>

      <template v-else>
        <!-- 双轨分段器 -->
        <div class="login__track" role="tablist" :aria-label="t.dialog.login.trackLabel">
          <button
            type="button"
            class="login__track-btn"
            role="tab"
            :aria-selected="track === 'domestic'"
            :class="{ 'login__track-btn--active': track === 'domestic' }"
            @click="switchTrack('domestic')"
          >
            {{ t.dialog.login.trackDomestic }}
          </button>
          <button
            type="button"
            class="login__track-btn"
            role="tab"
            :aria-selected="track === 'international'"
            :class="{ 'login__track-btn--active': track === 'international' }"
            @click="switchTrack('international')"
          >
            {{ t.dialog.login.trackInternational }}
          </button>
        </div>

        <!-- 页签（按 capabilities 过滤） -->
        <div v-if="visibleTabs.length > 1" class="login__tabs" role="tablist">
          <button
            v-for="item in visibleTabs"
            :key="item"
            type="button"
            class="login__tab"
            role="tab"
            :aria-selected="tab === item"
            :class="{ 'login__tab--active': tab === item }"
            @click="switchTab(item)"
          >
            {{ tabLabels[item]() }}
          </button>
        </div>

        <!-- 短信验证码（国内） -->
        <form v-if="tab === 'sms'" class="login__form" @submit.prevent="handleSmsLogin">
          <DsInput
            v-model="phone"
            :label="t.auth.phone"
            type="tel"
            :placeholder="t.auth.phonePlaceholder"
            :maxlength="11"
            autocomplete="tel"
          />
          <div class="login__field">
            <div class="login__code-row">
              <DsInput
                v-model="smsCode"
                :label="t.auth.smsCodeLabel"
                :placeholder="t.auth.codePlaceholder"
                :maxlength="6"
                autocomplete="one-time-code"
              />
              <button
                type="button"
                class="login__send"
                :disabled="!phoneValid || sending || resendCountdown > 0"
                @click="handleSendSms"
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
            <p v-if="phoneError" class="login__field-error">{{ phoneError }}</p>
            <p class="login__note">{{ t.dialog.login.hint }}</p>
          </div>
          <p v-if="formError !== undefined" class="login__error" role="alert">{{ formError }}</p>
          <DsButton type="submit" class="login__submit" :disabled="!canSubmitSms || submitting">
            {{ submitting ? t.auth.signingIn : t.auth.loginOrRegister }}
          </DsButton>
        </form>

        <!-- 邮箱验证码（国际） -->
        <form v-else-if="tab === 'email'" class="login__form" @submit.prevent="handleEmailLogin">
          <DsInput
            v-model="email"
            :label="t.auth.email"
            type="email"
            :placeholder="t.auth.emailPlaceholder"
            :maxlength="128"
            autocomplete="email"
          />
          <div class="login__field">
            <div class="login__code-row">
              <DsInput
                v-model="emailCode"
                :label="t.auth.emailCodeLabel"
                :placeholder="t.auth.codePlaceholder"
                :maxlength="6"
                autocomplete="one-time-code"
              />
              <button
                type="button"
                class="login__send"
                :disabled="!emailValid || emailSending || emailCountdown > 0"
                @click="handleSendEmail"
              >
                {{
                  emailCountdown > 0
                    ? t.auth.resendIn.replace('{s}', String(emailCountdown))
                    : emailSending
                      ? t.auth.sending
                      : t.auth.getCode
                }}
              </button>
            </div>
            <p v-if="emailError" class="login__field-error">{{ emailError }}</p>
            <p class="login__note">{{ t.dialog.login.emailHint }}</p>
          </div>
          <p v-if="formError !== undefined" class="login__error" role="alert">{{ formError }}</p>
          <DsButton type="submit" class="login__submit" :disabled="!canSubmitEmail || submitting">
            {{ submitting ? t.auth.signingIn : t.auth.loginOrRegister }}
          </DsButton>
        </form>

        <!-- GitHub（国际） -->
        <div v-else-if="tab === 'github'" class="login__github">
          <p class="login__note">{{ t.dialog.login.githubHint }}</p>
          <p v-if="formError !== undefined" class="login__error" role="alert">{{ formError }}</p>
          <DsButton class="login__submit" @click="startGithubLogin">
            {{ t.dialog.login.githubLoginButton }}
          </DsButton>
        </div>

        <!-- 微信扫码（国内） -->
        <div v-else-if="tab === 'wechat'" class="login__wechat">
          <template v-if="wechatQr !== null">
            <p class="login__note">{{ t.dialog.login.wechatTip }}</p>
            <code class="login__wechat-ticket">{{ wechatQr.ticket.slice(0, 18) }}…</code>
            <DsTag v-if="wechatQr.mock" tone="warning">{{ t.dialog.login.mockTag }}</DsTag>
            <DsButton
              v-if="wechatQr.mock"
              variant="secondary"
              size="sm"
              @click="simulateWechatConfirm"
            >
              {{ t.auth.mockConfirm }}
            </DsButton>
            <span class="login__wechat-waiting">{{ t.auth.waitingConfirm }}</span>
          </template>
          <p v-else class="login__note">
            {{ wechatLoading ? t.auth.generating : t.dialog.login.refreshQr }}
          </p>
          <p v-if="formError !== undefined" class="login__error" role="alert">{{ formError }}</p>
        </div>

        <!-- 用户名+密码（两轨共用） -->
        <template v-else>
          <div class="login__tabs" role="tablist">
            <button
              type="button"
              class="login__tab"
              role="tab"
              :aria-selected="mode === 'login'"
              :class="{ 'login__tab--active': mode === 'login' }"
              @click="switchMode('login')"
            >
              {{ t.dialog.login.tabLogin }}
            </button>
            <button
              type="button"
              class="login__tab"
              role="tab"
              :aria-selected="mode === 'register'"
              :class="{ 'login__tab--active': mode === 'register' }"
              @click="switchMode('register')"
            >
              {{ t.dialog.login.tabRegister }}
            </button>
          </div>

          <form class="login__form" @submit.prevent="handlePasswordSubmit">
            <DsInput
              v-model="username"
              :label="t.auth.username"
              type="text"
              :placeholder="t.auth.usernamePlaceholder"
              :maxlength="24"
              autocomplete="username"
            />

            <div class="login__field">
              <DsInput
                v-model="password"
                :label="t.auth.password"
                type="password"
                :placeholder="t.auth.passwordPlaceholder"
                :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
              />
            </div>

            <template v-if="mode === 'register'">
              <div class="login__field">
                <DsInput
                  v-model="confirmPassword"
                  :label="t.auth.confirmPassword"
                  type="password"
                  :placeholder="t.auth.passwordPlaceholder"
                  autocomplete="new-password"
                />
              </div>
              <div class="login__field">
                <DsInput
                  v-model="nickname"
                  :label="t.auth.nicknameOptional"
                  type="text"
                  :placeholder="t.auth.nicknamePlaceholder"
                  :maxlength="40"
                />
              </div>
              <p class="login__note">{{ t.dialog.login.registerNote }}</p>
            </template>

            <!-- 图形验证码（连续失败后出现） -->
            <div v-if="captchaRequired" class="login__captcha">
              <div
                v-if="captcha !== null"
                class="login__captcha-svg"
                role="img"
                :aria-label="t.auth.captchaLabel"
                v-html="captcha.svg"
              ></div>
              <DsButton variant="ghost" size="sm" :disabled="captchaLoading" @click="loadCaptcha">
                {{ t.auth.captchaRefresh }}
              </DsButton>
              <DsInput
                v-model="captchaAnswer"
                :label="t.auth.captchaLabel"
                :placeholder="t.auth.captchaPlaceholder"
                :maxlength="4"
              />
            </div>

            <p v-if="formError !== undefined" class="login__error" role="alert">{{ formError }}</p>

            <DsButton
              type="submit"
              class="login__submit"
              :disabled="!canSubmitPassword || submitting"
            >
              {{
                submitting
                  ? t.auth.signingIn
                  : mode === 'login'
                    ? t.auth.loginOrRegister
                    : t.auth.registerButton
              }}
            </DsButton>
          </form>
        </template>
      </template>
    </div>
  </DsDialog>
</template>

<style scoped>
.login {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.login__track {
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  background-color: var(--ds-color-canvas);
}

.login__track-btn {
  flex: 1;
  padding: 7px 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  font-size: 13.5px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.login__track-btn--active {
  background-color: var(--ds-color-surface);
  color: var(--ds-color-primary-strong);
  box-shadow: 0 1px 4px rgb(15 23 42 / 8%);
}

.login__tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  background-color: var(--ds-color-canvas);
}

.login__tab {
  flex: 1;
  padding: 7px 0;
  border: none;
  border-radius: 7px;
  background: transparent;
  font-size: 13.5px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.login__tab--active {
  background-color: var(--ds-color-surface);
  color: var(--ds-color-primary-strong);
  box-shadow: 0 1px 4px rgb(15 23 42 / 8%);
}

.login__form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.login__field {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.login__code-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.login__code-row > :first-child {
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

.login__note {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ds-color-text-muted);
}

.login__field-error {
  margin: 0;
  font-size: 12.5px;
  color: #b42318;
}

.login__error {
  margin: 0;
  font-size: 12.5px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: 8px;
  padding: 8px 12px;
}

.login__submit {
  margin-top: 4px;
  width: 100%;
}

.login__captcha {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px dashed var(--ds-color-line);
  border-radius: 10px;
}

.login__captcha-svg {
  align-self: center;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  overflow: hidden;
  line-height: 0;
}

.login__captcha-svg :deep(svg) {
  display: block;
}

.login__wechat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
}

.login__wechat-ticket {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
}

.login__wechat-waiting {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.login__github {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.login__registered {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 8px 4px;
}

.login__registered-title {
  margin: 0;
  font-size: 16px;
  color: var(--ds-color-text);
}

.login__registered-hint {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ds-color-text-muted);
}

.login__registered-actions {
  display: flex;
  gap: 10px;
}
</style>
