<script setup lang="ts">
import { computed, onMounted } from 'vue'

import { tracker } from '@digitalscopelab/analytics'
import { DsButton } from '@digitalscopelab/ui'

import DiagramLayout from '@/layouts/DiagramLayout.vue'
import { useI18n } from '@/locales'

/**
 * DigitalScope Diagram 产品首页（落地页）。
 * 信息架构：Hero（产品定位 + CTA）→ 图种矩阵（三组十图）→ 生成方式说明 → 能力说明。
 * 原则：像正式产品页，不像开发汇报页——不放技术栈、不放 API 状态、不放阶段标签。
 */

const { t } = useI18n()

interface ToolEntry {
  id: string
  title: string
  description: string
  to: string
  /** 生成方式：generate = 确定性解析生成；manual = 手工编辑 + 示例模板 */
  mode: 'generate' | 'manual'
  modeLabel: string
}

interface ToolGroup {
  id: string
  title: string
  subtitle: string
  tools: ToolEntry[]
}

onMounted(() => {
  tracker().track({ type: 'page_view', props: { page: 'home' } })
})

/** 滚动到图种矩阵（scrollIntoView 在常规浏览器与内嵌 webview 下都可靠） */
function scrollToTools(): void {
  document.querySelector('#tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const toolGroups = computed<ToolGroup[]>(() => {
  const h = t.value.pages.home
  const entry = (
    id: string,
    to: string,
    mode: 'generate' | 'manual',
    e: { title: string; description: string; mode: string },
  ): ToolEntry => ({ id, to, mode, title: e.title, description: e.description, modeLabel: e.mode })
  return [
    {
      id: 'database',
      title: h.groups.database.title,
      subtitle: h.groups.database.subtitle,
      tools: [entry('sql-to-er', '/sql-to-er-diagram', 'generate', { ...h.entries.sqlToEr })],
    },
    {
      id: 'uml',
      title: h.groups.uml.title,
      subtitle: h.groups.uml.subtitle,
      tools: [
        entry('uml-class', '/diagram/uml-class', 'generate', { ...h.entries.umlClass }),
        entry('uml-use-case', '/diagram/uml-use-case', 'manual', { ...h.entries.umlUseCase }),
        entry('uml-sequence', '/diagram/uml-sequence', 'generate', { ...h.entries.umlSequence }),
        entry('uml-activity', '/diagram/uml-activity', 'manual', { ...h.entries.umlActivity }),
      ],
    },
    {
      id: 'software-design',
      title: h.groups.softwareDesign.title,
      subtitle: h.groups.softwareDesign.subtitle,
      tools: [
        entry('flowchart', '/diagram/flowchart', 'generate', { ...h.entries.flowchart }),
        entry('dfd', '/diagram/dfd', 'manual', { ...h.entries.dfd }),
        entry('architecture', '/diagram/architecture', 'manual', { ...h.entries.architecture }),
        entry('functional-module', '/diagram/functional-module', 'manual', {
          ...h.entries.functionalModule,
        }),
      ],
    },
  ]
})

const capabilities = computed(() => {
  const c = t.value.pages.home.caps
  return [
    { title: c.onlineEditing.title, description: c.onlineEditing.description },
    { title: c.autoLayout.title, description: c.autoLayout.description },
    { title: c.export.title, description: c.export.description },
    { title: c.cloudSave.title, description: c.cloudSave.description },
  ]
})
</script>

<template>
  <DiagramLayout>
    <!-- Hero：产品定位 + 主行动 -->
    <section class="hero">
      <div class="hero__inner">
        <h1 class="hero__title">DigitalScope Diagram</h1>
        <p class="hero__tagline">{{ t.pages.home.hero.tagline }}</p>
        <p class="hero__subtitle">
          {{ t.pages.home.hero.subtitle }}
        </p>
        <div class="hero__actions">
          <DsButton :to="toolGroups[0]?.tools[0]?.to" class="hero__cta">{{
            t.pages.home.hero.cta
          }}</DsButton>
          <DsButton variant="ghost" class="hero__cta-secondary" @click="scrollToTools">{{
            t.pages.home.hero.ctaSecondary
          }}</DsButton>
        </div>
        <p class="hero__hint">{{ t.pages.home.hero.hint }}</p>
      </div>
    </section>

    <!-- 图种矩阵 -->
    <section id="tools" class="tools">
      <header class="tools__head">
        <h2 class="tools__title">{{ t.pages.home.toolsSection.title }}</h2>
        <p class="tools__subtitle">{{ t.pages.home.toolsSection.subtitle }}</p>
      </header>
      <div v-for="group in toolGroups" :key="group.id" class="tools__group">
        <div class="tools__group-head">
          <h3 class="tools__group-title">{{ group.title }}</h3>
          <span class="tools__group-subtitle">{{ group.subtitle }}</span>
        </div>
        <div class="tools__grid">
          <RouterLink v-for="tool in group.tools" :key="tool.id" :to="tool.to" class="tool-card">
            <div class="tool-card__head">
              <h4 class="tool-card__title">{{ tool.title }}</h4>
              <span class="tool-card__mode" :class="`tool-card__mode--${tool.mode}`">
                {{ tool.modeLabel }}
              </span>
            </div>
            <p class="tool-card__desc">{{ tool.description }}</p>
            <span class="tool-card__cta">{{ t.pages.home.toolsSection.openTool }}</span>
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- 生成方式说明 -->
    <section class="modes">
      <h2 class="modes__title">{{ t.pages.home.modes.title }}</h2>
      <div class="modes__grid">
        <div class="modes__item">
          <h3 class="modes__item-title">{{ t.pages.home.modes.generateTitle }}</h3>
          <p class="modes__item-desc">
            {{ t.pages.home.modes.generateDesc }}
          </p>
        </div>
        <div class="modes__item">
          <h3 class="modes__item-title">{{ t.pages.home.modes.manualTitle }}</h3>
          <p class="modes__item-desc">
            {{ t.pages.home.modes.manualDesc }}
          </p>
        </div>
      </div>
    </section>

    <!-- 能力说明 -->
    <section class="caps">
      <h2 class="caps__title">{{ t.pages.home.caps.title }}</h2>
      <div class="caps__grid">
        <div v-for="cap in capabilities" :key="cap.title" class="caps__item">
          <h3 class="caps__item-title">{{ cap.title }}</h3>
          <p class="caps__item-desc">{{ cap.description }}</p>
        </div>
      </div>
    </section>
  </DiagramLayout>
</template>

<style scoped>
.hero {
  padding: 72px 24px 56px;
  text-align: center;
  background: linear-gradient(180deg, var(--ds-bg-subtle, #f8fafc) 0%, var(--ds-bg, #fff) 100%);
  border-bottom: 1px solid var(--ds-border, #e2e8f0);
}
.hero__inner {
  max-width: 720px;
  margin: 0 auto;
}
.hero__title {
  margin: 0;
  font-size: clamp(30px, 5vw, 42px);
  font-weight: 750;
  letter-spacing: -0.5px;
  color: var(--ds-text, #0f172a);
}
.hero__tagline {
  margin: 10px 0 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--ds-primary, #2563eb);
}
.hero__subtitle {
  margin: 14px 0 0;
  font-size: 15px;
  line-height: 1.75;
  color: var(--ds-text-muted, #475569);
}
.hero__actions {
  margin-top: 26px;
  display: flex;
  gap: 12px;
  justify-content: center;
  flex-wrap: wrap;
}
.hero__cta,
.hero__cta-secondary {
  font-size: 15px;
  padding: 10px 26px;
}
.hero__hint {
  margin: 18px 0 0;
  font-size: 13px;
  color: var(--ds-text-muted, #94a3b8);
}

.tools {
  max-width: 1080px;
  margin: 0 auto;
  padding: 48px 24px 24px;
  /* scrollIntoView 到本区时预留顶栏 */
  scroll-margin-top: 88px;
}
.tools__head {
  text-align: center;
  margin-bottom: 32px;
}
.tools__title {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  color: var(--ds-text, #0f172a);
}
.tools__subtitle {
  margin: 8px 0 0;
  font-size: 14px;
  color: var(--ds-text-muted, #64748b);
}
.tools__group {
  margin-bottom: 32px;
}
.tools__group-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 14px;
}
.tools__group-title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  color: var(--ds-text, #0f172a);
}
.tools__group-subtitle {
  font-size: 13px;
  color: var(--ds-text-muted, #94a3b8);
}
.tools__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 14px;
}
.tool-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px 20px 14px;
  border: 1px solid var(--ds-border, #e2e8f0);
  border-radius: 12px;
  background: var(--ds-bg, #fff);
  text-decoration: none;
  color: inherit;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}
.tool-card:hover {
  border-color: var(--ds-primary, #2563eb);
  box-shadow: 0 4px 16px rgba(37, 99, 235, 0.08);
}
.tool-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.tool-card__title {
  margin: 0;
  font-size: 16px;
  font-weight: 650;
  color: var(--ds-text, #0f172a);
}
.tool-card__mode {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 999px;
}
.tool-card__mode--generate {
  background: #eff6ff;
  color: #1d4ed8;
}
.tool-card__mode--manual {
  background: #f0fdf4;
  color: #15803d;
}
.tool-card__desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ds-text-muted, #64748b);
  flex: 1;
}
.tool-card__cta {
  font-size: 13px;
  font-weight: 600;
  color: var(--ds-primary, #2563eb);
}

.modes {
  max-width: 860px;
  margin: 0 auto;
  padding: 40px 24px;
}
.modes__title {
  margin: 0 0 20px;
  text-align: center;
  font-size: 22px;
  font-weight: 700;
  color: var(--ds-text, #0f172a);
}
.modes__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 16px;
}
.modes__item {
  padding: 20px 22px;
  border: 1px solid var(--ds-border, #e2e8f0);
  border-radius: 12px;
  background: var(--ds-bg-subtle, #f8fafc);
}
.modes__item-title {
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 650;
  color: var(--ds-text, #0f172a);
}
.modes__item-desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--ds-text-muted, #475569);
}

.caps {
  max-width: 1080px;
  margin: 0 auto;
  padding: 24px 24px 64px;
}
.caps__title {
  margin: 0 0 18px;
  text-align: center;
  font-size: 22px;
  font-weight: 700;
  color: var(--ds-text, #0f172a);
}
.caps__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
}
.caps__item {
  padding: 16px 18px;
  border: 1px solid var(--ds-border, #e2e8f0);
  border-radius: 10px;
}
.caps__item-title {
  margin: 0 0 6px;
  font-size: 14px;
  font-weight: 650;
  color: var(--ds-text, #1e293b);
}
.caps__item-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--ds-text-muted, #64748b);
}

@media (max-width: 640px) {
  .hero {
    padding: 48px 16px 40px;
  }
  .hero__actions {
    flex-direction: column;
    align-items: stretch;
  }
  .tools__grid {
    grid-template-columns: 1fr;
  }
}
</style>
