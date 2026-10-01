<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsButton, DsDialog, DsInput } from '@digitalscopelab/ui'

import { tracker } from '@digitalscopelab/analytics'

import { useI18n } from '@/locales'
import { useUserStore } from '@/stores/user'

/**
 * 登录/注册对话框（AUTH-V2 〇-0：本轮唯一方式 = 用户名+密码）。
 * 登录/注册双模式切换；短信验证码与微信扫码通道保留在服务端与测试中，
 * 按计划书 AUTH-V2-PLAN.md 于下一版本接真实渠道后恢复入口。
 */

const { t } = useI18n()

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; success: [] }>()

const userStore = useUserStore()

type FormMode = 'login' | 'register'
const mode = ref<FormMode>('login')

const username = ref('')
const password = ref('')
const confirmPassword = ref('')
const nickname = ref('')
const submitting = ref(false)
const formError = ref<string | undefined>(undefined)
const usernameError = ref<string | undefined>(undefined)

const usernameValid = computed(() => /^[a-zA-Z][a-zA-Z0-9_]{2,23}$/.test(username.value))
const passwordValid = computed(() => password.value.length >= 8)
const confirmMatch = computed(
  () =>
    mode.value === 'login' ||
    (password.value.length > 0 && password.value === confirmPassword.value),
)
const canSubmit = computed(
  () =>
    usernameValid.value &&
    passwordValid.value &&
    confirmMatch.value &&
    !submitting.value &&
    (mode.value === 'login' || nickname.value.trim().length <= 40),
)

watch(
  () => props.open,
  (open) => {
    if (open) {
      formError.value = undefined
      usernameError.value = undefined
      password.value = ''
      confirmPassword.value = ''
    }
  },
)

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

async function handleSubmit(): Promise<void> {
  if (!canSubmit.value) return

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
    } else {
      await userStore.loginByUsername(username.value, password.value)
      tracker().track({ type: 'login_success', props: { method: 'username' } })
    }
    emit('success')
  } catch (error) {
    formError.value = toApiClientError(error).message
  } finally {
    submitting.value = false
  }
}

function handleClose(): void {
  emit('close')
}
</script>

<template>
  <DsDialog :open="open" :title="t.dialog.login.title" :width="400" @close="handleClose">
    <div class="login">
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

      <form class="login__form" @submit.prevent="handleSubmit">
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
            autocomplete="current-password"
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

        <p v-if="formError !== undefined" class="login__error" role="alert">{{ formError }}</p>

        <DsButton type="submit" class="login__submit" :disabled="!canSubmit || submitting">
          {{
            submitting
              ? t.auth.signingIn
              : mode === 'login'
                ? t.auth.loginOrRegister
                : t.auth.registerButton
          }}
        </DsButton>
      </form>
    </div>
  </DsDialog>
</template>

<style scoped>
.login {
  display: flex;
  flex-direction: column;
  gap: 16px;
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

.login__note {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ds-color-text-muted);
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
</style>
