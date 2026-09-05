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
        title: 'SQL 在线生成 ER 图 · MySQL 建表语句转实体关系图 · DigitalScope Diagram',
        description:
          '在线把 MySQL CREATE TABLE 语句转换为标准 ER 实体关系图：自动解析外键、主键与注释，支持缩放浏览、编辑与导出，游客免费使用。',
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
