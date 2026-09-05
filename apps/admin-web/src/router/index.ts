import { createRouter, createWebHistory } from 'vue-router'

import { installRouteProgress } from '@digitalscopelab/ui'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'overview',
      component: () => import('@/pages/OverviewPage.vue'),
      meta: { title: '概览 · DigitalScopeLab Admin', heading: '概览' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
      meta: { title: '页面未找到 · DigitalScopeLab Admin', heading: '页面未找到' },
    },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

installRouteProgress(router)

router.afterEach((to) => {
  const title = to.meta.title
  if (typeof title === 'string') document.title = title
})

export default router
