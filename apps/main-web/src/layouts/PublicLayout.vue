<script setup lang="ts">
import { publicConfig } from '@/config'
import { APP_VERSION } from '@digitalscopelab/config'
import { DsButton, DsLogo } from '@digitalscopelab/ui'

import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import SiteNoticeBar from '@/components/SiteNoticeBar.vue'
import { ecoFooterGroups, ecoFooterHref, ecoFooterLabel } from '@/config/eco-footer'
import { useI18n } from '@/locales'

const { t, locale } = useI18n()
const router = useRouter()

/** T17：语言切换走 URL（/ ↔ /en），可分享、可索引 */
function toggleLocale(): void {
  void router.push(locale.value === 'zh-CN' ? '/en' : '/')
}

/**
 * W1-C6：移动端导航抽屉（≤760px 头部=品牌+汉堡+主 CTA；导航/语言/登录收进抽屉）。
 * 交互语义对齐 main 仓 MobileDrawer：overlay 点击关闭、Escape 关闭、Tab 焦点圈
 * 首末回绕、打开时 body 滚动锁、链接点击即关。桌面（>760px）零改动。
 */
const mobileNavOpen = ref(false)
const drawerNav = ref<HTMLElement | null>(null)

function closeMobileNav(): void {
  mobileNavOpen.value = false
}

/** 抽屉内语言切换：切 URL 并收抽屉（多语句内联 handler 折行会被 Vue dev
    编译器拒析——收敛为具名函数，W1.1 Phase 0.5 验收修复） */
function onDrawerLocaleClick(): void {
  toggleLocale()
  closeMobileNav()
}

function onDrawerKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMobileNav()
    return
  }
  if (event.key !== 'Tab' || drawerNav.value === null) return
  const focusables = Array.from(
    drawerNav.value.querySelectorAll<HTMLElement>('a[href], button'),
  ).filter((el) => el.offsetParent !== null)
  if (focusables.length === 0) return
  const first = focusables[0]!
  const last = focusables[focusables.length - 1]!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

watch(mobileNavOpen, (open) => {
  if (typeof document === 'undefined') return
  document.body.style.overflow = open ? 'hidden' : ''
  if (open) {
    void nextTick(() => {
      drawerNav.value?.querySelector<HTMLElement>('a[href], button')?.focus()
    })
  }
})
onBeforeUnmount(() => {
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})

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
/** 已登录用户的头像昵称点击去处：编辑器账号中心 */
const accountUrl = `${diagramUrl}account`
const year = new Date().getFullYear()

/**
 * 会话感知（与编辑器 UserMenu 同语义）：已登录 → 原按钮位换昵称+头像。
 * 静态落地页无全局状态，登录态用一次 /auth/me 探测（credentials 含 Cookie）；
 * 任何失败（未登录/API 不可达/CORS）都静默回退为「登录 / 注册」入口。
 * API 地址与编辑器同源逻辑：本地评审 → localhost:3010（QA 拓扑），
 * 生产 → api.digitalscopelab.com（与编辑器一致，Cookie 为域级共享）。
 */
const userName = ref<string | null>(null)
onMounted(async () => {
  try {
    const apiBase = (
      import.meta.env.VITE_API_BASE_URL ??
      (isLocalReview ? 'http://localhost:3010' : 'https://api.digitalscopelab.com')
    ).replace(/\/$/, '')
    const res = await fetch(`${apiBase}/api/v1/auth/me`, {
      credentials: 'include',
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return
    const body = (await res.json()) as { data?: { user?: { displayName?: string } } }
    if (typeof body.data?.user?.displayName === 'string' && body.data.user.displayName.length > 0) {
      userName.value = body.data.user.displayName
    }
  } catch {
    /* 未登录或不可达：保持登录/注册入口 */
  }
})
</script>

<template>
  <div class="layout">
    <!-- Phase 6.7 审计修复：键盘跳转主内容（a11y P1） -->
    <a class="skip-link" href="#main-content">{{ t.nav.skipToContent }}</a>
    <SiteNoticeBar />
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
          <!-- W1-C6：≤760px 头部操作过载（actions 右缘 486px 全档越界被 clip 掩盖）——
               窄屏只留 品牌+汉堡+主 CTA；导航/语言/登录收进抽屉（见下 Teleport） -->
          <button
            type="button"
            class="site-header__menu-btn"
            :aria-expanded="mobileNavOpen"
            aria-controls="mobile-nav-drawer"
            :aria-label="t.nav.menu"
            @click="mobileNavOpen = true"
          >
            <span aria-hidden="true" class="site-header__menu-icon"
              ><span></span><span></span><span></span
            ></span>
          </button>
          <button type="button" class="locale-toggle" :title="t.toggle.title" @click="toggleLocale">
            {{ t.toggle.label }}
          </button>
          <!-- 会话感知：未登录=登录/注册深链；已登录=昵称+头像 → 编辑器账号中心 -->
          <a
            v-if="userName === null"
            :href="loginUrl"
            class="site-header__login"
            :title="t.nav.loginOrRegisterTitle"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ t.nav.loginOrRegister }}
          </a>
          <a
            v-else
            :href="accountUrl"
            class="site-header__login site-header__login--user"
            :title="t.nav.accountEntryTitle"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span class="site-header__avatar" aria-hidden="true">{{ userName.slice(0, 1) }}</span>
            <span class="site-header__username">{{ userName }}</span>
          </a>
          <DsButton size="sm" variant="secondary" :href="diagramUrl" external>
            {{ t.nav.enterDiagram }}
          </DsButton>
        </div>
      </div>
    </header>

    <!-- W1-C6：移动端导航抽屉（≤760px；桌面不渲染入口也不触发） -->
    <Teleport to="body">
      <Transition name="drawer">
        <div v-if="mobileNavOpen" class="mobile-drawer-root" role="presentation">
          <div class="mobile-drawer-overlay" aria-hidden="true" @click="closeMobileNav" />
          <nav
            id="mobile-nav-drawer"
            ref="drawerNav"
            class="mobile-drawer"
            role="dialog"
            aria-modal="true"
            :aria-label="t.nav.menu"
            @click.stop
            @keydown="onDrawerKeydown"
          >
            <div class="mobile-drawer__head">
              <span class="mobile-drawer__title">{{ t.nav.menu }}</span>
              <button
                type="button"
                class="mobile-drawer__close"
                :aria-label="t.nav.close"
                @click="closeMobileNav"
              >
                ×
              </button>
            </div>
            <a :href="diagramUrl" target="_blank" rel="noopener noreferrer" @click="closeMobileNav">
              Diagram
            </a>
            <a href="#modules" @click="closeMobileNav">{{ t.nav.modules }}</a>
            <a href="#faq" @click="closeMobileNav">{{ t.nav.faq }}</a>
            <button type="button" class="mobile-drawer__locale" @click="onDrawerLocaleClick">
              {{ t.toggle.label }}
            </button>
            <!-- 会话感知：与头部同语义（未登录=登录/注册；已登录=昵称→账号中心） -->
            <a
              v-if="userName === null"
              :href="loginUrl"
              class="mobile-drawer__login"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ t.nav.loginOrRegister }}
            </a>
            <a
              v-else
              :href="accountUrl"
              class="mobile-drawer__login"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ userName }}
            </a>
          </nav>
        </div>
      </Transition>
    </Teleport>

    <main id="main-content">
      <slot />
    </main>

    <footer class="site-footer">
      <div class="ds-container site-footer__inner">
        <!-- W1.1/Task B：统一生态 Footer（契约镜像渲染；跨站跳转统一新标签） -->
        <nav class="site-footer__eco" :aria-label="t.footer.ecosystem">
          <div v-for="group in ecoFooterGroups" :key="group.id" class="site-footer__eco-group">
            <span class="site-footer__eco-label">{{ ecoFooterLabel(group, locale) }}</span>
            <a
              v-for="link in group.links"
              :key="link.id"
              :href="ecoFooterHref(link.url)"
              target="_blank"
              rel="noopener noreferrer"
              >{{ ecoFooterLabel(link, locale) }}</a
            >
          </div>
        </nav>
        <div class="site-footer__meta">
          <DsLogo :show-text="false" :size="20" />
          <span>© {{ year }} DigitalScopeLab</span>
          <span class="site-footer__dot" aria-hidden="true">·</span>
          <span
            >{{ t.footer.platformVersion }} <code>v{{ APP_VERSION }}</code></span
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

/* 已登录用户chip：头像（昵称首字渐变圆）+昵称，与登录入口同一位置 */
.site-header__login--user {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px 4px 4px;
  color: var(--ds-color-text);
}

.site-header__avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--ds-color-primary), #2fb3a0);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
}

.site-header__username {
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 550;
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

/* W1.1/Task B：生态分组导航（组标签 + 行内链接，窄屏自然换行） */
.site-footer__eco {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--ds-color-line);
  font-size: 13px;
}

.site-footer__eco-group {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.site-footer__eco-label {
  color: var(--ds-color-text-muted);
  font-size: 12px;
}

.site-footer__eco a {
  color: var(--ds-color-text-secondary);
  text-decoration: none;
}

.site-footer__eco a:hover {
  color: var(--ds-color-primary-strong);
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

/* W1-C6：汉堡按钮（默认隐藏，≤760px 显示；44×44 触控标准） */
.site-header__menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background: none;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.site-header__menu-icon {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.site-header__menu-icon span {
  display: block;
  width: 20px;
  height: 1px;
  background: currentColor;
}

/* W1-C6：移动端导航抽屉（Teleport 到 body；scoped 样式对 Teleport 内容同样生效） */
.mobile-drawer-root {
  position: fixed;
  inset: 0;
  z-index: 300;
}

.mobile-drawer-overlay {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.55);
}

.mobile-drawer {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(320px, 85vw);
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 20px 16px 28px;
  background: var(--ds-color-surface);
  border-left: 1px solid var(--ds-color-line);
  overflow-y: auto;
}

.mobile-drawer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.mobile-drawer__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ds-color-text);
}

.mobile-drawer__close {
  width: 44px;
  height: 44px;
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  background: none;
  font-size: 20px;
  line-height: 1;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.mobile-drawer a,
.mobile-drawer__locale {
  padding: 12px 10px;
  border: none;
  border-radius: 8px;
  background: none;
  color: var(--ds-color-text-secondary);
  font-size: 14px;
  font-weight: 550;
  text-align: left;
  text-decoration: none;
  cursor: pointer;
}

.mobile-drawer a:hover,
.mobile-drawer__locale:hover {
  color: var(--ds-color-text);
  background: var(--ds-color-canvas);
}

.mobile-drawer__login {
  margin-top: 8px;
  border: 1px solid var(--ds-color-line);
  text-align: center;
}

.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.2s ease;
}

.drawer-enter-active .mobile-drawer,
.drawer-leave-active .mobile-drawer {
  transition: transform 0.25s ease;
}

.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}

.drawer-enter-from .mobile-drawer,
.drawer-leave-to .mobile-drawer {
  transform: translateX(100%);
}

@media (max-width: 760px) {
  .site-header__nav {
    display: none;
  }
  /* W1-C6：窄屏头部只留 品牌+汉堡+主 CTA（此前 actions 右缘 486px 全档越界） */
  .site-header__menu-btn {
    display: inline-flex;
  }
  .locale-toggle,
  .site-header__login {
    display: none;
  }
  .site-header__inner {
    gap: 10px;
  }
}

/* W1-C6：320px 最小屏微缩档（品牌+汉堡+CTA 三件套刚好放下） */
@media (max-width: 360px) {
  .site-header__inner {
    gap: 8px;
    padding-left: 14px;
    padding-right: 14px;
  }
  .site-header__actions {
    gap: 8px;
  }
  .site-header__brand :deep(.ds-logo__text) {
    font-size: 13px;
  }
  .site-header__actions :deep(.ds-button) {
    padding-left: 10px;
    padding-right: 10px;
    font-size: 12px;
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
