<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'

import { previewBlogPostBody } from '@/api/blog'

/**
 * 真实管线预览（Authoring v1 Phase C）：
 * 内容变化 500ms 防抖 → POST /posts/:id/preview/body（未保存内容经 Blog
 * remark/rehype 管线渲染）→ 沙箱 iframe srcdoc。
 *
 * 沙箱策略：sandbox="allow-same-origin"（无 allow-scripts，脚本仍被禁止；
 * 同源仅为让父页滚动 iframe 到锚点）。HTML 来自服务端 sanitize 管线。
 */

const props = defineProps<{
  postId: string
  content: string
  locale: string
  variant: 'split' | 'full'
  title: string
  /** Preview 全宽形态的 meta 行（状态/日期/字数等） */
  metaItems?: string[]
}>()

const html = ref('')
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const frame = ref<HTMLIFrameElement | null>(null)

/** 请求序号：仅接受最新一次响应（防抖后快速连续变更时丢弃过期结果） */
let sequence = 0
let debounceTimer: ReturnType<typeof setTimeout> | null = null
/** 大纲点击的待滚动标题：渲染完成后定位 */
let pendingHeading: string | null = null

const previewDocument = computed(() => {
  return `<!DOCTYPE html><html lang="${props.locale}"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root { color-scheme: light; }
  body { font-family: system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
         font-size: 15px; line-height: 1.85; color: #1f2933; margin: 0; padding: 20px 24px 64px;
         background: #fff; }
  h1,h2,h3,h4,h5,h6 { line-height: 1.4; margin: 1.4em 0 0.6em; letter-spacing: -0.01em; }
  h1 { font-size: 1.7em; } h2 { font-size: 1.35em; } h3 { font-size: 1.15em; }
  p { margin: 0.8em 0; }
  a { color: #2456e6; }
  pre { background: #f6f8fa; border: 1px solid #e4e7ee; border-radius: 10px; padding: 13px 15px;
        overflow: auto; font-size: 12.5px; line-height: 1.65; }
  code { font-family: ui-monospace, 'JetBrains Mono', Consolas, monospace; font-size: 0.9em; }
  pre code { font-size: 12.5px; }
  blockquote, aside { margin: 1em 0; padding: 8px 14px; border-left: 3px solid #2456e6;
        background: #f5f8ff; border-radius: 4px; }
  table { border-collapse: collapse; margin: 1em 0; font-size: 0.94em; }
  th, td { border: 1px solid #e4e7ee; padding: 6px 12px; }
  th { background: #f6f8fa; }
  img { max-width: 100%; border-radius: 8px; }
  hr { border: none; border-top: 1px solid #e4e7ee; margin: 2em 0; }
  ul, ol { padding-left: 1.5em; }
  .katex-display { overflow-x: auto; }
</style></head><body>${html.value}</body></html>`
})

async function render(): Promise<void> {
  const current = ++sequence
  loading.value = true
  errorMessage.value = null
  try {
    const data = await previewBlogPostBody(props.postId, props.content)
    if (current !== sequence) return
    html.value = data.html
    if (pendingHeading !== null) {
      const heading = pendingHeading
      pendingHeading = null
      // 等待 iframe 重挂载 srcdoc 后滚动
      requestAnimationFrame(() => scrollToHeading(heading))
    }
  } catch (thrown) {
    if (current !== sequence) return
    errorMessage.value = thrown instanceof ApiClientError ? thrown.message : '预览渲染失败'
  } finally {
    if (current === sequence) loading.value = false
  }
}

function scheduleRender(): void {
  if (debounceTimer !== null) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void render()
  }, 500)
}

watch(
  () => props.content,
  () => {
    if (props.content.length === 0) {
      html.value = ''
      errorMessage.value = null
      return
    }
    scheduleRender()
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (debounceTimer !== null) clearTimeout(debounceTimer)
  sequence += 1
})

/** 大纲联动：滚动预览到匹配文本的标题（父页同源访问，无脚本参与） */
function scrollToHeading(text: string): void {
  const document_ = frame.value?.contentDocument
  if (document_ === null || document_ === undefined) return
  const headings = document_.querySelectorAll('h1, h2, h3, h4, h5, h6')
  for (const heading of headings) {
    if ((heading.textContent ?? '').trim() === text.trim()) {
      heading.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
  }
}

function requestHeading(text: string): void {
  if (html.value.length === 0) {
    void render().then(() => {
      requestAnimationFrame(() => scrollToHeading(text))
    })
    return
  }
  scrollToHeading(text)
}

/**
 * 滚动同步（v1.1 / Audit #7）：按编辑器滚动比例（0-1）滚动预览 iframe。
 * iframe 同源（srcdoc + sandbox allow-same-origin），可直接操作 contentWindow；
 * 仅编辑器 → 预览单向同步，预览自身滚动不回写编辑器。
 */
function scrollToRatio(ratio: number | null): void {
  const window_ = frame.value?.contentWindow
  if (window_ === null || window_ === undefined || ratio === null) return
  const document_ = window_.document
  const range = document_.documentElement.scrollHeight - window_.innerHeight
  if (range > 0) window_.scrollTo(0, ratio * range)
}

defineExpose({ refresh: render, requestHeading, scrollToRatio })
</script>

<template>
  <!-- 全宽形态（Preview 模式）：文章最终宽度 44rem + 标题/meta 区 -->
  <div v-if="variant === 'full'" class="pe-previewfull">
    <div class="pe-previewfull__inner">
      <h1 class="pe-previewfull__title">{{ title.length > 0 ? title : '无标题草稿' }}</h1>
      <p v-if="metaItems !== undefined && metaItems.length > 0" class="pe-previewfull__meta">
        <span v-for="item in metaItems" :key="item">{{ item }}</span>
      </p>

      <p v-if="errorMessage !== null" class="pe-error" role="alert">
        {{ errorMessage }}
        <button type="button" class="pe-previewinner__retry" @click="render">重试</button>
      </p>
      <p v-else-if="content.length === 0" class="pe-previewfull__meta">正文为空。</p>
      <iframe
        v-else
        ref="frame"
        class="pe-previewfull__frame"
        :class="{ 'is-loading': loading }"
        sandbox="allow-same-origin"
        :srcdoc="previewDocument"
        title="文章预览（Blog 真实渲染管线）"
      ></iframe>
    </div>
  </div>

  <!-- Split 内嵌形态：填满右侧分栏 -->
  <div v-else class="pe-previewinner">
    <div class="pe-previewinner__state">
      <template v-if="errorMessage !== null">
        <span style="color: var(--au-error)">预览失败：{{ errorMessage }}</span>
        <button type="button" class="pe-previewinner__retry" @click="render">重试</button>
      </template>
      <template v-else-if="loading">渲染中…（真实管线）</template>
      <template v-else-if="content.length === 0">开始输入后此处渲染预览</template>
      <template v-else>preview · blog pipeline</template>
    </div>
    <p
      v-if="errorMessage === null && content.length === 0"
      class="ins-hint"
      style="margin: 24px 4px"
    >
      预览使用与公开站一致的 remark/rehype 管线（Shiki / Mermaid / KaTeX / Callout），内容变化后
      0.5s 自动刷新。
    </p>
    <iframe
      v-if="errorMessage === null && content.length > 0"
      ref="frame"
      class="pe-previewinner__frame"
      :class="{ 'is-loading': loading }"
      sandbox="allow-same-origin"
      :srcdoc="previewDocument"
      title="文章预览（Blog 真实渲染管线）"
    ></iframe>
  </div>
</template>
