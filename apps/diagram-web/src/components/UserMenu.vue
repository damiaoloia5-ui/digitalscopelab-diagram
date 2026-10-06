<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { DsButton } from '@digitalscopelab/ui'

import { useI18n } from '@/locales'
import { useUserStore } from '@/stores/user'
import LoginDialog from './LoginDialog.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const menuOpen = ref(false)
const loginOpen = ref(false)
const loggingOut = ref(false)
const root = ref<HTMLElement | null>(null)

function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
}

function onDocumentClick(event: MouseEvent): void {
  if (root.value !== null && !root.value.contains(event.target as Node)) menuOpen.value = false
}

async function handleLogout(): Promise<void> {
  if (loggingOut.value) return
  loggingOut.value = true
  menuOpen.value = false
  try {
    await userStore.logout()
  } finally {
    loggingOut.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  void userStore.fetchMe()
  // 落地页「登录 / 注册」深链（?login=1）：直达本组件的登录对话框；
  // 打开后即从地址栏移除参数，刷新/分享不带弹窗状态
  if (route.query.login === '1' && !userStore.isLoggedIn) {
    loginOpen.value = true
    void router.replace({ query: { ...route.query, login: undefined } })
  }
})

onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))
</script>

<template>
  <div ref="root" class="user-menu">
    <DsButton v-if="!userStore.isLoggedIn" size="sm" @click="loginOpen = true">{{
      t.auth.loginOrRegister
    }}</DsButton>

    <template v-else>
      <button type="button" class="user-menu__trigger" @click="toggleMenu">
        <span class="user-menu__avatar" aria-hidden="true">
          {{ (userStore.user?.displayName ?? t.common.avatarFallback).slice(0, 1) }}
        </span>
        <span class="user-menu__name">{{ userStore.user?.displayName }}</span>
      </button>

      <Transition name="user-menu__pop">
        <div v-if="menuOpen" class="user-menu__panel" role="menu">
          <div class="user-menu__identity">
            <p class="user-menu__identity-name">{{ userStore.user?.displayName }}</p>
            <p v-if="userStore.phoneMasked" class="user-menu__identity-phone">
              {{ userStore.phoneMasked }}
            </p>
          </div>
          <RouterLink
            to="/account"
            class="user-menu__item"
            role="menuitem"
            @click="menuOpen = false"
          >
            {{ t.nav.account }}
          </RouterLink>
          <button
            type="button"
            class="user-menu__item"
            role="menuitem"
            :disabled="loggingOut"
            @click="handleLogout"
          >
            {{ loggingOut ? '…' : t.nav.logout }}
          </button>
        </div>
      </Transition>
    </template>

    <LoginDialog :open="loginOpen" @close="loginOpen = false" @success="loginOpen = false" />
  </div>
</template>

<style scoped>
.user-menu {
  position: relative;
}

.user-menu__trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px 4px 4px;
  border: 1px solid var(--ds-color-line);
  border-radius: 999px;
  background-color: var(--ds-color-surface);
  cursor: pointer;
  transition: border-color 0.15s ease;
}

.user-menu__trigger:hover {
  border-color: color-mix(in srgb, var(--ds-color-primary) 40%, var(--ds-color-line));
}

.user-menu__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--ds-color-primary), #2fb3a0);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
}

.user-menu__name {
  font-size: 13px;
  font-weight: 550;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-menu__panel {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 200px;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-md);
  box-shadow: var(--ds-shadow-md);
  padding: 6px;
  z-index: 200;
}

.user-menu__identity {
  padding: 10px 10px 8px;
  border-bottom: 1px solid var(--ds-color-line);
  margin-bottom: 6px;
}

.user-menu__identity-name {
  font-size: 13.5px;
  font-weight: 600;
}

.user-menu__identity-phone {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
  font-family: var(--ds-font-mono);
}

.user-menu__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: 8px;
  background: none;
  font-size: 13.5px;
  color: var(--ds-color-text);
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.user-menu__item:hover:not(:disabled) {
  background-color: var(--ds-color-canvas);
}

.user-menu__item:disabled {
  color: var(--ds-color-text-muted);
  cursor: default;
}

.user-menu__item-flag {
  font-size: 10.5px;
  color: var(--ds-color-text-muted);
  border: 1px solid var(--ds-color-line);
  border-radius: 5px;
  padding: 0 5px;
}

.user-menu__pop-enter-active,
.user-menu__pop-leave-active {
  transition:
    opacity 0.14s ease,
    transform 0.14s ease;
}

.user-menu__pop-enter-from,
.user-menu__pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
