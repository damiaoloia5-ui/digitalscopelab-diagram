<script setup lang="ts">
import { publicConfig } from '@/config'
import { APP_VERSION } from '@digitalscopelab/config'
import { DsButton, DsLogo } from '@digitalscopelab/ui'

import { useRouter } from 'vue-router'

import { useI18n } from '@/locales'

const { t, locale } = useI18n()
const router = useRouter()

/** T17：语言切换走 URL（/ ↔ /en），可分享、可索引 */
function toggleLocale(): void {
  void router.push(locale.value === 'zh-CN' ? '/en' : '/')
}

/**
 * 编辑器入口：生产=同源 /editor（diagram 域名）；localhost（dev 或 preview）
 * → 本地评审端口 3601（QA 拓扑）。此前写死 DEV+5174：preview 模式与实际
 * 端口均不通——本地手测「打开编辑器」会跳死端口/生产域名。
 */
const isLocalReview =
  typeof window !== 'undefined' &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)
const diagramUrl =
  (import.meta.env.VITE_DIAGRAM_WEB_URL ?? (isLocalReview ? 'http://localhost:3601' : '')).replace(
    /\/$/,
    '',
  ) + '/editor/'
/** 登录/注册深链：进编辑器并自动弹出登录对话框（UserMenu 消费 ?login=1） */
const loginUrl = `${diagramUrl}?login=1`
const year = new Date().getFullYear()
</script>

<template>
  <div class="layout">
    <!-- Phase 6.7 审计修复：键盘跳转主内容（a11y P1） -->
    <a class="skip-link" href="#main-content">{{ t.nav.skipToContent }}</a>
    <header class="site-header">
      <span v-if="publicConfig.environment === 'staging'" class="env-flag" title="Staging"
        >STAGING</span
      >
      <div class="ds-container site-header__inner">
        <RouterLink
          to="/"
          class="site-header__brand"
          :aria-label="`DigitalScope Diagram ${t.nav.home}`"
        >
          <DsLogo />
        </RouterLink>
        <nav class="site-header__nav" :aria-label="t.nav.primaryNav">
          <a :href="diagramUrl" target="_blank" rel="noopener noreferrer">Diagram</a>
          <a href="#modules">{{ t.nav.modules }}</a>
          <a href="#faq">{{ t.nav.faq }}</a>
        </nav>
        <div class="site-header__actions">
          <button type="button" class="locale-toggle" :title="t.toggle.title" @click="toggleLocale">
            {{ t.toggle.label }}
          </button>
          <!-- 登录/注册：直达编辑器的登录对话框（账号功能所在处，非装饰入口） -->
          <a
            :href="loginUrl"
            class="site-header__login"
            :title="t.nav.loginOrRegisterTitle"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ t.nav.loginOrRegister }}
          </a>
          <DsButton size="sm" variant="secondary" :href="diagramUrl" external>
            {{ t.nav.enterDiagram }}
          </DsButton>
        </div>
      </div>
    </header>

    <main id="main-content">
      <slot />
    </main>

    <footer class="site-footer">
      <div class="ds-container site-footer__inner">
        <div class="site-footer__meta">
          <DsLogo :show-text="false" :size="20" />
          <span>© {{ year }} DigitalScopeLab</span>
          <span class="site-footer__dot" aria-hidden="true">·</span>
          <span
            >{{ t.footer.platformVersion }} <code>v{{ APP_VERSION }}</code></span
          >
          <span class="site-footer__dot" aria-hidden="true">·</span>
          <span
            >{{ t.footer.currentVersion }} <code>v{{ APP_VERSION }}</code></span
          >
          <span class="site-footer__dot" aria-hidden="true">·</span>
          <code>{{ locale }}</code>
        </div>
        <p class="site-footer__note">{{ t.footer.note }}</p>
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

.site-header {
  position: sticky;
  top: 0;
  z-index: 100;
  background-color: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--ds-color-line);
}

.site-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  height: 64px;
}

.site-header__brand {
  display: inline-flex;
  align-items: center;
}

.site-header__nav {
  display: flex;
  align-items: center;
  gap: 28px;
  font-size: 14px;
  font-weight: 550;
  color: var(--ds-color-text-secondary);
}

.site-header__nav a {
  transition: color 0.15s ease;
}

.site-header__nav a:hover {
  color: var(--ds-color-text);
}

.site-header__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* 登录/注册入口：与 locale-toggle 同级弱化样式，不与主 CTA 抢焦点 */
.site-header__login {
  padding: 6px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ds-color-text-secondary);
  text-decoration: none;
  white-space: nowrap;
  transition:
    color 0.15s ease,
    border-color 0.15s ease;
}

.site-header__login:hover {
  color: var(--ds-color-primary-strong);
  border-color: color-mix(in srgb, var(--ds-color-primary) 40%, var(--ds-color-line));
}

.locale-toggle {
  padding: 6px 12px;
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

.site-footer {
  border-top: 1px solid var(--ds-color-line);
  background-color: var(--ds-color-surface);
  padding: 28px 0 32px;
}

.site-footer__inner {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.site-footer__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.site-footer__meta code {
  color: var(--ds-color-text);
  background-color: var(--ds-color-canvas);
  border: 1px solid var(--ds-color-line);
  border-radius: 6px;
  padding: 1px 6px;
}

.site-footer__dot {
  color: var(--ds-color-text-muted);
}

.site-footer__note {
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
}

@media (max-width: 760px) {
  .site-header__nav {
    display: none;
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

<!-- Phase 6.4：移动端 1px 取整溢出兜底（无元素实际超宽，clip 无副作用） -->
<style>
html,
body {
  overflow-x: clip;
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
