<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostDetail, BlogPostKind } from '@digitalscopelab/types'
import { DsDialog } from '@digitalscopelab/ui'

import {
  publishBlogPost,
  runBlogPublishPreflight,
  type BlogPostPublishResult,
  type PreflightCheck,
} from '@/api/blog'
import { publicConfig } from '@/config'

/**
 * 两步式 Publish Dialog（AUTHORING §3.9 骨架版 + v1.1 成功视图）：
 * Step1 预检（POST /posts/:id/preflight，✓/⚠/✕ 列表）→ Step2 确认发布
 * → 成功后展示重建 Webhook 状态 + [查看文章]/[复制链接]。
 */

const props = defineProps<{
  open: boolean
  postId: string
  /** 编辑器当前 slug 输入（与服务端不一致时先行查重） */
  slugCandidate: string
  /** 已保存详情（Step2 摘要与成功跳转） */
  post: BlogPostDetail | null
}>()

const emit = defineEmits<{ close: []; published: [detail: BlogPostDetail] }>()

const step = ref<1 | 2>(1)
const checks = ref<PreflightCheck[]>([])
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const publishing = ref(false)
const published = ref<BlogPostPublishResult | null>(null)
const copied = ref(false)

const hasError = computed(() => checks.value.some((check) => check.severity === 'error'))
const errorCount = computed(() => checks.value.filter((check) => check.severity === 'error').length)
const warningCount = computed(
  () => checks.value.filter((check) => check.severity === 'warning').length,
)

const KIND_PATH: Record<BlogPostKind, string> = {
  ARTICLE: 'articles',
  NOTE: 'notes',
  DEVLOG: 'devlogs',
}

const viewUrl = computed(() => {
  const detail = published.value ?? props.post
  if (detail === null || publicConfig.blogWebUrl.length === 0) return null
  const localePrefix = detail.locale === 'en-US' ? '/en' : ''
  return `${publicConfig.blogWebUrl}${localePrefix}/${KIND_PATH[detail.kind]}/${detail.slug}`
})

/** 重建 Webhook 状态文案（v1.1 / Audit #4：publish 响应携带 webhook 字段） */
const webhookStatus = computed(() => {
  const webhook = published.value?.webhook
  if (webhook === undefined) return null
  if (webhook === 'skipped') {
    return { ok: false, text: '重建未配置（内容已发布）', detail: '未配置 BLOG_PUBLISH_WEBHOOK' }
  }
  if (webhook.startsWith('webhook ')) {
    return { ok: true, text: '重建已触发', detail: webhook }
  }
  return { ok: false, text: '重建未确认', detail: webhook }
})

async function loadChecks(): Promise<void> {
  loading.value = true
  errorMessage.value = null
  try {
    const candidate = props.slugCandidate.trim()
    const data = await runBlogPublishPreflight(
      props.postId,
      candidate.length > 0 && candidate !== (props.post?.slug ?? '') ? candidate : undefined,
    )
    checks.value = data.checks
  } catch (thrown) {
    errorMessage.value = thrown instanceof ApiClientError ? thrown.message : '预检失败'
  } finally {
    loading.value = false
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      step.value = 1
      published.value = null
      copied.value = false
      checks.value = []
      void loadChecks()
    }
  },
)

async function confirmPublish(): Promise<void> {
  publishing.value = true
  errorMessage.value = null
  try {
    const detail = await publishBlogPost(props.postId)
    published.value = detail
    emit('published', detail)
  } catch (thrown) {
    errorMessage.value = thrown instanceof ApiClientError ? thrown.message : '发布失败'
  } finally {
    publishing.value = false
  }
}

async function copyLink(): Promise<void> {
  if (viewUrl.value === null) return
  try {
    await navigator.clipboard.writeText(viewUrl.value)
    copied.value = true
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <DsDialog :open="open" title="发布文章" :width="560" @close="emit('close')">
    <p v-if="errorMessage !== null" class="pe-error" role="alert">{{ errorMessage }}</p>

    <!-- 成功态 -->
    <div v-if="published !== null" class="pub-success">
      <p class="pub-success__title">已发布 ✓</p>
      <p v-if="viewUrl !== null" class="pub-success__url">{{ viewUrl }}</p>
      <p v-else class="ins-hint">（未配置 VITE_BLOG_WEB_URL，无法生成公开链接）</p>
      <p v-if="webhookStatus !== null" class="pub-success__webhook">
        <span :class="webhookStatus.ok ? 'pub-success__webhook-ok' : 'pub-success__webhook-muted'">
          {{ webhookStatus.ok ? '⟳' : '○' }} {{ webhookStatus.text }}
        </span>
        <span class="au-meta">（{{ webhookStatus.detail }}）</span>
      </p>
      <div class="pub-actions" style="margin-top: 4px">
        <a
          v-if="viewUrl !== null"
          class="au-mini-btn"
          :href="viewUrl"
          target="_blank"
          rel="noopener noreferrer"
        >
          查看文章
        </a>
        <button v-if="viewUrl !== null" type="button" class="au-mini-btn" @click="copyLink">
          {{ copied ? '已复制' : '复制链接' }}
        </button>
        <button type="button" class="au-mini-btn au-mini-btn--primary" @click="emit('close')">
          完成
        </button>
      </div>
    </div>

    <template v-else>
      <div class="pub-steps">
        <span class="pub-steps__step" :class="{ 'pub-steps__step--active': step === 1 }"
          >01 · 检查</span
        >
        <span>→</span>
        <span class="pub-steps__step" :class="{ 'pub-steps__step--active': step === 2 }"
          >02 · 确认</span
        >
      </div>

      <!-- Step 1：发布预检 -->
      <div v-if="step === 1" class="pub-checks" style="margin-top: 12px">
        <p v-if="loading" class="ins-hint">预检中…</p>
        <template v-else>
          <div
            v-for="check in checks"
            :key="check.id"
            class="pub-check"
            :class="`pub-check--${check.severity}`"
          >
            <span class="pub-check__icon">
              {{ check.severity === 'ok' ? '✓' : check.severity === 'warning' ? '⚠' : '✕' }}
            </span>
            <span class="pub-check__main">
              <span class="pub-check__label">{{ check.label }}</span>
              <span class="pub-check__detail">{{ check.detail }}</span>
            </span>
          </div>
        </template>
      </div>

      <!-- Step 2：发布确认 -->
      <div v-else style="margin-top: 12px" class="pub-checks">
        <div class="pub-check pub-check--ok">
          <span class="pub-check__icon">✓</span>
          <span class="pub-check__main">
            <span class="pub-check__label">{{ post?.title ?? '无标题草稿' }}</span>
            <span class="pub-check__detail">
              分类：{{ post?.category?.name ?? '未设置' }} · 标签：{{ post?.tags.length ?? 0 }} 个
              <template v-if="post?.seriesSlug !== null && post?.seriesSlug !== undefined">
                · 系列：{{ post.seriesSlug }}#{{ post.seriesOrder ?? '?' }}
              </template>
              · 语言：{{ post?.locale ?? 'zh-CN' }}
            </span>
          </span>
        </div>
        <p class="ins-hint">立即发布为 PUBLISHED；已发布文章重复发布会被服务端拒绝。</p>
      </div>

      <div class="pub-actions">
        <button type="button" class="au-mini-btn" @click="emit('close')">取消</button>
        <button
          v-if="step === 1"
          type="button"
          class="au-mini-btn au-mini-btn--primary"
          :disabled="loading || hasError"
          :title="hasError ? `存在 ${errorCount} 项阻断错误` : undefined"
          @click="step = 2"
        >
          下一步
          <template v-if="warningCount > 0">（{{ warningCount }} 项提醒）</template>
        </button>
        <button v-else type="button" class="au-mini-btn" @click="step = 1">上一步</button>
        <button
          v-if="step === 2"
          type="button"
          class="au-mini-btn au-mini-btn--primary"
          :disabled="publishing"
          @click="confirmPublish"
        >
          {{ publishing ? '发布中…' : '立即发布' }}
        </button>
      </div>
    </template>
  </DsDialog>
</template>
