<script setup lang="ts">
import { publicConfig } from '@/config'
import { APP_VERSION } from '@digitalscopelab/config'
import { DsButton, DsLogo } from '@digitalscopelab/ui'

const diagramUrl =
  import.meta.env.VITE_DIAGRAM_WEB_URL ?? (import.meta.env.DEV ? 'http://localhost:5174' : '/')
const year = new Date().getFullYear()
</script>

<template>
  <div class="layout">
    <header class="site-header">
      <span v-if="publicConfig.environment === 'staging'" class="env-flag" title="Staging 环境"
        >STAGING</span
      >
      <div class="ds-container site-header__inner">
        <RouterLink to="/" class="site-header__brand" aria-label="DigitalScopeLab 首页">
          <DsLogo />
        </RouterLink>
        <nav class="site-header__nav" aria-label="主导航">
          <a :href="diagramUrl" target="_blank" rel="noopener noreferrer">Diagram</a>
          <a href="#modules">平台模块</a>
          <a href="#principles">工程原则</a>
        </nav>
        <div class="site-header__actions">
          <DsButton size="sm" variant="secondary" :href="diagramUrl" external
            >进入 Diagram</DsButton
          >
        </div>
      </div>
    </header>

    <main>
      <slot />
    </main>

    <footer class="site-footer">
      <div class="ds-container site-footer__inner">
        <div class="site-footer__meta">
          <DsLogo :show-text="false" :size="20" />
          <span>© {{ year }} DigitalScopeLab</span>
          <span class="site-footer__dot" aria-hidden="true">·</span>
          <span
            >平台版本 <code>v{{ APP_VERSION }}</code></span
          >
          <span class="site-footer__dot" aria-hidden="true">·</span>
          <span
            >当前版本 <code>v{{ APP_VERSION }}</code> · Release Candidate</span
          >
        </div>
        <p class="site-footer__note">
          本站不展示任何虚构的用户、订单或运营数据；所有产品状态以实际交付进度为准。
        </p>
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
