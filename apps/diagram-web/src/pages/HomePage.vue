<script setup lang="ts">
import { onMounted } from 'vue'

import { tracker } from '@digitalscopelab/analytics'
import { DIAGRAM_CORE_PACKAGE } from '@digitalscopelab/diagram-core'
import { DsButton, DsCard, DsTag } from '@digitalscopelab/ui'

import DiagramLayout from '@/layouts/DiagramLayout.vue'

const mainUrl =
  import.meta.env.VITE_MAIN_WEB_URL ?? (import.meta.env.DEV ? 'http://localhost:5173' : '/')

/** 任务导向入口（产品方向：先选择“我要生成什么”） */
interface TaskDefinition {
  id: string
  title: string
  description: string
  status: 'available' | 'planned'
  to?: string
  keywords: string[]
}

onMounted(() => {
  tracker().track({ type: 'page_view', props: { page: 'home' } })
})

const tasks: TaskDefinition[] = [
  {
    id: 'sql-to-er',
    title: 'SQL → ER 图',
    description:
      '粘贴 MySQL 建表语句，自动生成实体关系图：外键关系、主键标识、中文注释全保留，可缩放浏览与导出。',
    status: 'available',
    to: '/sql-to-er-diagram',
    keywords: ['CREATE TABLE', '外键', '鸦脚标记'],
  },
  {
    id: 'code-to-uml',
    title: 'Java → UML 类图',
    description:
      '粘贴 Java 源码，自动生成标准 UML 类图：类/接口/枚举/抽象类、字段与方法可见性、继承/实现/关联/依赖关系完整识别，可编辑与导出。',
    status: 'available',
    to: '/diagram/uml-class',
    keywords: ['Java', '继承', 'UML'],
  },
  {
    id: 'req-to-sequence',
    title: '交互脚本 → 时序图',
    description:
      '用简洁的交互脚本描述业务流程（participant 用户 / 用户 -> 页面: 提交），生成标准 UML 时序图：参与者生命线、消息顺序、返回与自消息完整可编辑。',
    status: 'available',
    to: '/diagram/uml-sequence',
    keywords: ['时序图', '交互脚本', 'UML'],
  },
  {
    id: 'code-to-flowchart',
    title: '流程脚本 → 流程图',
    description:
      '用流程脚本描述步骤与分支（decision 审核通过？/ 审核通过？ --> 修正 [否]），生成标准流程图：起止/过程/决策/输入输出/文档符号与分支标签。',
    status: 'available',
    to: '/diagram/flowchart',
    keywords: ['流程图', '流程脚本', '分支'],
  },
]
</script>

<template>
  <DiagramLayout>
    <section class="tasks">
      <header class="tasks__head">
        <span class="tasks__eyebrow">DigitalScope Diagram</span>
        <h1 class="tasks__title">选择你要生成的专业图</h1>
        <p class="tasks__desc">
          不用从空白画布开始。输入 SQL、代码或需求描述，DigitalScope Diagram
          负责理解结构、生成图形、自动整理布局——你只需要确认与微调。
        </p>
      </header>

      <div class="tasks__grid">
        <RouterLink
          v-for="task in tasks"
          :key="task.id"
          :to="task.to ?? '/'"
          class="tasks__card"
          :class="{ 'tasks__card--planned': task.status === 'planned' }"
          :aria-disabled="task.status === 'planned' || undefined"
          :tabindex="task.status === 'planned' ? -1 : undefined"
        >
          <div class="tasks__card-head">
            <h2 class="tasks__card-title">{{ task.title }}</h2>
            <DsTag :tone="task.status === 'available' ? 'success' : 'neutral'" dot>
              {{ task.status === 'available' ? '可使用' : '规划中' }}
            </DsTag>
          </div>
          <p class="tasks__card-desc">{{ task.description }}</p>
          <div class="tasks__card-foot">
            <span v-if="task.status === 'available'" class="tasks__card-cta">进入工作台 →</span>
            <span v-else class="tasks__card-keywords">{{ task.keywords.join(' · ') }}</span>
          </div>
        </RouterLink>
      </div>

      <div class="tasks__strip">
        <DsCard class="tasks__note">
          <p class="tasks__note-title">游客即可使用</p>
          <p class="tasks__note-text">
            生成、浏览与编辑无需注册；登录后可保存云端项目。领域核心已就位：
            <code>{{ DIAGRAM_CORE_PACKAGE }}</code
            >。
          </p>
          <DsButton variant="secondary" size="sm" :href="mainUrl" external>返回主站</DsButton>
        </DsCard>
      </div>
    </section>
  </DiagramLayout>
</template>

<style scoped>
.tasks {
  max-width: 880px;
  margin: 0 auto;
  padding: clamp(36px, 7vh, 64px) 0 72px;
}

.tasks__head {
  max-width: 620px;
  margin-bottom: 36px;
}

.tasks__eyebrow {
  font-family: var(--ds-font-mono);
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-color-teal);
}

.tasks__title {
  margin-top: 10px;
  font-size: clamp(26px, 4vw, 36px);
}

.tasks__desc {
  margin-top: 12px;
  font-size: 14.5px;
  line-height: 1.8;
  color: var(--ds-color-text-secondary);
}

.tasks__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 14px;
}

.tasks__card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 20px;
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  box-shadow: var(--ds-shadow-sm);
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    border-color 0.18s ease;
}

.tasks__card:not(.tasks__card--planned):hover {
  transform: translateY(-2px);
  box-shadow: var(--ds-shadow-md);
  border-color: color-mix(in srgb, var(--ds-color-primary) 28%, var(--ds-color-line));
}

.tasks__card--planned {
  opacity: 0.62;
  cursor: default;
}

.tasks__card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.tasks__card-title {
  font-size: 15.5px;
}

.tasks__card-desc {
  font-size: 13px;
  line-height: 1.7;
  color: var(--ds-color-text-secondary);
  flex: 1;
}

.tasks__card-foot {
  min-height: 22px;
}

.tasks__card-cta {
  font-size: 13px;
  font-weight: 600;
  color: var(--ds-color-primary);
}

.tasks__card-keywords {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.tasks__strip {
  margin-top: 28px;
}

.tasks__note {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}

.tasks__note-title {
  font-size: 13.5px;
  font-weight: 650;
}

.tasks__note-text {
  font-size: 13px;
  line-height: 1.7;
  color: var(--ds-color-text-secondary);
}

.tasks__note-text code {
  font-size: 12px;
  background-color: var(--ds-color-canvas);
  border: 1px solid var(--ds-color-line);
  border-radius: 5px;
  padding: 1px 5px;
}
</style>
