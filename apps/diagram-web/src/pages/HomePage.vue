<script setup lang="ts">
import { onMounted } from 'vue'

import { tracker } from '@digitalscopelab/analytics'
import { DsButton } from '@digitalscopelab/ui'

import DiagramLayout from '@/layouts/DiagramLayout.vue'

/**
 * DigitalScope Diagram 产品首页（落地页）。
 * 信息架构：Hero（产品定位 + CTA）→ 图种矩阵（三组十图）→ 生成方式说明 → 能力说明。
 * 原则：像正式产品页，不像开发汇报页——不放技术栈、不放 API 状态、不放阶段标签。
 */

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

const toolGroups: ToolGroup[] = [
  {
    id: 'database',
    title: '数据库设计',
    subtitle: '从建表语句到实体关系模型',
    tools: [
      {
        id: 'sql-to-er',
        title: 'ER 实体关系图',
        description:
          '粘贴 MySQL 建表语句，自动生成实体关系图。外键、主键、中文注释全保留；支持鸦脚与陈氏双表示法。',
        to: '/sql-to-er-diagram',
        mode: 'generate',
        modeLabel: 'SQL 生成',
      },
    ],
  },
  {
    id: 'uml',
    title: 'UML 建模',
    subtitle: '面向对象分析与设计的标准图',
    tools: [
      {
        id: 'uml-class',
        title: 'UML 类图',
        description:
          '粘贴 Java 源码，自动生成类图：类/接口/枚举、可见性、继承/实现/关联/依赖关系完整识别。',
        to: '/diagram/uml-class',
        mode: 'generate',
        modeLabel: 'Java 生成',
      },
      {
        id: 'uml-use-case',
        title: 'UML 用例图',
        description:
          '角色、用例、系统边界与 «include»/«extend»/泛化关系，边界自动包络，附选课系统示例模板。',
        to: '/diagram/uml-use-case',
        mode: 'manual',
        modeLabel: '编辑器',
      },
      {
        id: 'uml-sequence',
        title: 'UML 时序图',
        description:
          '书写简洁的交互脚本生成时序图：参与者生命线、消息顺序、激活条与 alt/opt/loop 片段。',
        to: '/diagram/uml-sequence',
        mode: 'generate',
        modeLabel: '脚本生成',
      },
      {
        id: 'uml-activity',
        title: 'UML 活动图',
        description: '初始/决策/分叉/汇合/终点与守卫条件，支持泳道分带，附用户注册流程示例模板。',
        to: '/diagram/uml-activity',
        mode: 'manual',
        modeLabel: '编辑器',
      },
    ],
  },
  {
    id: 'software-design',
    title: '软件设计',
    subtitle: '流程、数据与架构的表达',
    tools: [
      {
        id: 'flowchart',
        title: '流程图',
        description: '书写流程脚本生成标准流程图：起止/过程/决策/输入输出符号与分支标签清晰规整。',
        to: '/diagram/flowchart',
        mode: 'generate',
        modeLabel: '脚本生成',
      },
      {
        id: 'dfd',
        title: '数据流图（DFD）',
        description: 'Yourdon/DeMarco 标准：外部实体、过程、数据存储与数据流，内置非法直连校验。',
        to: '/diagram/dfd',
        mode: 'manual',
        modeLabel: '编辑器',
      },
      {
        id: 'architecture',
        title: '架构图',
        description:
          '20 种预置组件与自定义组件、分组分层边界、协议标注（HTTPS/REST/SQL），附三层示例模板。',
        to: '/diagram/architecture',
        mode: 'manual',
        modeLabel: '编辑器',
      },
      {
        id: 'functional-module',
        title: '功能结构图',
        description:
          '系统-模块-子模块-功能层级树（课设/毕设常用），树形布局、环预防校验，附学生管理系统示例。',
        to: '/diagram/functional-module',
        mode: 'manual',
        modeLabel: '编辑器',
      },
    ],
  },
]

const capabilities = [
  { title: '在线编辑', description: '拖拽、缩放、选中、检查器编辑，全部操作可撤销重做' },
  { title: '自动布局', description: '一键整理：层级/树形/泳道专用算法，连线避障不穿节点' },
  { title: '导出', description: '矢量 SVG、高清 PNG（2x）、JSON 文档格式互换' },
  { title: '云端保存', description: '无需登录即可开始绘图，登录后可保存到云端项目' },
]
</script>

<template>
  <DiagramLayout>
    <!-- Hero：产品定位 + 主行动 -->
    <section class="hero">
      <div class="hero__inner">
        <h1 class="hero__title">DigitalScope Diagram</h1>
        <p class="hero__tagline">面向软件工程的在线专业制图工具</p>
        <p class="hero__subtitle">
          覆盖数据库设计、UML 建模与软件设计场景的 9 类 10 种专业图：输入 SQL、Java
          源码或图表脚本自动生成，或从示例模板开始手工绘制。
        </p>
        <div class="hero__actions">
          <DsButton :to="toolGroups[0]?.tools[0]?.to" class="hero__cta">开始绘图</DsButton>
          <DsButton variant="ghost" class="hero__cta-secondary" @click="scrollToTools"
            >查看全部图种</DsButton
          >
        </div>
        <p class="hero__hint">无需登录即可开始 · 登录后可保存到云端</p>
      </div>
    </section>

    <!-- 图种矩阵 -->
    <section id="tools" class="tools">
      <header class="tools__head">
        <h2 class="tools__title">支持的图种</h2>
        <p class="tools__subtitle">每张图都是完整的编辑器：生成或手绘后可继续编辑、校验与导出</p>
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
            <span class="tool-card__cta">进入工作台 →</span>
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- 生成方式说明 -->
    <section class="modes">
      <h2 class="modes__title">两种创建方式</h2>
      <div class="modes__grid">
        <div class="modes__item">
          <h3 class="modes__item-title">确定性解析生成</h3>
          <p class="modes__item-desc">
            粘贴源文本一键生成：MySQL 建表语句 → ER 图；Java 源码 → UML 类图；交互脚本 →
            时序图；流程脚本 → 流程图。同输入同输出，结果确定可复现。
          </p>
        </div>
        <div class="modes__item">
          <h3 class="modes__item-title">专业手工编辑</h3>
          <p class="modes__item-desc">
            用例图、活动图、DFD、架构图、功能结构图从空白画布或示例模板开始：调色板添加元素、
            连线工具建立关系，检查器编辑属性，实时校验提示。
          </p>
        </div>
      </div>
    </section>

    <!-- 能力说明 -->
    <section class="caps">
      <h2 class="caps__title">编辑器能力</h2>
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
