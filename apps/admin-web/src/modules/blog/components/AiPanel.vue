<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'

import type { BlogAiStatus, ServerSlugSuggestion } from '@/api/blog'
import { getBlogAiStatus, suggestServerSlugs } from '@/api/blog'

import { suggestSlugs } from '../authoring/slug'
import {
  suggestOutlineText,
  suggestSeoDescription,
  suggestSummary,
  suggestTags,
  suggestTitles,
} from '../authoring/local-suggestions'

/**
 * AI 面板（Phase J）：Topbar「AI」按钮唤起的右侧抽屉。
 * GET /ai/status 显示真实能力状态（当前未配置 Provider → 「本地」徽标）；
 * 全部建议为纯前端本地规则，只在用户点「应用」后写入表单（emit apply）。
 */

export type AiApplyField = 'title' | 'slug' | 'description' | 'seoDescription' | 'tags'

const props = defineProps<{
  open: boolean
  title: string
  content: string
  locale: string
}>()
const emit = defineEmits<{ close: []; apply: [field: AiApplyField, value: string | string[]] }>()

const status = ref<BlogAiStatus | null>(null)
const statusError = ref<string | null>(null)

async function loadStatus(): Promise<void> {
  statusError.value = null
  try {
    status.value = await getBlogAiStatus()
  } catch (thrown) {
    statusError.value = thrown instanceof ApiClientError ? thrown.message : 'AI 状态加载失败'
  }
}

/* ---------------- 本地建议（纯前端） ---------------- */

const summary = computed(() => suggestSummary(props.content))
const seoDescription = computed(() => suggestSeoDescription(props.content))
const titleSuggestions = computed(() => suggestTitles(props.content))
const tagSuggestions = computed(() => suggestTags(props.content))
const outlineText = computed(() => suggestOutlineText(props.content))
const localSlugs = computed(() => suggestSlugs(props.title, []))

const serverSlugs = ref<ServerSlugSuggestion[]>([])
let slugTimer: ReturnType<typeof setTimeout> | null = null
let slugSeq = 0

watch(
  () => [props.title, props.locale, props.open] as const,
  ([title, locale, open]) => {
    if (!open) return
    if (slugTimer !== null) clearTimeout(slugTimer)
    const trimmed = title.trim()
    if (trimmed.length === 0) {
      serverSlugs.value = []
      return
    }
    const current = ++slugSeq
    slugTimer = setTimeout(async () => {
      slugTimer = null
      try {
        const data = await suggestServerSlugs(trimmed, locale)
        if (current === slugSeq) serverSlugs.value = data.suggestions
      } catch {
        if (current === slugSeq) serverSlugs.value = []
      }
    }, 500)
  },
  { immediate: true },
)

/* ---------------- 复制反馈 ---------------- */

const copiedTag = ref<string | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

async function copy(text: string, tag: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    copiedTag.value = tag
    if (copiedTimer !== null) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copiedTag.value = null
    }, 1800)
  } catch {
    // 剪贴板不可用：静默（应用按钮仍可用）
  }
}

function apply(field: AiApplyField, value: string | string[]): void {
  emit('apply', field, value)
}

function applySlug(slug: string): void {
  emit('apply', 'slug', slug)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) emit('close')
}

watch(
  () => props.open,
  (open) => {
    if (open) void loadStatus()
  },
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (slugTimer !== null) clearTimeout(slugTimer)
  if (copiedTimer !== null) clearTimeout(copiedTimer)
})
</script>

<template>
  <div v-if="open" class="ai-mask" @click="emit('close')"></div>
  <aside v-if="open" class="ai-drawer" aria-label="AI 面板">
    <header class="ai-drawer__head">
      <span class="au-section-label">ai assist</span>
      <button type="button" class="au-mini-btn" @click="emit('close')">关闭</button>
    </header>

    <p v-if="statusError !== null" class="pe-error">{{ statusError }}</p>
    <div v-else class="ai-status">
      <span class="ai-status__badge" :class="status?.enabled ? 'ai-status__badge--on' : ''">
        {{ status?.enabled ? 'AI Provider 已接入' : '本地' }}
      </span>
      <span class="ins-hint">{{ status?.note ?? '加载状态中…' }}</span>
    </div>

    <!-- Slug 候选 -->
    <section class="ai-block">
      <p class="ai-block__title">
        Slug 候选 <span class="ai-block__local">本地 + 服务端查重</span>
      </p>
      <p v-if="title.trim().length === 0" class="ins-hint">先填写标题。</p>
      <ul v-else class="ai-slug-list">
        <li v-for="item in serverSlugs" :key="`s-${item.slug}`" class="ai-slug">
          <code>{{ item.slug }}</code>
          <span class="au-meta">{{ item.available ? '可用' : '已占用' }}</span>
          <button type="button" class="au-mini-btn" @click="applySlug(item.slug)">应用</button>
        </li>
        <li v-for="item in localSlugs" :key="`l-${item.slug}`" class="ai-slug">
          <code>{{ item.slug }}</code>
          <span class="au-meta">本地 · {{ item.source }}</span>
          <button type="button" class="au-mini-btn" @click="applySlug(item.slug)">应用</button>
        </li>
      </ul>
    </section>

    <!-- 摘要 -->
    <section class="ai-block">
      <p class="ai-block__title">摘要 <span class="ai-block__local">本地</span></p>
      <p v-if="summary === null" class="ins-hint">正文还没有可摘要的段落。</p>
      <template v-else>
        <p class="ai-text">{{ summary }}</p>
        <div class="ai-block__actions">
          <button type="button" class="au-mini-btn" @click="apply('description', summary)">
            应用到摘要
          </button>
          <button type="button" class="au-mini-btn" @click="copy(summary, 'summary')">
            {{ copiedTag === 'summary' ? '已复制' : '复制' }}
          </button>
        </div>
      </template>
    </section>

    <!-- SEO Description -->
    <section class="ai-block">
      <p class="ai-block__title">SEO Description <span class="ai-block__local">本地</span></p>
      <p v-if="seoDescription === null" class="ins-hint">正文还没有可用段落。</p>
      <template v-else>
        <p class="ai-text">{{ seoDescription }}</p>
        <div class="ai-block__actions">
          <button
            type="button"
            class="au-mini-btn"
            @click="apply('seoDescription', seoDescription)"
          >
            应用到 SEO
          </button>
          <button type="button" class="au-mini-btn" @click="copy(seoDescription, 'seo')">
            {{ copiedTag === 'seo' ? '已复制' : '复制' }}
          </button>
        </div>
      </template>
    </section>

    <!-- 标题建议 -->
    <section class="ai-block">
      <p class="ai-block__title">标题建议 <span class="ai-block__local">本地 · H2 聚合</span></p>
      <p v-if="titleSuggestions.length === 0" class="ins-hint">正文还没有二级标题（H2）。</p>
      <ul v-else class="ai-suggestion-list">
        <li v-for="item in titleSuggestions" :key="item" class="ai-suggestion">
          <span>{{ item }}</span>
          <button type="button" class="au-mini-btn" @click="apply('title', item)">应用</button>
        </li>
      </ul>
    </section>

    <!-- Tags 建议 -->
    <section class="ai-block">
      <p class="ai-block__title">Tags 建议 <span class="ai-block__local">本地 · 词频</span></p>
      <p v-if="tagSuggestions.length === 0" class="ins-hint">正文太短，暂无高频词。</p>
      <template v-else>
        <div class="ai-tags">
          <span v-for="tag in tagSuggestions" :key="tag" class="au-chip">{{ tag }}</span>
        </div>
        <div class="ai-block__actions">
          <button type="button" class="au-mini-btn" @click="apply('tags', tagSuggestions)">
            应用到标签
          </button>
          <button
            type="button"
            class="au-mini-btn"
            @click="copy(tagSuggestions.join(', '), 'tags')"
          >
            {{ copiedTag === 'tags' ? '已复制' : '复制' }}
          </button>
        </div>
      </template>
    </section>

    <!-- 大纲 -->
    <section class="ai-block">
      <p class="ai-block__title">大纲 <span class="ai-block__local">本地 · H2/H3</span></p>
      <p v-if="outlineText === null" class="ins-hint">正文还没有标题结构。</p>
      <template v-else>
        <pre class="ai-outline">{{ outlineText }}</pre>
        <div class="ai-block__actions">
          <button type="button" class="au-mini-btn" @click="copy(outlineText, 'outline')">
            {{ copiedTag === 'outline' ? '已复制' : '复制' }}
          </button>
        </div>
      </template>
    </section>
  </aside>
</template>
