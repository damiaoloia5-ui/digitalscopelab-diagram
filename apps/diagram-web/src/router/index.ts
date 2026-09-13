import { watch } from 'vue'
import { createRouter, createWebHistory, type RouteMeta } from 'vue-router'

import { installRouteProgress } from '@digitalscopelab/ui'

import { publicConfig } from '@/config'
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
  applyPageMeta(to.meta, to.path)
})

// 语言切换时刷新文档元信息（Phase 8B）
watch(locale, () => {
  applyPageMeta(router.currentRoute.value.meta, router.currentRoute.value.path)
})

/**
 * 站点绝对地址（canonical/OG/JSON-LD）—— Phase 6.8 staging 清理（D-1）：
 * 由 VITE_SITE_URL / 运行时 config.js 提供（ADR-018 同一工件 + 环境覆盖），
 * 不再硬编码生产域名；Staging 构建注入 staging 域名即可。
 */
const SITE_ORIGIN = publicConfig.siteUrl

/** 非工具页（首页/项目/账户）不输出 WebApplication JSON-LD */
const NON_TOOL_PAGES = new Set<NonNullable<RouteMeta['page']>>([
  'home',
  'projects',
  'projectDetail',
  'account',
])

function upsertMeta(selector: string, create: () => HTMLMetaElement): HTMLMetaElement {
  const existing = document.querySelector<HTMLMetaElement>(selector)
  if (existing !== null) return existing
  const element = create()
  document.head.appendChild(element)
  return element
}

function upsertLink(rel: string, href: string): void {
  const existing = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (existing !== null) {
    existing.href = href
    return
  }
  const link = document.createElement('link')
  link.rel = rel
  link.href = href
  document.head.appendChild(link)
}

function upsertJsonLd(id: string, data: object | null): void {
  document.querySelector(`script[data-seo="${id}"]`)?.remove()
  if (data === null) return
  const script = document.createElement('script')
  script.type = 'application/ld+json'
  script.dataset.seo = id
  script.textContent = JSON.stringify(data).replace(/</g, '<')
  document.head.appendChild(script)
}

/**
 * Phase 6.4.1：SPA 侧 SEO 元数据补全。
 * 每路由注入 title/description + og:title/og:description/og:type/og:site_name
 * + canonical（含 /editor/ 基路径）；工具页追加 WebApplication JSON-LD。
 * 说明：社交爬虫多数不执行 JS——静态兜底标签在 index.html（构建模板）；
 * 本层保证执行 JS 的环境（浏览器/部分爬虫/书签）看到正确社交卡。
 */
function applyPageMeta(meta: RouteMeta, path: string): void {
  const dict = currentDictionary()
  if (meta.notFound === true) {
    // T17/D18：404 清理上一页残留 canonical/OG/JSON-LD，并 noindex
    document.title = dict.notFound.title
    upsertMeta('meta[name="description"]', () => {
      const element = document.createElement('meta')
      element.name = 'description'
      return element
    }).content = dict.notFound.description ?? dict.notFound.title
    upsertMeta('meta[name="robots"]', () => {
      const element = document.createElement('meta')
      element.name = 'robots'
      return element
    }).content = 'noindex'
    document.querySelector('link[rel="canonical"]')?.remove()
    document.querySelector('meta[property="og:title"]')?.remove()
    document.querySelector('meta[property="og:url"]')?.remove()
    upsertJsonLd('webapp', null)
    return
  }
  const page = meta.page
  if (page === undefined) return
  const section = dict.pages[page]
  document.title = section.title

  const description = 'description' in section ? section.description : undefined
  if (description !== undefined) {
    upsertMeta('meta[name="description"]', () => {
      const element = document.createElement('meta')
      element.name = 'description'
      return element
    }).content = description
  }

  const canonicalUrl = `${SITE_ORIGIN}/editor${path === '/' ? '/' : path}`
  upsertLink('canonical', canonicalUrl)
  upsertMeta('meta[property="og:title"]', () => {
    const element = document.createElement('meta')
    element.setAttribute('property', 'og:title')
    return element
  }).content = section.title
  if (description !== undefined) {
    upsertMeta('meta[property="og:description"]', () => {
      const element = document.createElement('meta')
      element.setAttribute('property', 'og:description')
      return element
    }).content = description
  }
  upsertMeta('meta[property="og:type"]', () => {
    const element = document.createElement('meta')
    element.setAttribute('property', 'og:type')
    return element
  }).content = 'website'
  upsertMeta('meta[property="og:url"]', () => {
    const element = document.createElement('meta')
    element.setAttribute('property', 'og:url')
    return element
  }).content = canonicalUrl
  upsertMeta('meta[property="og:site_name"]', () => {
    const element = document.createElement('meta')
    element.setAttribute('property', 'og:site_name')
    return element
  }).content = 'DigitalScope Diagram'

  // 工具页 WebApplication 结构化数据（生成/编辑/导出能力如实描述）
  const isToolPage = meta.page !== undefined && !NON_TOOL_PAGES.has(meta.page)
  upsertJsonLd(
    'webapp',
    isToolPage
      ? {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: section.title,
          url: canonicalUrl,
          applicationCategory: 'DeveloperApplication',
          operatingSystem: 'Web',
          inLanguage: locale.value === 'en-US' ? 'en-US' : 'zh-CN',
          ...(description !== undefined ? { description } : {}),
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        }
      : null,
  )
}

export default router
