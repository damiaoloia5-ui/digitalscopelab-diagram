<script setup lang="ts">
import { onMounted } from 'vue'

import { tracker } from '@digitalscopelab/analytics'
import { APP_VERSION } from '@digitalscopelab/config'
import { DsButton, DsCard, DsTag } from '@digitalscopelab/ui'

import PublicLayout from '@/layouts/PublicLayout.vue'

const diagramBase =
  import.meta.env.VITE_DIAGRAM_WEB_URL ?? (import.meta.env.DEV ? 'http://localhost:5174' : '')
// Phase 5（ADR-020/022）：编辑器挂 /editor 子路径，本站是 Diagram 产品 Landing
const diagramUrl = `${diagramBase.replace(/\/$/, '')}/editor`

interface PlatformModule {
  name: string
  kind: string
  phase: 'ready' | 'planned'
  description: string
  href?: string
}

const modules: PlatformModule[] = [
  {
    name: '图表编辑器',
    kind: '核心产品',
    phase: 'ready',
    description:
      '在线专业制图（Release Candidate）：9 类 10 图——SQL→ER、Java→UML 类图、脚本→时序/流程图与用例/活动/DFD/架构/功能结构编辑器，游客免费。',
    href: diagramUrl,
  },
  {
    name: '云端项目',
    kind: '产品能力',
    phase: 'ready',
    description: '登录后可将图表保存为云端项目，跨设备继续编辑；游客模式无需注册即可使用全部图种。',
    href: `${diagramUrl}/projects`,
  },
  {
    name: '统一 API 与管理后台',
    kind: '基础设施',
    phase: 'ready',
    description: 'Diagram 背后的统一后端服务与管理后台，提供账户、云端存储与运营能力（内部系统）。',
  },
]

const phaseLabel: Record<PlatformModule['phase'], string> = {
  ready: '已就绪',
  planned: '规划中',
}

const phaseTone: Record<PlatformModule['phase'], 'success' | 'neutral'> = {
  ready: 'success',
  planned: 'neutral',
}

onMounted(() => {
  tracker().track({ type: 'page_view', props: { page: 'main-home' } })
})

const principles = [
  {
    index: '01',
    title: '工程优先',
    description: '以可长期演进的架构为先：严格类型、统一规范、可测试、可观测，再叠加产品能力。',
  },
  {
    index: '02',
    title: '数据可信',
    description: '不展示伪造的指标与示例数据。界面上出现的每一个数字，都必须来自真实系统。',
  },
  {
    index: '03',
    title: '渐进交付',
    description: '按阶段交付可用能力：本地开发、Staging 验证、生产发布，每一步都可回退、可审计。',
  },
]
</script>

<template>
  <PublicLayout>
    <!-- Hero -->
    <section class="hero">
      <div class="ds-container hero__inner">
        <div class="hero__content">
          <p class="hero__eyebrow">
            <DsTag tone="success" dot>Release Candidate · 即将公开测试</DsTag>
          </p>
          <h1 class="hero__title">为软件工程而生的<br />在线图表工作台</h1>
          <p class="hero__subtitle">
            DigitalScope Diagram 覆盖 9 类 10 种专业图：SQL→ER（双表示法）、Java→UML
            类图、脚本→时序/流程图，以及用例/活动/DFD/架构/功能结构手绘编辑器——确定性解析生成与专业手工编辑，游客免费。
          </p>
          <div class="hero__actions">
            <DsButton href="#modules">了解产品能力</DsButton>
            <DsButton variant="glass" :href="diagramUrl" external
              >进入 DigitalScope Diagram</DsButton
            >
          </div>
          <p class="hero__meta">
            <code>v{{ APP_VERSION }}</code>
            <span class="hero__meta-divider">/</span>
            <code>api&nbsp;/health</code>
            <span class="hero__meta-divider">/</span>
            <span>monorepo · vue · express · prisma</span>
          </p>
        </div>

        <!-- 取景标记装饰 -->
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
      </div>
    </section>

    <!-- 平台模块 -->
    <section id="modules" class="modules">
      <div class="ds-container">
        <header class="section-header">
          <h2 class="section-title">产品能力</h2>
          <p class="section-subtitle">
            以下为本产品当前的真实交付状态，未交付的能力不会伪装成可用。
          </p>
        </header>
        <div class="modules__grid">
          <DsCard v-for="item in modules" :key="item.name" class="modules__item" interactive>
            <div class="modules__item-head">
              <span class="modules__item-kind">{{ item.kind }}</span>
              <DsTag :tone="phaseTone[item.phase]" dot>{{ phaseLabel[item.phase] }}</DsTag>
            </div>
            <h3 class="modules__item-name">{{ item.name }}</h3>
            <p class="modules__item-desc">{{ item.description }}</p>
            <a
              v-if="item.href"
              class="modules__item-link"
              :href="item.href"
              target="_blank"
              rel="noopener noreferrer"
            >
              查看产品 <span aria-hidden="true">→</span>
            </a>
          </DsCard>
        </div>
      </div>
    </section>

    <!-- 工程原则 -->
    <section id="principles" class="principles">
      <div class="ds-container">
        <header class="section-header">
          <h2 class="section-title">工程原则</h2>
          <p class="section-subtitle">这个平台如何被构建，决定了它能走多远。</p>
        </header>
        <div class="principles__grid">
          <article v-for="principle in principles" :key="principle.index" class="principles__item">
            <span class="principles__index">{{ principle.index }}</span>
            <h3 class="principles__title">{{ principle.title }}</h3>
            <p class="principles__desc">{{ principle.description }}</p>
          </article>
        </div>
      </div>
    </section>
  </PublicLayout>
</template>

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

.hero__eyebrow {
  margin-bottom: 20px;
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

.hero__scope {
  flex: none;
  width: clamp(220px, 28vw, 340px);
  margin-left: auto;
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
  .hero__scope {
    display: none;
  }
}
</style>
