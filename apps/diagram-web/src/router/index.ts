import { createRouter, createWebHistory } from 'vue-router'

import { installRouteProgress } from '@digitalscopelab/ui'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/pages/HomePage.vue'),
      meta: { title: 'DigitalScope Diagram · 构建中' },
    },
    {
      path: '/sql-to-er-diagram',
      name: 'sql-to-er',
      component: () => import('@/pages/SqlToErPage.vue'),
    },
    {
      path: '/diagram/uml-class',
      name: 'uml-class',
      component: () => import('@/pages/UmlClassPage.vue'),
      meta: {
        title: 'Java 源码在线生成 UML 类图 · DigitalScope Diagram',
        description:
          '在线把 Java 源码转换为标准 UML 类图：自动识别类/接口/枚举/抽象类、字段与方法可见性、继承/实现/关联/依赖关系，支持编辑、自动布局与导出，游客免费使用。',
      },
    },
    {
      path: '/diagram/uml-sequence',
      name: 'uml-sequence',
      component: () => import('@/pages/SequencePage.vue'),
      meta: {
        title: '交互脚本在线生成 UML 时序图 · DigitalScope Diagram',
        description:
          '用简洁的交互脚本（participant 用户 / 用户 -> 页面: 提交）在线生成标准 UML 时序图：参与者生命线、消息顺序、返回与自消息，支持编辑与导出，游客免费使用。',
      },
    },
    {
      path: '/diagram/flowchart',
      name: 'flowchart',
      component: () => import('@/pages/FlowchartPage.vue'),
      meta: {
        title: '流程脚本在线生成流程图 · DigitalScope Diagram',
        description:
          '用流程脚本在线生成标准流程图：起止/过程/决策/输入输出/文档符号与分支标签，支持编辑、自动布局与导出，游客免费使用。',
      },
    },
    {
      path: '/projects',
      name: 'projects',
      component: () => import('@/pages/ProjectsPage.vue'),
      meta: { title: '我的项目 · DigitalScope Diagram' },
    },
    {
      path: '/projects/:id',
      name: 'project-detail',
      component: () => import('@/pages/ProjectDetailPage.vue'),
      meta: { title: '项目图表 · DigitalScope Diagram' },
    },
    {
      path: '/account',
      name: 'account',
      component: () => import('@/pages/AccountPage.vue'),
      meta: { title: '账号中心 · DigitalScope Diagram' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
      meta: { title: '页面未找到 · DigitalScope Diagram' },
    },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

installRouteProgress(router)

/** 页面标题与描述动态注入（SEO 基础，SPA 无 SSR 方案） */
router.afterEach((to) => {
  const title = to.meta.title
  if (typeof title === 'string') document.title = title

  if (typeof to.meta.description === 'string') {
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (description === null) {
      description = document.createElement('meta')
      description.name = 'description'
      document.head.appendChild(description)
    }
    description.content = to.meta.description
  }
})

export default router
