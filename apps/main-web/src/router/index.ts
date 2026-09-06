import { createRouter, createWebHistory } from 'vue-router'
import { watch } from 'vue'

import { installRouteProgress } from '@digitalscopelab/ui'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/pages/HomePage.vue'),
      meta: { home: true },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/pages/NotFoundPage.vue'),
      meta: { notFound: true },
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
    home?: boolean
    notFound?: boolean
  }
}

import { publicConfig } from '@/config'
import { currentDictionary, locale } from '@/locales'

const SITE_NAME = 'DigitalScope Diagram'

/** SPA 动态 SEO：title/description/canonical/Open Graph */
router.afterEach((to) => {
  const dict = currentDictionary()
  const title = to.meta.notFound === true ? dict.notFound.title : dict.home.title
  document.title = title

  setMeta('description', dict.home.description)
  setMeta('og:title', title, 'property')
  setMeta('og:description', dict.home.description, 'property')
  setMeta('og:site_name', SITE_NAME, 'property')

  setLink('canonical', `${publicConfig.siteUrl}${to.path === '/' ? '' : to.path}`)
})

// 语言切换时刷新文档元信息（Phase 8B）
watch(locale, () => {
  const current = router.currentRoute.value
  const dict = currentDictionary()
  document.title = current.meta.notFound === true ? dict.notFound.title : dict.home.title
  setMeta('description', dict.home.description)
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
