<script setup lang="ts">
import { computed } from 'vue'

import type { BlogPostKind } from '@digitalscopelab/types'

/**
 * SEO 预览卡（Phase E Inspector SEO 分区增强）：
 * - SERP 卡：Google 风格（title 60 字截断 / slug url / description 160 截断）；
 * - OG 卡：分享卡片形态（标题 + 描述 + 假图占位）；
 * - 规则徽标：标题/描述长度的本地轻量检查（preflight 的编辑中实时版）。
 */

const props = defineProps<{
  title: string
  slug: string
  description: string
  seoTitle: string
  seoDescription: string
  locale: string
  kind: BlogPostKind
}>()

const SERP_TITLE_LIMIT = 60
const SERP_DESC_LIMIT = 160

const KIND_PATH: Record<BlogPostKind, string> = {
  ARTICLE: 'articles',
  NOTE: 'notes',
  DEVLOG: 'devlogs',
}

const effectiveTitle = computed(
  () =>
    (props.seoTitle.trim().length > 0 ? props.seoTitle.trim() : props.title.trim()) || '无标题草稿',
)

const effectiveDescription = computed(() => {
  const direct =
    props.seoDescription.trim().length > 0 ? props.seoDescription.trim() : props.description.trim()
  return direct.length > 0 ? direct : '（无摘要/SEO 描述，搜索引擎将自动截取正文）'
})

function truncate(text: string, limit: number): string {
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

const serpTitle = computed(() => truncate(effectiveTitle.value, SERP_TITLE_LIMIT))
const serpDescription = computed(() => truncate(effectiveDescription.value, SERP_DESC_LIMIT))

const serpUrl = computed(() => {
  const localePrefix = props.locale === 'en-US' ? '/en' : ''
  const slug = props.slug.trim().length > 0 ? props.slug.trim() : '（未设置 slug）'
  return `digitalscopelab.com${localePrefix}/${KIND_PATH[props.kind]}/${slug}`
})

const titleRule = computed(() => {
  const length = effectiveTitle.value.length
  if (length === 0) return { label: '标题缺失', state: 'bad' as const }
  if (length > SERP_TITLE_LIMIT)
    return { label: `标题 ${length} 字（超 ${length - SERP_TITLE_LIMIT}）`, state: 'warn' as const }
  if (length < 10) return { label: `标题 ${length} 字（偏短）`, state: 'warn' as const }
  return { label: `标题 ${length} 字`, state: 'ok' as const }
})

const descriptionRule = computed(() => {
  const length = effectiveDescription.value.length
  if (props.seoDescription.trim().length === 0 && props.description.trim().length === 0) {
    return { label: '描述缺失（回退正文截取）', state: 'warn' as const }
  }
  if (length > SERP_DESC_LIMIT) {
    return { label: `描述 ${length} 字（超 ${length - SERP_DESC_LIMIT}）`, state: 'warn' as const }
  }
  if (length < 50) return { label: `描述 ${length} 字（偏短）`, state: 'warn' as const }
  return { label: `描述 ${length} 字`, state: 'ok' as const }
})
</script>

<template>
  <div class="seo-card">
    <p class="seo-card__label">serp preview</p>
    <div class="seo-serp">
      <p class="seo-serp__site">DigitalScopeLab</p>
      <p class="seo-serp__url">{{ serpUrl }}</p>
      <p class="seo-serp__title">{{ serpTitle }}</p>
      <p class="seo-serp__desc">{{ serpDescription }}</p>
    </div>

    <p class="seo-card__label">og preview</p>
    <div class="seo-og">
      <div class="seo-og__image" aria-hidden="true">
        <span class="seo-og__placeholder">1200 × 630 封面占位</span>
      </div>
      <div class="seo-og__body">
        <p class="seo-og__site">digitalscopelab.com</p>
        <p class="seo-og__title">{{ serpTitle }}</p>
        <p class="seo-og__desc">{{ truncate(effectiveDescription, 110) }}</p>
      </div>
    </div>

    <div class="seo-rules">
      <span class="seo-rule" :class="`seo-rule--${titleRule.state}`">✓ {{ titleRule.label }}</span>
      <span class="seo-rule" :class="`seo-rule--${descriptionRule.state}`">
        ✓ {{ descriptionRule.label }}
      </span>
    </div>
  </div>
</template>
