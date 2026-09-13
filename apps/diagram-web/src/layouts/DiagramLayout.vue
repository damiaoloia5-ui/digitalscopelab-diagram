<script setup lang="ts">
import { ref } from 'vue'

import { publicConfig } from '@/config'
import { useI18n } from '@/locales'
import UserMenu from '@/components/UserMenu.vue'

const { t, toggle } = useI18n()

withDefaults(
  defineProps<{
    /** 编辑器等全幅页面：去掉内容容器边距并隐藏页脚 */
    fullBleed?: boolean
  }>(),
  { fullBleed: false },
)

const mainUrl =
  import.meta.env.VITE_MAIN_WEB_URL ?? (import.meta.env.DEV ? 'http://localhost:5173' : '/')

/**
 * Phase 6.6.3（C4）：移动端（≤760px）导航/语言/登录收进「菜单」抽屉——
 * 首屏只保留品牌 + 菜单两键，辅助信息不再与工作台控件争夺顶部空间。
 */
const mobileNavOpen = ref(false)

function onSheetLocaleClick(): void {
  toggle()
  mobileNavOpen.value = false
}
</script>

<template>
  <div class="layout">
    <!-- Phase 6.7 审计修复：键盘跳转主内容（a11y P1） -->
    <a class="skip-link" href="#main-content">{{ t.nav.skipToContent }}</a>
    <header class="site-header">
      <span
        v-if="publicConfig.environment === 'staging'"
        class="env-flag"
        :title="t.nav.envFlagTitle"
        >STAGING</span
      >
      <div class="ds-container site-header__inner">
        <RouterLink to="/" class="site-header__brand" :aria-label="t.nav.brandAria">
          <span class="site-header__mark" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 32 32" fill="none">
              <circle cx="16" cy="16" r="10" stroke="#0e9f8a" stroke-width="2" />
              <path
                d="M16 2.5v4M16 25.5v4M2.5 16h4M25.5 16h4"
                stroke="#8a94a8"
                stroke-width="1.6"
                stroke-linecap="round"
              />
              <circle cx="16" cy="16" r="2.4" fill="#0e9f8a" />
            </svg>
          </span>
          <span class="site-header__name">Diagram</span>
        </RouterLink>
        <nav class="site-header__nav" :aria-label="t.nav.siteNav">
          <RouterLink to="/sql-to-er-diagram" class="site-header__link">{{
            t.nav.sqlToEr
          }}</RouterLink>
          <a :href="mainUrl" target="_blank" rel="noopener noreferrer">{{ t.nav.backToMain }}</a>
          <button
            type="button"
            class="locale-toggle"
            :title="t.common.languageTitle"
            @click="toggle"
          >
            {{ t.common.languageName }}
          </button>
          <UserMenu />
        </nav>

        <!-- 移动端菜单键（≤760px）：辅助导航/语言/登录进入抽屉 -->
        <button
          type="button"
          class="site-header__menu"
          :aria-expanded="mobileNavOpen"
          :aria-label="t.nav.siteNav"
          @click="mobileNavOpen = !mobileNavOpen"
        >
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M3 5h14M3 10h14M3 15h14"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </div>

      <!-- 移动端抽屉：与桌面 nav 同源内容 -->
      <div v-if="mobileNavOpen" class="site-header__sheet" :aria-label="t.nav.siteNav">
        <RouterLink
          to="/sql-to-er-diagram"
          class="site-header__sheet-link"
          @click="mobileNavOpen = false"
        >
          {{ t.nav.sqlToEr }}
        </RouterLink>
        <a
          :href="mainUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="site-header__sheet-link"
          @click="mobileNavOpen = false"
        >
          {{ t.nav.backToMain }}
        </a>
        <button
          type="button"
          class="site-header__sheet-link site-header__sheet-link--button"
          @click="onSheetLocaleClick"
        >
          {{ t.common.languageName }}
        </button>
        <div class="site-header__sheet-user" @click.stop>
          <UserMenu />
        </div>
      </div>
    </header>

    <main id="main-content" :class="fullBleed ? 'layout__main--full' : 'ds-container'">
      <slot />
    </main>

    <footer v-if="!fullBleed" class="site-footer">
      <div class="ds-container site-footer__inner">
        <span>{{ t.nav.footer }}</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.layout {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}

main {
  flex: 1;
}

.layout__main--full {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.site-header {
  background-color: var(--ds-color-surface);
  border-bottom: 1px solid var(--ds-color-line);
  position: relative;
}

.site-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 60px;
}

.site-header__brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
}

.site-header__name {
  font-size: 15.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.site-header__nav a:hover,
.site-header__nav .site-header__link:hover {
  color: var(--ds-color-text);
}

.site-header__nav {
  display: flex;
  align-items: center;
  gap: 20px;
  font-size: 14px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
}

.locale-toggle {
  padding: 5px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background: none;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.locale-toggle:hover {
  border-color: var(--ds-color-primary);
  color: var(--ds-color-primary-strong);
}

/* ---- 移动端菜单键 / 抽屉（Phase 6.6.3 C4） ---- */
.site-header__menu {
  display: none;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background: none;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.site-header__sheet {
  display: none;
  flex-direction: column;
  border-top: 1px solid var(--ds-color-line);
  background-color: var(--ds-color-surface);
  padding: 6px 16px 12px;
}

.site-header__sheet-link {
  display: block;
  width: 100%;
  text-align: left;
  padding: 10px 4px;
  border: none;
  border-bottom: 1px solid var(--ds-color-line-soft, rgba(0, 0, 0, 0.05));
  background: none;
  font-size: 14px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.site-header__sheet-link--button {
  font-family: inherit;
}

.site-header__sheet-user {
  padding-top: 10px;
}

@media (max-width: 760px) {
  .site-header__nav {
    display: none;
  }

  .site-header__menu {
    display: inline-flex;
  }

  .site-header__sheet {
    display: flex;
  }
}

.site-footer {
  padding: 22px 0;
  border-top: 1px solid var(--ds-color-line);
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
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
.skip-link {
  position: absolute;
  left: -9999px;
  z-index: 1000;
  padding: 8px 14px;
  background: var(--ds-color-primary);
  color: #fff;
  border-radius: 0 0 6px 0;
  font-size: 13px;
}
.skip-link:focus {
  left: 0;
}
</style>
