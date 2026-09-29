<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'

import { publicConfig } from '@/config'
import { useI18n } from '@/locales'
import UserMenu from '@/components/UserMenu.vue'
import { currentDictionary } from '@/locales'

const { t, toggle } = useI18n()
const route = useRoute()

withDefaults(
  defineProps<{
    /** 编辑器等全幅页面：去掉内容容器边距并隐藏页脚 */
    fullBleed?: boolean
  }>(),
  { fullBleed: false },
)

/**
 * 返回主站：生产=同源根路径（diagram 域名反代 main）；localhost（dev 或
 * preview）→ 本地评审端口 3500（QA 拓扑）。此前写死 DEV+5173：preview 模式
 * 与实际端口均不通——本地点「返回主站」会 404/跳错站。
 */
const isLocalReview =
  typeof window !== 'undefined' &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)
const mainUrl = import.meta.env.VITE_MAIN_WEB_URL ?? (isLocalReview ? 'http://localhost:3500' : '/')

/**
 * Phase 6.6.3（C4）：移动端（≤760px）导航/语言/登录收进「菜单」抽屉——
 * 首屏只保留品牌 + 菜单两键，辅助信息不再与工作台控件争夺顶部空间。
 */
const mobileNavOpen = ref(false)

function onSheetLocaleClick(): void {
  toggle()
  mobileNavOpen.value = false
}

/* ---------------- B2：图种切换器（全 9 图种常驻入口） ---------------- */

interface TypeSwitchItem {
  path: string
  title: string
}

const TYPE_SWITCH_ROUTES: Array<{ path: string; key: string }> = [
  { path: '/sql-to-er-diagram', key: '__sql' },
  { path: '/diagram/uml-class', key: 'class.title' },
  { path: '/diagram/uml-sequence', key: 'sequence.title' },
  { path: '/diagram/uml-use-case', key: 'useCase.title' },
  { path: '/diagram/uml-activity', key: 'activity.title' },
  { path: '/diagram/flowchart', key: 'flowchart.title' },
  { path: '/diagram/dfd', key: 'dfd.title' },
  { path: '/diagram/architecture', key: 'arch.title' },
  { path: '/diagram/functional-module', key: 'fm.title' },
]

const typeSwitchItems = computed<TypeSwitchItem[]>(() => {
  const table = currentDictionary().graphType as Record<string, string | undefined>
  return TYPE_SWITCH_ROUTES.map((item) => ({
    path: item.path,
    title: item.key === '__sql' ? t.value.nav.sqlToEr : (table[item.key] ?? item.key),
  }))
})

const currentTypeTitle = computed(
  () => typeSwitchItems.value.find((item) => item.path === route.path)?.title ?? null,
)

const typeSwitchOpen = ref<HTMLDetailsElement | null>(null)

function closeTypeSwitch(): void {
  // RouterLink 点击后收起下拉（details.open = false）
  if (typeSwitchOpen.value !== null) typeSwitchOpen.value.open = false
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
          <!-- 图种切换器（B2：常驻，全 9 图种；取代单一 SQL→ER 链接） -->
          <details ref="typeSwitchOpen" class="type-switch">
            <summary class="type-switch__summary" :title="t.nav.diagramSwitcher">
              {{ currentTypeTitle ?? t.nav.sqlToEr }}
              <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
                <path
                  d="M2 4l4 4 4-4"
                  stroke="currentColor"
                  stroke-width="1.6"
                  fill="none"
                  stroke-linecap="round"
                />
              </svg>
            </summary>
            <div class="type-switch__menu" role="menu" :aria-label="t.nav.diagramSwitcher">
              <RouterLink
                v-for="item in typeSwitchItems"
                :key="item.path"
                :to="item.path"
                class="type-switch__item"
                :class="{ 'type-switch__item--current': item.path === route.path }"
                role="menuitem"
                @click="closeTypeSwitch"
              >
                {{ item.title }}
                <span v-if="item.path === route.path" class="type-switch__current">
                  {{ t.nav.diagramSwitcherCurrent }}
                </span>
              </RouterLink>
            </div>
          </details>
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
        <p class="site-header__sheet-group">{{ t.nav.diagramSwitcher }}</p>
        <RouterLink
          v-for="item in typeSwitchItems"
          :key="`m-${item.path}`"
          :to="item.path"
          class="site-header__sheet-link"
          @click="mobileNavOpen = false"
        >
          {{ item.title }}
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

/* ---------------- B2：图种切换器 ---------------- */

.type-switch {
  position: relative;
}

.type-switch__summary {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  list-style: none;
  cursor: pointer;
  font-size: 13px;
  color: #3b4a5a;
  border: 1px solid #dfe4ec;
  border-radius: 6px;
  padding: 5px 10px;
  background: #fafbfd;
  user-select: none;
}

.type-switch__summary::-webkit-details-marker {
  display: none;
}

.type-switch__summary:hover,
.type-switch[open] .type-switch__summary {
  border-color: #3563e9;
  color: #2456d6;
}

.type-switch__menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  min-width: 200px;
  max-height: 60vh;
  overflow-y: auto;
  background: #fff;
  border: 1px solid #dfe4ec;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgb(31 45 61 / 14%);
  padding: 6px;
  z-index: 50;
}

.type-switch__item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 13px;
  color: #3b4a5a;
  text-decoration: none;
}

.type-switch__item:hover,
.type-switch__item:focus-visible {
  background: #f0f4ff;
  color: #2456d6;
}

.type-switch__item--current {
  font-weight: 600;
  color: #2456d6;
  background: #f6f9ff;
}

.type-switch__current {
  font-size: 11px;
  color: #8a95a5;
  font-weight: 400;
}

.site-header__sheet-group {
  margin: 4px 0 2px;
  padding: 0 10px;
  font-size: 11px;
  letter-spacing: 0.05em;
  color: #8a95a5;
}
</style>
