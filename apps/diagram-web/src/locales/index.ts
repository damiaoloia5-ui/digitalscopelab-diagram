import { computed, ref, watch } from 'vue'

import zhCN, { type LocaleSchema } from './zh-CN'
import enUS from './en-US'

/**
 * Diagram 编辑器双语（Ecosystem v1 / Phase 8B）：
 * zh-CN / en-US 完整对应；应用级 SPA 采用持久化切换（localStorage），
 * 不做 URL 路由分树；`<html lang>` 随切换更新。
 * 测试文件与 console 日志不参与 i18n（开发面）。
 */

export type Locale = 'zh-CN' | 'en-US'

const STORAGE_KEY = 'dsl-diagram-locale'

function initialLocale(): Locale {
  // 非浏览器环境（vitest node 环境）无 window/navigator：回退 zh-CN
  if (typeof window === 'undefined') return 'zh-CN'
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved === 'zh-CN' || saved === 'en-US') return saved
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

const locale = ref<Locale>(initialLocale())
const dictionaries: Record<Locale, LocaleSchema> = { 'zh-CN': zhCN, 'en-US': enUS }

watch(
  locale,
  (value) => {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(STORAGE_KEY, value)
    document.documentElement.lang = value
  },
  { immediate: true },
)

const t = computed<LocaleSchema>(() => dictionaries[locale.value])

/** 词典读取（非组件上下文使用，如路由 afterEach） */
export function currentDictionary(): LocaleSchema {
  return dictionaries[locale.value]
}

export function useI18n() {
  return {
    locale,
    /** 词典（computed，随切换更新；模板直达 t.nav.home 形式） */
    t,
    toggle(): void {
      locale.value = locale.value === 'zh-CN' ? 'en-US' : 'zh-CN'
    },
  }
}

export { locale }
