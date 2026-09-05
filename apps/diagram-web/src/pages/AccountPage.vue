<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { PublicIdentity, WechatBindPollData, WechatQrData } from '@digitalscopelab/types'
import { DsButton, DsCard, DsDialog, DsInput, DsTag } from '@digitalscopelab/ui'

import LoginDialog from '@/components/LoginDialog.vue'
import { api } from '@/api'
import { useUserStore } from '@/stores/user'
import DiagramLayout from '@/layouts/DiagramLayout.vue'

/**
 * 账号中心：资料、登录身份（绑定/解绑）、密码。
 */

const userStore = useUserStore()

const loginOpen = ref(false)
const actionError = ref<string | undefined>(undefined)

/* ---------- 资料 ---------- */

const profileForm = reactive({ displayName: '' })
const profileSaving = ref(false)
const profileSaved = ref(false)
const profileEditing = ref(false)

const displayNameInitial = computed(() => (userStore.user?.displayName ?? '用').slice(0, 1))
const memberSince = computed(() => {
  const createdAt = userStore.user?.createdAt
  if (createdAt === undefined) return ''
  return new Date(createdAt).toLocaleDateString('zh-CN')
})

function startEditProfile(): void {
  profileForm.displayName = userStore.user?.displayName ?? ''
  profileEditing.value = true
  profileSaved.value = false
}

async function saveProfile(): Promise<void> {
  const name = profileForm.displayName.trim()
  if (name.length < 1 || name.length > 24) {
    actionError.value = '昵称需为 1-24 个字符'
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

const PROVIDER_LABEL: Record<PublicIdentity['provider'], string> = {
  PHONE: '手机号',
  WECHAT: '微信',
  EMAIL: '邮箱',
}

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

function openBindDialog(provider: 'PHONE' | 'EMAIL'): void {
  bindProvider.value = provider
  bindIdentifier.value = ''
  bindCode.value = ''
  actionError.value = undefined
  bindDialogOpen.value = true
}

async function sendBindCode(): Promise<void> {
  if (bindProvider.value === 'PHONE' && !/^1[3-9]\d{9}$/.test(bindIdentifier.value)) {
    actionError.value = '请输入正确的手机号'
    return
  }
  if (bindProvider.value === 'EMAIL' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bindIdentifier.value)) {
    actionError.value = '请输入正确的邮箱地址'
    return
  }
  bindSending.value = true
  actionError.value = undefined
  try {
    const path =
      bindProvider.value === 'PHONE' ? '/api/v1/auth/sms/send' : '/api/v1/auth/email/send'
    const body =
      bindProvider.value === 'PHONE'
        ? { phone: bindIdentifier.value, purpose: 'BIND' }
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

async function savePassword(): Promise<void> {
  passwordSaving.value = true
  passwordMessage.value = undefined
  actionError.value = undefined
  try {
    const body: Record<string, string> = { newPassword: passwordForm.fresh }
    if (passwordHas.value) body.currentPassword = passwordForm.current
    else body.smsCode = passwordForm.code
    await api.put('/api/v1/auth/password', body)
    passwordMessage.value = passwordHas.value ? '密码已更新' : '密码已设置'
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
  return error instanceof ApiClientError ? error.message : '操作失败，请稍后重试'
}

onBeforeUnmount(() => {
  stopWechatBindPoll()
  if (bindCountdownTimer !== undefined) clearInterval(bindCountdownTimer)
})
</script>

<template>
  <DiagramLayout>
    <template v-if="!userStore.initialized">
      <div class="account-loading">加载中…</div>
    </template>

    <template v-else-if="!userStore.isLoggedIn">
      <div class="account-empty">
        <h1 class="account-empty__title">账号中心</h1>
        <p class="account-empty__desc">登录后可以在这里管理你的身份、密码与资料。</p>
        <DsButton @click="loginOpen = true">登录 / 注册</DsButton>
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
                <DsTag>{{ userStore.user?.role === 'ADMIN' ? '管理员' : '成员' }}</DsTag>
                <span v-if="memberSince">加入于 {{ memberSince }}</span>
              </p>
            </div>
          </div>
        </header>

        <p v-if="actionError" class="account__error" role="alert">{{ actionError }}</p>

        <div class="account__grid">
          <!-- 资料 -->
          <DsCard class="account__panel">
            <div class="account__panel-head">
              <h2 class="account__panel-title">资料</h2>
              <DsButton v-if="!profileEditing" variant="ghost" size="sm" @click="startEditProfile">
                编辑
              </DsButton>
            </div>
            <form v-if="profileEditing" class="account__form" @submit.prevent="saveProfile">
              <DsInput v-model="profileForm.displayName" label="昵称" :maxlength="24" />
              <div class="account__form-actions">
                <DsButton type="submit" size="sm" :disabled="profileSaving">
                  {{ profileSaving ? '保存中…' : '保存' }}
                </DsButton>
                <DsButton variant="ghost" size="sm" @click="profileEditing = false">取消</DsButton>
              </div>
            </form>
            <p v-else-if="profileSaved" class="account__panel-text account__panel-ok">已保存 ✓</p>
            <p v-else class="account__panel-text">{{ userStore.user?.displayName }}</p>
          </DsCard>

          <!-- 登录身份 -->
          <DsCard class="account__panel account__panel--wide">
            <div class="account__panel-head">
              <h2 class="account__panel-title">登录身份</h2>
              <div class="account__bind-actions">
                <DsButton
                  v-if="!hasPhone"
                  variant="secondary"
                  size="sm"
                  @click="openBindDialog('PHONE')"
                >
                  绑定手机号
                </DsButton>
                <DsButton
                  v-if="!hasWechat"
                  variant="secondary"
                  size="sm"
                  :disabled="wechatBinding"
                  @click="startWechatBind"
                >
                  {{ wechatBinding ? '生成中…' : '绑定微信' }}
                </DsButton>
                <DsButton
                  v-if="!hasEmail"
                  variant="secondary"
                  size="sm"
                  @click="openBindDialog('EMAIL')"
                >
                  绑定邮箱
                </DsButton>
              </div>
            </div>

            <div v-if="wechatQr !== null" class="account__wechat-box">
              <code class="account__wechat-ticket">{{ wechatQr.ticket.slice(0, 18) }}…</code>
              <DsTag tone="warning">Mock 渠道</DsTag>
              <DsButton variant="secondary" size="sm" @click="simulateWechatConfirm">
                模拟扫码确认
              </DsButton>
              <span class="account__wechat-tip">等待确认…</span>
            </div>

            <ul class="account__identities">
              <li
                v-for="identity in userStore.identities"
                :key="identity.id"
                class="account__identity"
              >
                <div class="account__identity-info">
                  <span class="account__identity-provider">{{
                    PROVIDER_LABEL[identity.provider]
                  }}</span>
                  <code class="account__identity-value">{{ identity.identifier }}</code>
                  <DsTag v-if="identity.hasPassword" tone="info">已设密码</DsTag>
                </div>
                <button
                  type="button"
                  class="account__unbind"
                  :data-identity="identity.provider"
                  @click="unbind(identity)"
                >
                  解绑
                </button>
              </li>
            </ul>
            <p class="account__panel-note">
              手机号与微信是可登录身份，至少保留一个；展示均已脱敏。
            </p>
          </DsCard>

          <!-- 密码 -->
          <DsCard class="account__panel account__panel--wide">
            <div class="account__panel-head">
              <h2 class="account__panel-title">{{ passwordHas ? '修改密码' : '设置密码' }}</h2>
            </div>
            <form class="account__form" @submit.prevent="savePassword">
              <DsInput
                v-if="passwordHas"
                v-model="passwordForm.current"
                label="当前密码"
                type="password"
                :maxlength="128"
                autocomplete="current-password"
              />
              <template v-else>
                <p class="account__panel-note">
                  首次设置密码需要短信验证码（发送到已绑定手机号）。
                </p>
                <DsInput v-model="passwordForm.code" label="短信验证码" :maxlength="6" />
              </template>
              <DsInput
                v-model="passwordForm.fresh"
                label="新密码"
                type="password"
                placeholder="至少 8 位，含字母和数字"
                :maxlength="128"
                autocomplete="new-password"
              />
              <div class="account__form-actions">
                <DsButton
                  type="submit"
                  size="sm"
                  :disabled="passwordSaving || passwordForm.fresh.length < 8"
                >
                  {{ passwordSaving ? '提交中…' : '保存' }}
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
    :title="bindProvider === 'PHONE' ? '绑定手机号' : '绑定邮箱'"
    :width="380"
    @close="bindDialogOpen = false"
  >
    <div class="account__bind-dialog">
      <DsInput
        v-model="bindIdentifier"
        :label="bindProvider === 'PHONE' ? '手机号' : '邮箱'"
        :type="bindProvider === 'PHONE' ? 'tel' : 'email'"
        :maxlength="bindProvider === 'PHONE' ? 11 : 128"
      />
      <div class="account__form">
        <div class="login-field-row">
          <DsInput v-model="bindCode" label="验证码" placeholder="6 位数字" :maxlength="6" />
          <button
            type="button"
            class="account__send"
            :disabled="bindIdentifier.length === 0 || bindSending || bindCountdown > 0"
            @click="sendBindCode"
          >
            {{
              bindCountdown > 0
                ? `${bindCountdown}s 后重发`
                : bindSending
                  ? '发送中…'
                  : '获取验证码'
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
          {{ bindSubmitting ? '绑定中…' : '确认绑定' }}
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
