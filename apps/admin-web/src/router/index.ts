import { createRouter, createWebHistory } from 'vue-router'

import { installRouteProgress } from '@digitalscopelab/ui'

import { useAdminUserStore } from '@/stores/admin-user'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/pages/LoginPage.vue'),
      meta: { title: '登录 · DigitalScopeLab Admin', public: true },
    },
    {
      path: '/',
      name: 'overview',
      component: () => import('@/pages/OverviewPage.vue'),
      meta: { title: '概览 · DigitalScopeLab Admin' },
    },
    {
      path: '/users',
      name: 'users',
      component: () => import('@/pages/UsersPage.vue'),
      meta: { title: '用户 · DigitalScopeLab Admin' },
    },
    {
      path: '/projects',
      name: 'projects',
      component: () => import('@/pages/ProjectsPage.vue'),
      meta: { title: '项目 · DigitalScopeLab Admin' },
    },
    {
      path: '/analytics',
      name: 'analytics',
      component: () => import('@/pages/AnalyticsPage.vue'),
      meta: { title: '使用统计 · DigitalScopeLab Admin' },
    },
    {
      path: '/logs',
      name: 'logs',
      component: () => import('@/pages/LogsPage.vue'),
      meta: { title: '审计日志 · DigitalScopeLab Admin' },
    },
    {
      path: '/config',
      name: 'config',
      component: () => import('@/pages/ConfigPage.vue'),
      meta: { title: '站点配置 · DigitalScopeLab Admin' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
      meta: { title: '页面未找到 · DigitalScopeLab Admin' },
    },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

installRouteProgress(router)

/** 守卫：登录 + ADMIN 角色双重检查 */
router.beforeEach(async (to) => {
  const adminStore = useAdminUserStore()
  if (!adminStore.initialized) await adminStore.fetchMe()

  if (to.meta.public === true) return true

  if (!adminStore.isAdmin) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  return true
})

router.afterEach((to) => {
  const title = to.meta.title
  if (typeof title === 'string') document.title = title
})

export default router
