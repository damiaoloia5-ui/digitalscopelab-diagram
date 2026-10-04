<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { PublicIdentity, WechatBindPollData, WechatQrData } from '@digitalscopelab/types'
import { DsButton, DsCard, DsDialog, DsInput, DsTag } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import { api } from '@/api'
import { publicConfig } from '@/config'
import DiagramLayout from '@/layouts/DiagramLayout.vue'
import { useI18n } from '@/locales'
import { useUserStore } from '@/stores/user'

/**
 * 账号中心：资料、登录身份（绑定/解绑）、密码。
 */

const { t, locale } = useI18n()
const userStore = useUserStore()

const loginOpen = ref(false)
const actionError = ref<string | undefined>(undefined)

/* ---------- 资料 ---------- */

const profileForm = reactive({ displayName: '' })
const profileSaving = ref(false)
const profileSaved = ref(false)
const profileEditing = ref(false)

const displayNameInitial = computed(() =>
  (userStore.user?.displayName ?? t.value.common.avatarFallback).slice(0, 1),
)
const memberSince = computed(() => {
  const createdAt = userStore.user?.createdAt
  if (createdAt === undefined) return ''
  return new Date(createdAt).toLocaleDateString(locale.value)
})

function startEditProfile(): void {
  profileForm.displayName = userStore.user?.displayName ?? ''
  profileEditing.value = true
  profileSaved.value = false
}

async function saveProfile(): Promise<void> {
  const name = profileForm.displayName.trim()
  if (name.length < 1 || name.length > 24) {
    actionError.value = t.value.pages.account.nicknameInvalid
    return
  }
  profileSaving.value = true
  actionError.value = undefined
  try {
    await api.patch('/api/v1/auth/profile', { displayName: name })
    await userStore.fetchMe()
    profileEditing.value = false
    profileSaved.value = true
  } catch (error) {
    actionError.value = toErrorMessage(error)
  } finally {
    profileSaving.value = false
  }
}

/* ---------- 身份列表 ---------- */

const providerLabels = computed<Record<PublicIdentity['provider'], string>>(() => ({
  USERNAME: t.value.auth.username,
  PHONE: t.value.auth.phone,
  WECHAT: t.value.auth.wechat,
  EMAIL: t.value.auth.email,
  GITHUB: t.value.auth.github,
}))

const bindDialogOpen = ref(false)
const bindProvider = ref<'PHONE' | 'EMAIL'>('PHONE')
const bindIdentifier = ref('')
const bindCode = ref('')
const bindSending = ref(false)
const bindSubmitting = ref(false)
const bindCountdown = ref(0)
let bindCountdownTimer: ReturnType<typeof setInterval> | undefined

const hasPhone = computed(() => userStore.identities.some((item) => item.provider === 'PHONE'))
const hasEmail = computed(() => userStore.identities.some((item) => item.provider === 'EMAIL'))
const hasWechat = computed(() => userStore.identities.some((item) => item.provider === 'WECHAT'))
const hasGithub = computed(() => userStore.identities.some((item) => item.provider === 'GITHUB'))

/** GitHub 绑定为整页 OAuth 跳转（回调成功后经编辑器返回账号中心） */
function startGithubBind(): void {
  window.location.href = `${publicConfig.apiBaseUrl}/api/v1/auth/github/start?bind=1`
}

function openBindDialog(provider: 'PHONE' | 'EMAIL'): void {
  bindProvider.value = provider
  bindIdentifier.value = ''
  bindCode.value = ''
  actionError.value = undefined
  bindDialogOpen.value = true
}

async function sendBindCode(): Promise<void> {
  if (bindProvider.value === 'PHONE' && !/^1[3-9]\d{9}$/.test(bindIdentifier.value)) {
    actionError.value = t.value.auth.invalidPhone
    return
  }
  if (bindProvider.value === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bindIdentifier.value)) {
    actionError.value = t.value.auth.invalidEmail
    return
  }
  bindSending.value = true
  actionError.value = undefined
  try {
    // 手机绑定走需登录的 bind-send（服务端签发 purpose=BIND 的验证码）；
    // /sms/send 是游客登录码端点，body 指定 purpose 会被剥离，绑定确认必失败
    const path =
      bindProvider.value === 'PHONE' ? '/api/v1/auth/sms/bind-send' : '/api/v1/auth/email/send'
    const body =
      bindProvider.value === 'PHONE'
        ? { phone: bindIdentifier.value }
        : { email: bindIdentifier.value }
    await api.post(path, body)
    bindCountdown.value = 60
    bindCountdownTimer = setInterval(() => {
      bindCountdown.value -= 1
      if (bindCountdown.value <= 0 && bindCountdownTimer !== undefined) {
        clearInterval(bindCountdownTimer)
        bindCountdownTimer = undefined
      }
    }, 1000)
  } catch (error) {
    actionError.value = toErrorMessage(error)
  } finally {
    bindSending.value = false
  }
}

async function confirmBind(): Promise<void> {
  bindSubmitting.value = true
  actionError.value = undefined
  try {
    await api.post('/api/v1/auth/identities/bind', {
      provider: bindProvider.value,
      identifier: bindIdentifier.value,
      code: bindCode.value,
    })
    bindDialogOpen.value = false
    await userStore.fetchMe()
  } catch (error) {
    actionError.value = toErrorMessage(error)
  } finally {
    bindSubmitting.value = false
  }
}

async function unbind(identity: PublicIdentity): Promise<void> {
  actionError.value = undefined
  try {
    await api.delete(`/api/v1/auth/identities/${identity.id}`)
    await userStore.fetchMe()
  } catch (error) {
    actionError.value = toErrorMessage(error)
  }
}

/* ---------- 微信绑定 ---------- */

const wechatBinding = ref(false)
const wechatQr = ref<WechatQrData | null>(null)
let wechatBindTimer: ReturnType<typeof setInterval> | undefined

async function startWechatBind(): Promise<void> {
  wechatBinding.value = true
  actionError.value = undefined
  try {
    wechatQr.value = await api.post<WechatQrData>('/api/v1/auth/wechat/bind/qrcode')
    stopWechatBindPoll()
    wechatBindTimer = setInterval(() => void pollWechatBind(), 1500)
  } catch (error) {
    actionError.value = toErrorMessage(error)
  } finally {
    wechatBinding.value = false
  }
}

async function pollWechatBind(): Promise<void> {
  if (wechatQr.value === null) return
  try {
    const result = await api.post<WechatBindPollData>('/api/v1/auth/wechat/bind/poll', {
      ticket: wechatQr.value.ticket,
    })
    if (result.status === 'bound') {
      stopWechatBindPoll()
      wechatQr.value = null
      await userStore.fetchMe()
    }
  } catch (error) {
    stopWechatBindPoll()
    actionError.value = toErrorMessage(error)
  }
}

async function simulateWechatConfirm(): Promise<void> {
  if (wechatQr.value === null) return
  try {
    await api.post('/api/v1/auth/wechat/mock/confirm', { ticket: wechatQr.value.ticket })
  } catch (error) {
    actionError.value = toErrorMessage(error)
  }
}

function stopWechatBindPoll(): void {
  if (wechatBindTimer !== undefined) {
    clearInterval(wechatBindTimer)
    wechatBindTimer = undefined
  }
}

/* ---------- 密码 ---------- */

const passwordForm = reactive({ current: '', fresh: '', code: '' })
const passwordSaving = ref(false)
const passwordMessage = ref<string | undefined>(undefined)
const passwordHas = computed(() => userStore.identities.some((item) => item.hasPassword))
/** 首设验证码通道：EMAIL 优先、PHONE 回退（与服务端 send-bound-code 同序；AUTH-V2 C1） */
const firstSetChannel = computed<'email' | 'sms' | null>(() => {
  if (hasEmail.value) return 'email'
  if (hasPhone.value) return 'sms'
  return null
})
const passwordCodeSending = ref(false)
const passwordCodeCountdown = ref(0)
let passwordCodeTimer: ReturnType<typeof setInterval> | undefined

async function sendPasswordCode(): Promise<void> {
  passwordCodeSending.value = true
  actionError.value = undefined
  try {
    await api.post('/api/v1/auth/password/send-bound-code')
    passwordCodeCountdown.value = 60
    if (passwordCodeTimer !== undefined) clearInterval(passwordCodeTimer)
    passwordCodeTimer = setInterval(() => {
      passwordCodeCountdown.value -= 1
      if (passwordCodeCountdown.value <= 0 && passwordCodeTimer !== undefined) {
        clearInterval(passwordCodeTimer)
        passwordCodeTimer = undefined
      }
    }, 1000)
  } catch (error) {
    actionError.value = toErrorMessage(error)
  } finally {
    passwordCodeSending.value = false
  }
}

async function savePassword(): Promise<void> {
  passwordSaving.value = true
  passwordMessage.value = undefined
  actionError.value = undefined
  try {
    const body: Record<string, string> = { newPassword: passwordForm.fresh }
    if (passwordHas.value) body.currentPassword = passwordForm.current
    else if (firstSetChannel.value === 'email') body.emailCode = passwordForm.code
    else body.smsCode = passwordForm.code
    await api.put('/api/v1/auth/password', body)
    passwordMessage.value = passwordHas.value
      ? t.value.pages.account.passwordUpdatedMsg
      : t.value.pages.account.passwordSetMsg
    passwordForm.current = ''
    passwordForm.fresh = ''
    passwordForm.code = ''
    await userStore.fetchMe()
  } catch (error) {
    actionError.value = toErrorMessage(error)
  } finally {
    passwordSaving.value = false
  }
}

/* ---------- 通用 ---------- */

function toErrorMessage(error: unknown): string {
  return error instanceof ApiClientError ? error.message : t.value.common.operationFailed
}

onBeforeUnmount(() => {
  stopWechatBindPoll()
  if (bindCountdownTimer !== undefined) clearInterval(bindCountdownTimer)
  if (passwordCodeTimer !== undefined) clearInterval(passwordCodeTimer)
})
</script>

<template>
  <DiagramLayout>
    <template v-if="!userStore.initialized">
      <div class="account-loading">{{ t.common.loading }}</div>
    </template>

    <template v-else-if="!userStore.isLoggedIn">
      <div class="account-empty">
        <h1 class="account-empty__title">{{ t.nav.account }}</h1>
        <p class="account-empty__desc">{{ t.pages.account.emptyDesc }}</p>
        <DsButton @click="loginOpen = true">{{ t.auth.loginOrRegister }}</DsButton>
      </div>
      <LoginDialog :open="loginOpen" @close="loginOpen = false" @success="loginOpen = false" />
    </template>

    <template v-else>
      <div class="account">
        <header class="account__header">
          <div class="account__who">
            <span class="account__avatar" aria-hidden="true">{{ displayNameInitial }}</span>
            <div>
              <h1 class="account__name">{{ userStore.user?.displayName }}</h1>
              <p class="account__since">
                <DsTag>{{
                  userStore.user?.role === 'ADMIN'
                    ? t.pages.account.roleAdmin
                    : t.pages.account.roleMember
                }}</DsTag>
                <span v-if="memberSince"
                  >{{ t.pages.account.memberSincePrefix }} {{ memberSince }}</span
                >
              </p>
            </div>
          </div>
        </header>

        <p v-if="actionError" class="account__error" role="alert">{{ actionError }}</p>

        <div class="account__grid">
          <!-- 资料 -->
          <DsCard class="account__panel">
            <div class="account__panel-head">
              <h2 class="account__panel-title">{{ t.pages.account.profile }}</h2>
              <DsButton v-if="!profileEditing" variant="ghost" size="sm" @click="startEditProfile">
                {{ t.common.edit }}
              </DsButton>
            </div>
            <form v-if="profileEditing" class="account__form" @submit.prevent="saveProfile">
              <DsInput
                v-model="profileForm.displayName"
                :label="t.pages.account.nicknameLabel"
                :maxlength="24"
              />
              <div class="account__form-actions">
                <DsButton type="submit" size="sm" :disabled="profileSaving">
                  {{ profileSaving ? t.common.saving : t.common.save }}
                </DsButton>
                <DsButton variant="ghost" size="sm" @click="profileEditing = false">{{
                  t.common.cancel
                }}</DsButton>
              </div>
            </form>
            <p v-else-if="profileSaved" class="account__panel-text account__panel-ok">
              {{ t.common.savedOk }}
            </p>
            <p v-else class="account__panel-text">{{ userStore.user?.displayName }}</p>
          </DsCard>

          <!-- 登录身份 -->
          <DsCard class="account__panel account__panel--wide">
            <div class="account__panel-head">
              <h2 class="account__panel-title">{{ t.pages.account.identities }}</h2>
              <div class="account__bind-actions">
                <DsButton
                  v-if="!hasPhone"
                  variant="secondary"
                  size="sm"
                  @click="openBindDialog('PHONE')"
                >
                  {{ t.pages.account.bindPhone }}
                </DsButton>
                <DsButton
                  v-if="!hasWechat"
                  variant="secondary"
                  size="sm"
                  :disabled="wechatBinding"
                  @click="startWechatBind"
                >
                  {{ wechatBinding ? t.auth.generating : t.pages.account.bindWechat }}
                </DsButton>
                <DsButton
                  v-if="!hasEmail"
                  variant="secondary"
                  size="sm"
                  @click="openBindDialog('EMAIL')"
                >
                  {{ t.pages.account.bindEmail }}
                </DsButton>
                <DsButton v-if="!hasGithub" variant="secondary" size="sm" @click="startGithubBind">
                  {{ t.pages.account.bindGithub }}
                </DsButton>
              </div>
            </div>

            <div v-if="wechatQr !== null" class="account__wechat-box">
              <code class="account__wechat-ticket">{{ wechatQr.ticket.slice(0, 18) }}…</code>
              <DsTag tone="warning">{{ t.auth.mockChannel }}</DsTag>
              <DsButton variant="secondary" size="sm" @click="simulateWechatConfirm">
                {{ t.auth.mockConfirm }}
              </DsButton>
              <span class="account__wechat-tip">{{ t.auth.waitingConfirm }}</span>
            </div>

            <ul class="account__identities">
              <li
                v-for="identity in userStore.identities"
                :key="identity.id"
                class="account__identity"
              >
                <div class="account__identity-info">
                  <span class="account__identity-provider">{{
                    providerLabels[identity.provider]
                  }}</span>
                  <code class="account__identity-value">{{ identity.identifier }}</code>
                  <DsTag v-if="identity.hasPassword" tone="info">{{
                    t.pages.account.passwordSetTag
                  }}</DsTag>
                </div>
                <button
                  type="button"
                  class="account__unbind"
                  :data-identity="identity.provider"
                  @click="unbind(identity)"
                >
                  {{ t.pages.account.unbind }}
                </button>
              </li>
            </ul>
            <p class="account__panel-note">
              {{ t.pages.account.identitiesNote }}
            </p>
          </DsCard>

          <!-- 密码 -->
          <DsCard class="account__panel account__panel--wide">
            <div class="account__panel-head">
              <h2 class="account__panel-title">
                {{
                  passwordHas ? t.pages.account.changePassword : t.pages.account.setPasswordTitle
                }}
              </h2>
            </div>
            <form class="account__form" @submit.prevent="savePassword">
              <DsInput
                v-if="passwordHas"
                v-model="passwordForm.current"
                :label="t.pages.account.currentPassword"
                type="password"
                :maxlength="128"
                autocomplete="current-password"
              />
              <template v-else-if="firstSetChannel !== null">
                <p class="account__panel-note">
                  {{
                    firstSetChannel === 'email'
                      ? t.pages.account.passwordEmailNote
                      : t.pages.account.passwordSmsNote
                  }}
                </p>
                <div class="account__code-row">
                  <DsInput
                    v-model="passwordForm.code"
                    :label="
                      firstSetChannel === 'email' ? t.auth.emailCodeLabel : t.auth.smsCodeLabel
                    "
                    :maxlength="6"
                  />
                  <button
                    type="button"
                    class="account__send"
                    :disabled="passwordCodeSending || passwordCodeCountdown > 0"
                    @click="sendPasswordCode"
                  >
                    {{
                      passwordCodeCountdown > 0
                        ? t.auth.resendIn.replace('{s}', String(passwordCodeCountdown))
                        : passwordCodeSending
                          ? t.auth.sending
                          : t.auth.getCode
                    }}
                  </button>
                </div>
              </template>
              <p v-else class="account__panel-note">
                {{ t.pages.account.passwordNoChannelNote }}
              </p>
              <DsInput
                v-model="passwordForm.fresh"
                :label="t.pages.account.newPassword"
                type="password"
                :placeholder="t.auth.passwordPlaceholder"
                :maxlength="128"
                autocomplete="new-password"
              />
              <div class="account__form-actions">
                <DsButton
                  type="submit"
                  size="sm"
                  :disabled="
                    passwordSaving ||
                    passwordForm.fresh.length < 8 ||
                    (!passwordHas && firstSetChannel === null)
                  "
                >
                  {{ passwordSaving ? t.common.submitting : t.common.save }}
                </DsButton>
                <span v-if="passwordMessage" class="account__panel-ok">{{ passwordMessage }}</span>
              </div>
            </form>
          </DsCard>
        </div>
      </div>
    </template>
  </DiagramLayout>
  <!-- 绑定手机号 / 邮箱对话框 -->
  <DsDialog
    :open="bindDialogOpen"
    :title="bindProvider === 'PHONE' ? t.pages.account.bindPhone : t.pages.account.bindEmail"
    :width="380"
    @close="bindDialogOpen = false"
  >
    <div class="account__bind-dialog">
      <DsInput
        v-model="bindIdentifier"
        :label="bindProvider === 'PHONE' ? t.auth.phone : t.auth.email"
        :type="bindProvider === 'PHONE' ? 'tel' : 'email'"
        :maxlength="bindProvider === 'PHONE' ? 11 : 128"
      />
      <div class="account__form">
        <div class="login-field-row">
          <DsInput
            v-model="bindCode"
            :label="t.auth.code"
            :placeholder="t.auth.codePlaceholder"
            :maxlength="6"
          />
          <button
            type="button"
            class="account__send"
            :disabled="bindIdentifier.length === 0 || bindSending || bindCountdown > 0"
            @click="sendBindCode"
          >
            {{
              bindCountdown > 0
                ? t.auth.resendIn.replace('{s}', String(bindCountdown))
                : bindSending
                  ? t.auth.sending
                  : t.auth.getCode
            }}
          </button>
        </div>
        <p v-if="actionError" class="account__error" role="alert">{{ actionError }}</p>
        <DsButton
          type="button"
          class="account__bind-submit"
          :disabled="!/^\d{6}$/.test(bindCode) || bindSubmitting"
          @click="confirmBind"
        >
          {{ bindSubmitting ? t.pages.account.binding : t.pages.account.confirmBind }}
        </DsButton>
      </div>
    </div>
  </DsDialog>
</template>

<style scoped>
.account {
  max-width: 760px;
  margin: 0 auto;
  padding: 36px 0 72px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.account-loading,
.account-empty {
  min-height: 50vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--ds-color-text-secondary);
}

.account-empty__title {
  font-size: 22px;
  color: var(--ds-color-text);
}

.account-empty__desc {
  font-size: 14px;
}

.account__header {
  display: flex;
  align-items: center;
}

.account__who {
  display: flex;
  align-items: center;
  gap: 14px;
}

.account__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--ds-color-primary), #2fb3a0);
  color: #fff;
  font-size: 20px;
  font-weight: 650;
}

.account__name {
  font-size: 19px;
}

.account__since {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

.account__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
}

.account__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
}

.account__panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}

.account__panel-title {
  font-size: 15px;
}

.account__panel--wide {
  grid-column: 1 / -1;
}

.account__panel-text {
  font-size: 14px;
  color: var(--ds-color-text-secondary);
}

.account__panel-ok {
  color: var(--ds-color-teal);
  font-size: 13px;
}

.account__panel-note {
  font-size: 12px;
  color: var(--ds-color-text-muted);
  margin-top: 10px;
}

.account__form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.account__form-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.account__bind-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.account__identities {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.account__identity {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--ds-color-line);
}

.account__identity:last-child {
  border-bottom: none;
}

.account__identity-info {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.account__identity-provider {
  font-size: 13px;
  font-weight: 600;
  min-width: 52px;
}

.account__identity-value {
  font-family: var(--ds-font-mono);
  font-size: 12.5px;
  color: var(--ds-color-text-secondary);
}

.account__unbind {
  border: none;
  background: none;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
  cursor: pointer;
}

.account__unbind:hover {
  color: #b42318;
}

.account__wechat-box {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 12px;
  border: 1px dashed var(--ds-color-line);
  border-radius: var(--ds-radius-sm);
  margin-bottom: 10px;
}

.account__wechat-ticket {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
}

.account__wechat-tip {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.account__bind-dialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.login-field-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.login-field-row > :first-child {
  flex: 1;
}

.account__code-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.account__code-row > :first-child {
  flex: 1;
}

.account__send {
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

.account__send:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.account__bind-submit {
  width: 100%;
}
</style>
