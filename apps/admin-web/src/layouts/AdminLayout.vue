<script setup lang="ts">
import { publicConfig } from '@/config'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { APP_VERSION } from '@digitalscopelab/config'
import { DsLogo, DsTag } from '@digitalscopelab/ui'

import CommandPalette from '@/components/CommandPalette.vue'
import { provideCommandPalette } from '@/composables/command-palette'
import { useAdminUserStore } from '@/stores/admin-user'
import { buildNavGroups } from '@/registry/navigation'

const viteMode = import.meta.env.MODE

const route = useRoute()
const router = useRouter()
const adminStore = useAdminUserStore()

const navGroups = buildNavGroups()

/**
 * Command Palette 宿主（Blog Authoring v1 Phase J）：
 * 在布局层 provide 注册表，页面（Blog 模块等）经 registerCommands 注入上下文命令；
 * Ctrl/Cmd+K 全局唤起（组件内部监听，编辑器内 Mod-K 已被链接动作消费时不抢键）。
 */
const palette = provideCommandPalette()

/**
 * 全屏变体（Blog 写作编辑器等）：route.meta.hideShell = true 时隐藏侧栏/顶栏，
 * 页面自带完整外壳（Topbar/状态栏）。默认 false，不影响其他页面。
 */
const hideShell = computed(() => route.meta.hideShell === true)

async function handleLogout(): Promise<void> {
  await adminStore.logout()
  void router.replace('/login')
}
</script>

<template>
  <slot v-if="hideShell" />
  <div v-else class="admin">
    <aside class="admin__sidebar">
      <div class="admin__brand">
        <DsLogo :show-text="false" :size="24" inverted />
        <span class="admin__brand-name">DigitalScope</span>
        <span class="admin__brand-suffix">Admin</span>
      </div>

      <nav class="admin__nav" aria-label="管理导航">
        <span v-if="publicConfig.environment === 'staging'" class="env-flag" title="Staging 环境"
          >STAGING</span
        >
        <div v-for="group in navGroups" :key="group.title" class="admin__nav-group">
          <p class="admin__nav-title">{{ group.title }}</p>
          <RouterLink
            v-for="item in group.items"
            :key="item.label"
            v-slot="{ isActive, navigate }"
            :to="item.to ?? '/'"
            custom
          >
            <a
              class="admin__nav-item"
              :class="{
                'admin__nav-item--active': item.to !== undefined && isActive,
                'admin__nav-item--planned': item.planned,
              }"
              :href="item.to ?? '#'"
              :aria-disabled="item.planned || undefined"
              @click.prevent="item.planned || item.to === undefined ? null : navigate()"
            >
              {{ item.label }}
              <span v-if="item.planned" class="admin__nav-flag">规划中</span>
            </a>
          </RouterLink>
        </div>
      </nav>

      <div class="admin__sidebar-foot">
        <button type="button" class="admin__logout" @click="handleLogout">退出登录</button>
        <code>v{{ APP_VERSION }}</code>
      </div>
    </aside>

    <div class="admin__main">
      <header class="admin__topbar">
        <h1 class="admin__heading">
          <slot name="heading">概览</slot>
        </h1>
        <div class="admin__topbar-meta">
          <DsTag>{{ viteMode }}</DsTag>
        </div>
      </header>
      <main class="admin__content">
        <slot />
      </main>
    </div>
  </div>
  <CommandPalette :state="palette" />
</template>

<style scoped>
.admin {
  display: flex;
  min-height: 100dvh;
}

.admin__sidebar {
  flex: none;
  width: 232px;
  display: flex;
  flex-direction: column;
  background-color: var(--ds-color-ink-950);
  color: rgba(255, 255, 255, 0.85);
  padding: 18px 14px;
}

.admin__brand {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 4px 8px 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.admin__brand-name {
  font-size: 14px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.admin__brand-suffix {
  font-family: var(--ds-font-mono);
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 5px;
  padding: 1px 5px;
}

.admin__nav {
  flex: 1;
  padding-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.admin__nav-title {
  font-size: 11px;
  font-weight: 550;
  letter-spacing: 0.06em;
  color: rgba(255, 255, 255, 0.4);
  padding: 0 8px 6px;
}

.admin__nav-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 13.5px;
  color: rgba(255, 255, 255, 0.78);
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

a.admin__nav-item:hover {
  background-color: rgba(255, 255, 255, 0.06);
  color: #fff;
}

.admin__nav-item--active {
  background-color: rgba(36, 86, 230, 0.28);
  color: #fff;
  font-weight: 600;
}

.admin__nav-item--planned {
  color: rgba(255, 255, 255, 0.38);
  cursor: default;
}

.admin__nav-item--planned:hover {
  background-color: transparent;
  color: rgba(255, 255, 255, 0.38);
}

.admin__nav-flag {
  font-size: 10.5px;
  color: rgba(255, 255, 255, 0.45);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 5px;
  padding: 0 5px;
}

.admin__sidebar-foot {
  padding: 14px 8px 0;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

.admin__sidebar-foot code {
  font-size: 11.5px;
  color: rgba(255, 255, 255, 0.45);
}

.admin__logout {
  display: block;
  width: 100%;
  margin-bottom: 8px;
  padding: 7px 8px;
  border: none;
  border-radius: 7px;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}

.admin__logout:hover {
  background-color: rgba(255, 255, 255, 0.08);
  color: #fff;
}

.admin__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.admin__topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 58px;
  padding: 0 28px;
  background-color: var(--ds-color-surface);
  border-bottom: 1px solid var(--ds-color-line);
}

.admin__heading {
  font-size: 15.5px;
}

.admin__topbar-meta {
  display: flex;
  gap: 8px;
}

.admin__content {
  flex: 1;
  padding: 28px;
  max-width: 1080px;
  width: 100%;
}

@media (max-width: 900px) {
  .admin {
    flex-direction: column;
  }

  .admin__sidebar {
    width: 100%;
    padding: 12px 14px;
  }

  .admin__brand {
    border-bottom: none;
    padding-bottom: 10px;
  }

  .admin__nav {
    flex-direction: row;
    gap: 14px;
    overflow-x: auto;
    padding-bottom: 4px;
  }

  .admin__nav-group {
    display: flex;
    gap: 6px;
  }

  .admin__nav-title {
    align-self: center;
    padding: 0 4px;
    white-space: nowrap;
  }

  .admin__sidebar-foot {
    display: none;
  }

  .admin__content {
    padding: 20px;
  }
}
</style>

<style scoped>
.env-flag {
  display: inline-block;
  margin-left: 10px;
  padding: 1px 8px;
  border-radius: 999px;
  background: #f59e0b;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.5px;
}
</style>
