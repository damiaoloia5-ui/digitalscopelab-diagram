import { computed, ref, watch } from 'vue'

import zhCN, { type LocaleSchema } from './zh-CN'
import enUS from './en-US'

/**
 * Diagram Landing 双语（Ecosystem v1 / Phase 8B）：
 * zh-CN / en-US 完整对应；切换持久化 localStorage，不做 URL 路由分树
 * （单页产品 Landing，SEO 关键字由路由 meta 双语承载）。
 */

export type Locale = 'zh-CN' | 'en-US'

const STORAGE_KEY = 'dsl-landing-locale'

function initialLocale(): Locale {
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved === 'zh-CN' || saved === 'en-US') return saved
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

const locale = ref<Locale>(initialLocale())
const dictionaries: Record<Locale, LocaleSchema> = { 'zh-CN': zhCN, 'en-US': enUS }

watch(
  locale,
  (value) => {
    window.localStorage.setItem(STORAGE_KEY, value)
    document.documentElement.lang = value
  },
  { immediate: true },
)

const t = computed<LocaleSchema>(() => dictionaries[locale.value])

export { locale }

/** 词典读取（非组件上下文使用，如路由 afterEach） */
export function currentDictionary(): LocaleSchema {
  return dictionaries[locale.value]
}

/** T17：URL 语言树驱动 locale（/en → en-US，其余 zh-CN） */
export function setLocaleFromUrl(value: 'zh-CN' | 'en-US'): void {
  if (locale.value !== value) locale.value = value
}

export function useI18n() {
  return {
    locale,
    /** 词典（computed，随切换更新；模板中直达 t.nav.products 形式） */
    t,
    toggle(): void {
      locale.value = locale.value === 'zh-CN' ? 'en-US' : 'zh-CN'
    },
  }
}
