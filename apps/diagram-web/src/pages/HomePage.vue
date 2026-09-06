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

interface TaskGroup {
  id: string
  title: string
  tasks: TaskDefinition[]
}

onMounted(() => {
  tracker().track({ type: 'page_view', props: { page: 'home' } })
})

const taskGroups: TaskGroup[] = [
  {
    id: 'database',
    title: '数据库设计',
    tasks: [
      {
        id: 'sql-to-er',
        title: 'SQL → ER 图',
        description:
          '粘贴 MySQL 建表语句，自动生成实体关系图：外键关系、主键标识、中文注释全保留；支持鸦脚（关系型）与陈氏双表示法切换、可缩放浏览与导出。',
        status: 'available',
        to: '/sql-to-er-diagram',
        keywords: ['CREATE TABLE', '外键', '鸦脚标记', '陈氏表示法'],
      },
    ],
  },
  {
    id: 'uml',
    title: 'UML 建模',
    tasks: [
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
        id: 'uml-use-case',
        title: 'UML 用例图',
        description:
          '在线绘制标准用例图：角色、用例、系统边界，关联/«include»/«extend»/泛化关系与专业箭头标记，边界自动包络内部用例。',
        status: 'available',
        to: '/diagram/uml-use-case',
        keywords: ['用例', 'Actor', 'include', 'extend'],
      },
      {
        id: 'req-to-sequence',
        title: '交互脚本 → 时序图',
        description:
          '用简洁的交互脚本描述业务流程（participant 用户 / 用户 -> 页面: 提交），生成标准 UML 时序图：生命线、消息顺序、激活条与 alt/opt/loop 片段完整可编辑。',
        status: 'available',
        to: '/diagram/uml-sequence',
        keywords: ['时序图', '交互脚本', 'UML', '激活条', '组合片段'],
      },
      {
        id: 'uml-activity',
        title: 'UML 活动图',
        description:
          '在线绘制标准活动图：初始/动作/决策/汇合/分叉/汇接/终点符号、守卫条件与泳道（按角色分带），自动布局分支清晰。',
        status: 'available',
        to: '/diagram/uml-activity',
        keywords: ['活动图', '泳道', '分叉', '守卫'],
      },
    ],
  },
  {
    id: 'software-design',
    title: '软件设计',
    tasks: [
      {
        id: 'code-to-flowchart',
        title: '流程脚本 → 流程图',
        description:
          '用流程脚本描述步骤与分支（decision 审核通过？/ 审核通过？ --> 修正 [否]），生成标准流程图：起止/过程/决策/输入输出/文档符号与分支标签。',
        status: 'available',
        to: '/diagram/flowchart',
        keywords: ['流程图', '流程脚本', '分支'],
      },
      {
        id: 'dfd',
        title: '数据流图（DFD）',
        description:
          '在线绘制 Yourdon/DeMarco 标准数据流图：外部实体、过程、数据存储与数据流；内置非法直连校验（如外部实体直连数据存储）。',
        status: 'available',
        to: '/diagram/dfd',
        keywords: ['DFD', '数据流', 'Yourdon', '过程'],
      },
      {
        id: 'architecture',
        title: '架构图',
        description:
          '在线绘制软件架构图：20 种预置组件（浏览器/网关/数据库/缓存/消息队列…）与自定义组件、分组分层边界、协议标注（HTTPS/REST/SQL）。',
        status: 'available',
        to: '/diagram/architecture',
        keywords: ['架构', '组件', '分层', '协议'],
      },
      {
        id: 'functional-module',
        title: '功能结构图',
        description:
          '在线绘制软件工程功能结构图：系统-模块-子模块-功能层级树（课设/毕设/报告常用），树形自动布局、层级环预防校验。',
        status: 'available',
        to: '/diagram/functional-module',
        keywords: ['功能结构', '模块', '层级', '课设'],
      },
    ],
  },
]
</script>

<template>
  <DiagramLayout>
    <section class="tasks">
      <header class="tasks__head">
        <span class="tasks__eyebrow">DigitalScope Diagram</span>
        <h1 class="tasks__title">选择你要绘制的专业图</h1>
        <p class="tasks__desc">
          不用从空白画布开始。输入 SQL、代码或需求描述，DigitalScope Diagram
          负责理解结构、生成图形、自动整理布局——你只需要确认与微调。
        </p>
      </header>

      <section v-for="group in taskGroups" :key="group.id" class="tasks__group">
        <h2 class="tasks__group-title">{{ group.title }}</h2>
        <div class="tasks__grid">
          <RouterLink
            v-for="task in group.tasks"
            :key="task.id"
            :to="task.to ?? '/'"
            class="tasks__card"
            :class="{ 'tasks__card--planned': task.status === 'planned' }"
            :aria-disabled="task.status === 'planned' || undefined"
            :tabindex="task.status === 'planned' ? -1 : undefined"
          >
            <div class="tasks__card-head">
              <h3 class="tasks__card-title">{{ task.title }}</h3>
              <DsTag :tone="task.status === 'available' ? 'success' : 'neutral'" dot>
                {{ task.status === 'available' ? '可使用' : '规划中' }}
              </DsTag>
            </div>
            <p class="tasks__card-desc">{{ task.description }}</p>
            <span class="tasks__card-foot">进入工作台 →</span>
          </RouterLink>
        </div>
      </section>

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

.tasks__group {
  margin-bottom: 28px;
}
.tasks__group-title {
  font-size: 15px;
  font-weight: 650;
  color: var(--ds-text-muted, #64748b);
  margin: 0 0 12px;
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
