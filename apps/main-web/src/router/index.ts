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
      meta: { home: true, locale: 'zh-CN' },
    },
    // T17：英文语言 URL 树（hreflang 对应物；canonical 自指）
    {
      path: '/en',
      name: 'home-en',
      component: () => import('@/pages/HomePage.vue'),
      meta: { home: true, locale: 'en-US' },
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
    locale?: 'zh-CN' | 'en-US'
  }
}

import { publicConfig } from '@/config'
import { currentDictionary, locale, setLocaleFromUrl } from '@/locales'

const SITE_NAME = 'DigitalScope Diagram'

/** SPA 动态 SEO：title/description/canonical/hreflang/Open Graph（T17 双语 URL） */
router.afterEach((to) => {
  if (to.meta.locale !== undefined) setLocaleFromUrl(to.meta.locale)
  applySeo(to)
})

// 语言切换时刷新文档元信息（保持与当前路由一致）
watch(locale, () => {
  applySeo(router.currentRoute.value)
})

function applySeo(to: (typeof router.currentRoute)['value']): void {
  const dict = currentDictionary()
  const notFound = to.meta.notFound === true

  if (notFound) {
    // T17/D18：404 清理残留 meta——不保留上一页 canonical/OG，明确 noindex
    document.title = dict.notFound.title
    setMeta('description', dict.notFound.description)
    setMeta('robots', 'noindex')
    removeMeta('og:title', 'property')
    removeMeta('og:description', 'property')
    removeMeta('og:url', 'property')
    removeLink('canonical')
    removeLink('alternate')
    return
  }
  removeMeta('robots')

  const title = dict.home.title
  const description = dict.home.description
  document.title = title

  setMeta('description', description)
  setMeta('og:title', title, 'property')
  setMeta('og:description', description, 'property')
  setMeta('og:site_name', SITE_NAME, 'property')
  setMeta('og:locale', locale.value === 'en-US' ? 'en_US' : 'zh_CN', 'property')

  const canonicalPath = to.path === '/' ? '' : to.path
  setLink('canonical', `${publicConfig.siteUrl}${canonicalPath}`)

  // hreflang：zh 默认 /，en /en，x-default → zh
  setLinkHreflang('zh-CN', `${publicConfig.siteUrl}/`)
  setLinkHreflang('en-US', `${publicConfig.siteUrl}/en`)
  setLinkHreflang('x-default', `${publicConfig.siteUrl}/`)
}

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

function removeMeta(name: string, attribute: 'name' | 'property' = 'name'): void {
  document.querySelector(`meta[${attribute}="${name}"]`)?.remove()
}

function removeLink(rel: string): void {
  document.querySelectorAll(`link[rel="${rel}"]`).forEach((element) => element.remove())
}

function setLink(rel: string, href: string): void {
  let element = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]:not([hreflang])`)
  if (element === null) {
    element = document.createElement('link')
    element.rel = rel
    document.head.appendChild(element)
  }
  element.href = href
}

function setLinkHreflang(hreflang: string, href: string): void {
  let element = document.querySelector<HTMLLinkElement>(
    `link[rel="alternate"][hreflang="${hreflang}"]`,
  )
  if (element === null) {
    element = document.createElement('link')
    element.rel = 'alternate'
    element.hreflang = hreflang
    document.head.appendChild(element)
  }
  element.href = href
}

export default router
