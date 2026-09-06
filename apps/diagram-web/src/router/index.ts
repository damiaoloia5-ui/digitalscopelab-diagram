import { watch } from 'vue'
import { createRouter, createWebHistory, type RouteMeta } from 'vue-router'

import { installRouteProgress } from '@digitalscopelab/ui'

import { currentDictionary, locale } from '@/locales'
import type { LocaleSchema } from '@/locales/zh-CN'

const router = createRouter({
  // Phase 5（ADR-020/022）：编辑器挂在 /editor 子路径（与 vite base 一致）
  history: createWebHistory('/editor/'),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/pages/HomePage.vue'),
      meta: { page: 'home' },
    },
    {
      path: '/sql-to-er-diagram',
      name: 'sql-to-er',
      component: () => import('@/pages/SqlToErPage.vue'),
      meta: { page: 'sqlToEr' },
    },
    {
      path: '/diagram/uml-class',
      name: 'uml-class',
      component: () => import('@/pages/UmlClassPage.vue'),
      meta: { page: 'umlClass' },
    },
    {
      path: '/diagram/uml-sequence',
      name: 'uml-sequence',
      component: () => import('@/pages/SequencePage.vue'),
      meta: { page: 'umlSequence' },
    },
    {
      path: '/diagram/uml-use-case',
      name: 'uml-use-case',
      component: () => import('@/pages/UseCasePage.vue'),
      meta: { page: 'umlUseCase' },
    },
    {
      path: '/diagram/uml-activity',
      name: 'uml-activity',
      component: () => import('@/pages/ActivityPage.vue'),
      meta: { page: 'umlActivity' },
    },
    {
      path: '/diagram/dfd',
      name: 'dfd',
      component: () => import('@/pages/DfdPage.vue'),
      meta: { page: 'dfd' },
    },
    {
      path: '/diagram/functional-module',
      name: 'functional-module',
      component: () => import('@/pages/FunctionalModulePage.vue'),
      meta: { page: 'functionalModule' },
    },
    {
      path: '/diagram/architecture',
      name: 'architecture',
      component: () => import('@/pages/ArchitecturePage.vue'),
      meta: { page: 'architecture' },
    },
    {
      path: '/diagram/flowchart',
      name: 'flowchart',
      component: () => import('@/pages/FlowchartPage.vue'),
      meta: { page: 'flowchart' },
    },
    {
      path: '/projects',
      name: 'projects',
      component: () => import('@/pages/ProjectsPage.vue'),
      meta: { page: 'projects' },
    },
    {
      path: '/projects/:id',
      name: 'project-detail',
      component: () => import('@/pages/ProjectDetailPage.vue'),
      meta: { page: 'projectDetail' },
    },
    {
      path: '/account',
      name: 'account',
      component: () => import('@/pages/AccountPage.vue'),
      meta: { page: 'account' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
      meta: { notFound: true },
    },
  ],
  scrollBehavior(to) {
    // 锚点路由（如首页「查看全部图种」）滚动到目标区块，预留顶栏高度
    if (to.hash.length > 0) return { el: to.hash, top: 96 }
    return { top: 0 }
  },
})

installRouteProgress(router)

declare module 'vue-router' {
  interface RouteMeta {
    page?: keyof LocaleSchema['pages']
    notFound?: boolean
  }
}

/** 页面标题与描述动态注入（SEO 基础，SPA 无 SSR 方案）；Phase 8B 起词典驱动 */
router.afterEach((to) => {
  applyPageMeta(to.meta)
})

// 语言切换时刷新文档元信息（Phase 8B）
watch(locale, () => {
  applyPageMeta(router.currentRoute.value.meta)
})

function applyPageMeta(meta: RouteMeta): void {
  const dict = currentDictionary()
  if (meta.notFound === true) {
    document.title = dict.notFound.title
    return
  }
  const page = meta.page
  if (page === undefined) return
  const section = dict.pages[page]
  document.title = section.title

  const description = 'description' in section ? section.description : undefined
  if (description !== undefined) {
    let element = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (element === null) {
      element = document.createElement('meta')
      element.name = 'description'
      document.head.appendChild(element)
    }
    element.content = description
  }
}

export default router
