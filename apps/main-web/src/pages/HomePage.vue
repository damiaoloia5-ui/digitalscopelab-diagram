<script setup lang="ts">
import { computed, onMounted } from 'vue'

import { tracker } from '@digitalscopelab/analytics'
import { DsButton, DsCard, DsTag } from '@digitalscopelab/ui'

import PublicLayout from '@/layouts/PublicLayout.vue'
import HeroDemoWindow from '@/components/HeroDemoWindow.vue'
import { DIAGRAM_CAPABILITIES, capabilityTotals } from '@/config/diagram-capabilities'
import { useI18n } from '@/locales'

const { t } = useI18n()

/**
 * 编辑器入口（与 PublicLayout 同一逻辑）：显式 env 优先；否则 localhost
 * （dev 或 preview）→ 本地评审端口 3601；生产同源 /editor。
 * 此前写死 DEV+5174（死端口）——页面主体卡片全部跳转失败。
 */
const isLocalReview =
  typeof window !== 'undefined' &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)
const diagramUrl =
  (import.meta.env.VITE_DIAGRAM_WEB_URL ?? (isLocalReview ? 'http://localhost:3601' : '')).replace(
    /\/$/,
    '',
  ) + '/editor/'

const totals = capabilityTotals()

/** 图种入口来自能力注册表（A24：只列真实可用入口，不设假产品卡） */
const capabilities = computed(() =>
  DIAGRAM_CAPABILITIES.map((capability) => ({
    ...capability,
    href: `${diagramUrl}${capability.slug}`,
    meta: t.value.home.capabilities[capability.localeKey as keyof typeof t.value.home.capabilities],
  })),
)

const faq = computed(() => t.value.home.faq)

onMounted(() => {
  tracker().track({ type: 'page_view', props: { page: 'diagram-landing' } })
})
</script>

<template>
  <PublicLayout>
    <!-- Hero -->
    <section class="hero">
      <div class="ds-container hero__inner">
        <div class="hero__content">
          <h1 class="hero__title rise-in" :style="{ '--i': 0 }">
            {{ t.home.heroTitleA }}<br />{{ t.home.heroTitleB }}
          </h1>
          <p class="hero__subtitle rise-in" :style="{ '--i': 1 }">{{ t.home.heroSubtitle }}</p>
          <div class="hero__actions rise-in" :style="{ '--i': 2 }">
            <!-- RC05：主 CTA 直达产品（编辑器工作台），页内锚点降为次级 -->
            <DsButton :href="diagramUrl" external>{{ t.home.ctaPrimary }}</DsButton>
            <DsButton variant="glass" href="#modules">{{ t.home.ctaSecondary }}</DsButton>
          </div>
          <p class="hero__meta rise-in" :style="{ '--i': 3 }">
            <span>{{ t.home.heroMetaTypes.replace('{types}', String(totals.types)) }}</span>
            <span class="hero__meta-divider">/</span>
            <span>{{
              t.home.heroMetaRepresentations.replace('{count}', String(totals.representations))
            }}</span>
            <span class="hero__meta-divider">/</span>
            <span>{{ t.home.heroMetaExport }}</span>
          </p>
        </div>

        <!-- 产品演示窗口（真实 SQL 示例 + 真实编辑器输出截图）；取景标记降级为背景纹样 -->
        <div class="hero__visual">
          <svg class="hero__scope" viewBox="0 0 320 320" fill="none" aria-hidden="true">
            <circle cx="160" cy="160" r="120" stroke="rgba(255,255,255,0.14)" stroke-width="1" />
            <circle
              cx="160"
              cy="160"
              r="86"
              stroke="rgba(255,255,255,0.22)"
              stroke-width="1.4"
              stroke-dasharray="6 8"
            />
            <circle cx="160" cy="160" r="52" stroke="rgba(47,179,160,0.55)" stroke-width="1.6" />
            <path
              d="M160 8v36M160 276v36M8 160h36M276 160h36"
              stroke="rgba(255,255,255,0.3)"
              stroke-width="1.4"
            />
            <path d="M160 118v84M118 160h84" stroke="rgba(255,255,255,0.12)" stroke-width="1" />
            <circle cx="160" cy="160" r="4" fill="#2fb3a0" />
            <circle cx="244" cy="94" r="3" fill="rgba(255,255,255,0.5)" />
          </svg>
          <HeroDemoWindow class="hero__demo" />
        </div>
      </div>
    </section>

    <!-- 支持的图表类型（能力注册表驱动；只列真实入口） -->
    <section id="modules" class="modules">
      <div class="ds-container">
        <header class="section-header">
          <h2 class="section-title">{{ t.home.sectionModules }}</h2>
          <p class="section-subtitle">{{ t.home.sectionModulesSub }}</p>
        </header>
        <div class="modules__grid rise-in" :style="{ '--i': 2 }">
          <DsCard v-for="item in capabilities" :key="item.typeId" class="modules__item" interactive>
            <div class="modules__item-head">
              <span class="modules__item-kind">{{ item.meta.kind }}</span>
              <DsTag v-if="item.mode === 'generate'" tone="info">{{
                t.home.capabilityGenerate
              }}</DsTag>
              <DsTag v-else tone="neutral">{{ t.home.capabilityManual }}</DsTag>
            </div>
            <h3 class="modules__item-name">{{ item.meta.name }}</h3>
            <p class="modules__item-desc">{{ item.meta.description }}</p>
            <a
              class="modules__item-link"
              :href="item.href"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ t.home.capabilityOpen }} <span aria-hidden="true">→</span>
            </a>
          </DsCard>
        </div>
      </div>
    </section>

    <!-- Phase 6.4.6：三步上手（新用户路径具象化） -->
    <section id="quickstart" class="quickstart">
      <div class="ds-container">
        <header class="section-header">
          <h2 class="section-title">{{ t.home.sectionQuickstart }}</h2>
          <p class="section-subtitle">{{ t.home.sectionQuickstartSub }}</p>
        </header>
        <ol class="quickstart__steps">
          <li v-for="step in t.home.quickstart" :key="step.index" class="quickstart__step">
            <span class="quickstart__index">{{ step.index }}</span>
            <h3 class="quickstart__title">{{ step.title }}</h3>
            <p class="quickstart__desc">{{ step.description }}</p>
          </li>
        </ol>
        <div class="quickstart__cta">
          <!-- RC05：工作台级入口，不再深链单一 SQL→ER 图种 -->
          <DsButton :href="diagramUrl" external>
            {{ t.home.quickstartCta }}
          </DsButton>
        </div>
      </div>
    </section>

    <!-- 常见问题（产品边界：免费、隐私、导出） -->
    <section id="faq" class="principles">
      <div class="ds-container">
        <header class="section-header">
          <h2 class="section-title">{{ t.home.sectionFaq }}</h2>
          <p class="section-subtitle">{{ t.home.sectionFaqSub }}</p>
        </header>
        <div class="principles__grid">
          <article v-for="item in faq" :key="item.index" class="principles__item">
            <span class="principles__index">{{ item.index }}</span>
            <h3 class="principles__title">{{ item.title }}</h3>
            <p class="principles__desc">{{ item.description }}</p>
          </article>
        </div>
      </div>
    </section>
  </PublicLayout>
</template>

<style scoped>
/* Phase 6.4.6：三步上手 */
.quickstart {
  padding-block: 88px;
  background-color: var(--ds-color-surface);
}

.quickstart__steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 24px;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
}

.quickstart__step {
  padding: 24px;
  border: 1px solid var(--ds-color-border);
  border-radius: 12px;
  background: var(--ds-color-surface-raised);
}

.quickstart__index {
  font-family: var(--ds-font-mono);
  font-size: 13px;
  color: var(--ds-color-primary);
}

.quickstart__title {
  margin: 10px 0 6px;
  font-size: 16px;
  font-weight: 600;
}

.quickstart__desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--ds-color-text-muted);
}

.quickstart__cta {
  margin-top: 28px;
}
</style>

<style scoped>
/* ---------- Hero ---------- */
.hero {
  background-color: var(--ds-color-ink-950);
  color: #fff;
  overflow: hidden;
  position: relative;
}

.hero::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.045) 1px, transparent 1px);
  background-size: 48px 48px;
  mask-image: radial-gradient(ellipse 90% 80% at 30% 20%, #000 30%, transparent 75%);
}

.hero::after {
  content: '';
  position: absolute;
  top: -180px;
  right: -120px;
  width: 560px;
  height: 560px;
  border-radius: 999px;
  background: radial-gradient(circle, rgba(36, 86, 230, 0.32) 0%, transparent 65%);
  pointer-events: none;
}

.hero__inner {
  position: relative;
  display: flex;
  align-items: center;
  gap: 40px;
  padding-top: clamp(72px, 12vh, 128px);
  padding-bottom: clamp(72px, 12vh, 128px);
}

.hero__content {
  max-width: 620px;
}

.hero__title {
  font-size: clamp(32px, 5.2vw, 54px);
  font-weight: 700;
  letter-spacing: -0.025em;
  color: #fff;
}

.hero__subtitle {
  margin-top: 20px;
  font-size: clamp(15px, 1.6vw, 17px);
  line-height: 1.75;
  color: rgba(255, 255, 255, 0.72);
  max-width: 560px;
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 32px;
}

.hero__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 40px;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.5);
}

.hero__meta code {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.72);
  background-color: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 6px;
  padding: 2px 7px;
}

.hero__meta-divider {
  color: rgba(255, 255, 255, 0.25);
}

.hero__visual {
  position: relative;
  flex: none;
  width: clamp(360px, 36vw, 500px);
  margin-left: auto;
}

/* 取景标记：背景纹样（衬在演示窗口后方） */
.hero__scope {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 120%;
  transform: translate(-50%, -50%);
  opacity: 0.4;
  z-index: 0;
}

.hero__demo {
  position: relative;
  z-index: 1;
}

/* ---------- 区块通用 ---------- */
.modules,
.principles {
  padding: clamp(56px, 9vh, 88px) 0;
}

.principles {
  background-color: var(--ds-color-surface);
  border-top: 1px solid var(--ds-color-line);
}

.section-header {
  max-width: 560px;
  margin-bottom: 40px;
}

.section-title {
  font-size: clamp(22px, 3vw, 28px);
}

.section-subtitle {
  margin-top: 10px;
  color: var(--ds-color-text-secondary);
}

/* ---------- 模块卡片 ---------- */
.modules__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px;
}

.modules__item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.modules__item-kind {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-color-text-muted);
}

.modules__item-name {
  margin-top: 14px;
  font-size: 17px;
}

.modules__item-desc {
  margin-top: 8px;
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--ds-color-text-secondary);
  min-height: 66px;
}

.modules__item-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ds-color-primary);
  transition: gap 0.15s ease;
}

.modules__item-link:hover {
  gap: 10px;
}

/* ---------- 工程原则 ---------- */
.principles__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 32px;
}

.principles__index {
  font-family: var(--ds-font-mono);
  font-size: 13px;
  color: var(--ds-color-primary);
  border-bottom: 2px solid var(--ds-color-primary-soft);
  padding-bottom: 8px;
}

.principles__title {
  margin-top: 14px;
  font-size: 16px;
}

.principles__desc {
  margin-top: 8px;
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--ds-color-text-secondary);
}

@media (max-width: 880px) {
  .hero__inner {
    flex-direction: column;
    align-items: stretch;
    gap: 32px;
  }

  .hero__visual {
    width: 100%;
    max-width: 520px;
    margin-left: auto;
    margin-right: auto;
  }

  .hero__scope {
    display: none;
  }
}
</style>
