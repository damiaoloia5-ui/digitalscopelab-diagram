<script setup lang="ts">
import { DIAGRAM_CORE_PACKAGE } from '@digitalscopelab/diagram-core'
import { DsButton, DsCard, DsTag } from '@digitalscopelab/ui'

import DiagramLayout from '@/layouts/DiagramLayout.vue'

const mainUrl =
  import.meta.env.VITE_MAIN_WEB_URL ?? (import.meta.env.DEV ? 'http://localhost:5173' : '/')

const plannedCapabilities = [
  {
    title: 'SQL 到 ER 图',
    description: '粘贴建表语句，自动生成实体关系图，支持主流方言。',
  },
  {
    title: 'UML 工程图',
    description: '类图、时序图等软件工程常用图的绘制与导出。',
  },
  {
    title: '浏览器内编辑器',
    description: 'Canvas 画布、属性面板与自动布局。',
  },
  {
    title: '云端项目（远期）',
    description: '登录后保存图表到云端，跨设备访问。',
  },
]
</script>

<template>
  <DiagramLayout>
    <section class="placeholder">
      <div class="placeholder__head">
        <h1 class="placeholder__title">DigitalScope Diagram</h1>
        <p class="placeholder__tagline">软件工程图在线生成与编辑器</p>
        <div class="placeholder__status">
          <DsTag tone="warning" dot>构建中 · 未发布</DsTag>
        </div>
        <p class="placeholder__desc">
          本页面是产品的入口占位页。Diagram 的编辑器、SQL 解析与图形能力正在
          <code>packages/diagram-core</code> 领域层中逐步构建，以下为已规划的交付方向，
          当前均未上线。
        </p>
      </div>

      <div class="placeholder__grid">
        <DsCard
          v-for="capability in plannedCapabilities"
          :key="capability.title"
          class="placeholder__item"
        >
          <h2 class="placeholder__item-title">{{ capability.title }}</h2>
          <p class="placeholder__item-desc">{{ capability.description }}</p>
        </DsCard>
      </div>

      <div class="placeholder__foot">
        <code class="placeholder__core">{{ DIAGRAM_CORE_PACKAGE }} · 已接入</code>
        <DsButton variant="secondary" :href="mainUrl" external>返回 DigitalScopeLab 主站</DsButton>
      </div>
    </section>
  </DiagramLayout>
</template>

<style scoped>
.placeholder {
  max-width: 760px;
  margin-inline: auto;
  padding: clamp(48px, 9vh, 96px) 0 72px;
}

.placeholder__head {
  text-align: center;
}

.placeholder__title {
  font-size: clamp(28px, 4.4vw, 40px);
  letter-spacing: -0.02em;
}

.placeholder__tagline {
  margin-top: 10px;
  font-size: 15.5px;
  color: var(--ds-color-text-secondary);
}

.placeholder__status {
  margin-top: 16px;
}

.placeholder__desc {
  margin: 18px auto 0;
  max-width: 560px;
  font-size: 14px;
  line-height: 1.8;
  color: var(--ds-color-text-secondary);
}

.placeholder__desc code {
  background-color: var(--ds-color-canvas);
  border: 1px solid var(--ds-color-line);
  border-radius: 6px;
  padding: 1px 6px;
  font-size: 12.5px;
}

.placeholder__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 14px;
  margin-top: 40px;
  text-align: left;
}

.placeholder__item-title {
  font-size: 14.5px;
}

.placeholder__item-desc {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ds-color-text-secondary);
}

.placeholder__foot {
  margin-top: 40px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
}

.placeholder__core {
  font-size: 12px;
  color: var(--ds-color-text-muted);
  background-color: var(--ds-color-surface);
  border: 1px dashed var(--ds-color-line);
  border-radius: 8px;
  padding: 6px 12px;
}
</style>
