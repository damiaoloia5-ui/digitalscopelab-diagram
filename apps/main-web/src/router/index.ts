import { createRouter, createWebHistory } from 'vue-router'

import { installRouteProgress } from '@digitalscopelab/ui'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/pages/HomePage.vue'),
      meta: {
        title: 'DigitalScope Diagram · 在线专业制图与软件工程图表平台',
        description:
          'DigitalScope Diagram 产品页：在线 SQL 转 ER 图（MySQL 建表语句一键生成实体关系图）、Java 转 UML 类图、脚本生成时序/流程图，以及用例/活动/DFD/架构/功能结构编辑器，游客免费。',
      },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
      meta: { title: '页面未找到 · DigitalScope Diagram' },
    },
  ],
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, behavior: 'smooth' }
    return { top: 0 }
  },
})

installRouteProgress(router)

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    description?: string
  }
}

import { publicConfig } from '@/config'

const SITE_NAME = 'DigitalScope Diagram'

/** SPA 动态 SEO：title/description/canonical/Open Graph */
router.afterEach((to) => {
  const title = to.meta.title
  if (typeof title === 'string') document.title = title

  setMeta('description', to.meta.description)
  setMeta('og:title', typeof title === 'string' ? title : SITE_NAME, 'property')
  setMeta('og:description', to.meta.description, 'property')
  setMeta('og:site_name', SITE_NAME, 'property')

  setLink('canonical', `${publicConfig.siteUrl}${to.path === '/' ? '' : to.path}`)
})

function setMeta(
  name: string,
  content: string | undefined,
  attribute: 'name' | 'property' = 'name',
): void {
  if (content === undefined) return
  let element = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`)
  if (element === null) {
    element = document.createElement('meta')
    element.setAttribute(attribute, name)
    document.head.appendChild(element)
  }
  element.content = content
}

function setLink(rel: string, href: string): void {
  let element = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (element === null) {
    element = document.createElement('link')
    element.rel = rel
    document.head.appendChild(element)
  }
  element.href = href
}

export default router
