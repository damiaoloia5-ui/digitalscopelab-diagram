<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostDetail, BlogPostKind, BlogPostStatus } from '@digitalscopelab/types'
import { DsButton, DsInput, DsTag } from '@digitalscopelab/ui'

import { getBlogPost, previewBlogPost, publishBlogPost, updateBlogPost } from '@/api/blog'
import AdminLayout from '@/layouts/AdminLayout.vue'

/**
 * Blog 文章编辑器：元数据表单 + Markdown 源文编辑 + 简版安全预览。
 * 预览为编辑参考（标题/代码块/粗体等子集），最终效果以公开站渲染管线为准。
 */

const route = useRoute()
const router = useRouter()

const postId = String(route.params.id)
const post = ref<BlogPostDetail | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const saving = ref(false)
const publishing = ref(false)
const message = ref<string | null>(null)
const error = ref<string | null>(null)
const showPreview = ref(false)

const form = reactive({
  title: '',
  slug: '',
  kind: 'ARTICLE' as BlogPostKind,
  locale: 'zh-CN',
  description: '',
  content: '',
  categoryName: '',
  tagNames: '',
  seriesSlug: '',
  seriesOrder: '' as string,
  featured: false,
  pinned: false,
  version: '',
  milestone: '',
  releaseUrl: '',
  seoTitle: '',
  seoDescription: '',
})

const STATUS_LABEL: Record<BlogPostStatus, string> = {
  DRAFT: '草稿',
  SCHEDULED: '定时',
  PUBLISHED: '已发布',
  ARCHIVED: '归档',
}

const KIND_LABEL: Record<BlogPostKind, string> = {
  ARTICLE: '文章',
  NOTE: '笔记',
  DEVLOG: '开发日志',
}

function applyPost(data: BlogPostDetail): void {
  post.value = data
  form.title = data.title
  form.slug = data.slug
  form.kind = data.kind
  form.locale = data.locale
  form.description = data.description ?? ''
  form.content = data.content
  form.categoryName = data.category?.name ?? ''
  form.tagNames = data.tags.join(', ')
  form.seriesSlug = data.seriesSlug ?? ''
  form.seriesOrder = data.seriesOrder === null ? '' : String(data.seriesOrder)
  form.featured = data.featured
  form.pinned = data.pinned
  form.version = data.version ?? ''
  form.milestone = data.milestone ?? ''
  form.releaseUrl = data.releaseUrl ?? ''
  form.seoTitle = data.seoTitle ?? ''
  form.seoDescription = data.seoDescription ?? ''
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    applyPost(await getBlogPost(postId))
  } catch (thrown) {
    if (thrown instanceof ApiClientError && thrown.status === 403) {
      void router.replace('/login')
      return
    }
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

function buildInput() {
  return {
    title: form.title,
    slug: form.slug,
    kind: form.kind,
    locale: form.locale,
    description: form.description.length > 0 ? form.description : null,
    content: form.content,
    categoryName: form.categoryName.trim().length > 0 ? form.categoryName.trim() : null,
    tagNames:
      form.tagNames.length > 0
        ? form.tagNames
            .split(/[,，]/)
            .map((tag) => tag.trim())
            .filter((tag) => tag.length > 0)
        : [],
    seriesSlug: form.seriesSlug.trim().length > 0 ? form.seriesSlug.trim() : null,
    seriesOrder: form.seriesOrder.trim().length > 0 ? Number(form.seriesOrder) : null,
    featured: form.featured,
    pinned: form.pinned,
    version: form.version.trim().length > 0 ? form.version.trim() : null,
    milestone: form.milestone.trim().length > 0 ? form.milestone.trim() : null,
    releaseUrl: form.releaseUrl.trim().length > 0 ? form.releaseUrl.trim() : null,
    seoTitle: form.seoTitle.trim().length > 0 ? form.seoTitle.trim() : null,
    seoDescription: form.seoDescription.trim().length > 0 ? form.seoDescription.trim() : null,
  }
}

async function save(): Promise<void> {
  saving.value = true
  error.value = null
  message.value = null
  try {
    applyPost(await updateBlogPost(postId, buildInput()))
    message.value = '已保存 ✓'
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '保存失败'
  } finally {
    saving.value = false
  }
}

async function saveAndPublish(): Promise<void> {
  publishing.value = true
  error.value = null
  message.value = null
  try {
    await updateBlogPost(postId, buildInput())
    applyPost(await publishBlogPost(postId))
    message.value = '已发布 ✓'
  } catch (thrown) {
    error.value = thrown instanceof ApiClientError ? thrown.message : '发布失败'
  } finally {
    publishing.value = false
  }
}

/**
 * Phase 8F：真实管线预览 —— 经 api-server 代理调用 Blog 受保护预览端点，
 * 使用与公开站完全一致的 remark/rehype 管线（Shiki/Mermaid/KaTeX/Callout）；
 * 渲染于沙箱 iframe（sandbox 无脚本执行；Mermaid 块显示其 <pre> 降级形态）。
 */
const previewHtml = ref('')
const previewLoading = ref(false)
const previewError = ref<string | null>(null)

async function loadPreview(): Promise<void> {
  if (post.value === null) return
  previewLoading.value = true
  previewError.value = null
  try {
    // 预览读取的是已保存内容：先落盘当前草稿，保证所见即所存
    await updateBlogPost(postId, buildInput())
    const data = await previewBlogPost(postId)
    previewHtml.value = data.html
    message.value = '已保存并刷新预览 ✓'
  } catch (thrown) {
    previewError.value = thrown instanceof ApiClientError ? thrown.message : '预览加载失败'
  } finally {
    previewLoading.value = false
  }
}

const previewDocument = computed(() => {
  const body = previewHtml.value
  return `<!DOCTYPE html><html lang="${form.locale}"><head><meta charset="utf-8" />
<style>
  body { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; font-size: 14.5px;
         line-height: 1.85; color: #1f2933; margin: 0; padding: 16px 20px; }
  pre { background: #f6f8fa; border: 1px solid #e4e7ee; border-radius: 8px; padding: 12px;
        overflow: auto; font-size: 12.5px; }
  code { font-family: ui-monospace, 'JetBrains Mono', Consolas, monospace; font-size: 0.92em; }
  h1,h2,h3,h4 { line-height: 1.4; margin: 1.2em 0 0.5em; }
  blockquote, aside { margin: 0.8em 0; padding: 8px 14px; border-left: 3px solid #2456e6;
        background: #f5f8ff; border-radius: 4px; }
  table { border-collapse: collapse; } th, td { border: 1px solid #e4e7ee; padding: 6px 12px; }
  img { max-width: 100%; }
</style></head><body>${body}</body></html>`
})

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>
      编辑文章
      <DsTag v-if="post !== null" :tone="post.status === 'PUBLISHED' ? 'success' : 'neutral'">
        {{ STATUS_LABEL[post.status] }}
      </DsTag>
    </template>

    <div class="edit">
      <div v-if="loading" class="edit__state">加载中…</div>
      <p v-else-if="loadError !== null" class="edit__error">{{ loadError }}</p>

      <template v-else>
        <div class="edit__actions">
          <DsButton :disabled="saving" @click="save">{{
            saving ? '保存中…' : '保存草稿'
          }}</DsButton>
          <DsButton
            v-if="post !== null && post.status !== 'PUBLISHED'"
            variant="primary"
            :disabled="publishing"
            @click="saveAndPublish"
          >
            {{ publishing ? '发布中…' : '保存并发布' }}
          </DsButton>
          <button type="button" class="edit__preview-toggle" @click="showPreview = !showPreview">
            {{ showPreview ? '隐藏预览' : '预览' }}
          </button>
          <span v-if="message !== null" class="edit__ok">{{ message }}</span>
        </div>
        <p v-if="error !== null" class="edit__error" role="alert">{{ error }}</p>

        <div class="edit__grid" :class="{ 'edit__grid--preview': showPreview }">
          <div class="edit__main">
            <DsInput v-model="form.title" label="标题" :maxlength="200" />
            <div class="edit__row">
              <DsInput
                v-model="form.slug"
                label="Slug（URL，小写字母/数字/连字符）"
                :maxlength="200"
              />
              <label class="edit__field">
                <span class="edit__label">类型</span>
                <select v-model="form.kind" class="edit__select">
                  <option v-for="(label, value) in KIND_LABEL" :key="value" :value="value">
                    {{ label }}
                  </option>
                </select>
              </label>
              <label class="edit__field">
                <span class="edit__label">语言</span>
                <select v-model="form.locale" class="edit__select">
                  <option value="zh-CN">zh-CN（中文）</option>
                  <option value="en-US">en-US（English）</option>
                </select>
              </label>
            </div>
            <DsInput v-model="form.description" label="摘要" :maxlength="500" />

            <label class="edit__field">
              <span class="edit__label">正文（Markdown 源文）</span>
              <textarea
                v-model="form.content"
                class="edit__markdown"
                rows="22"
                spellcheck="false"
              ></textarea>
            </label>
          </div>

          <aside v-if="showPreview" class="edit__preview">
            <div class="edit__preview-toolbar">
              <p class="edit__preview-note">真实管线预览（Blog remark/rehype 渲染；先保存草稿）</p>
              <button
                type="button"
                class="edit__preview-refresh"
                :disabled="previewLoading"
                @click="loadPreview"
              >
                {{ previewLoading ? '渲染中…' : '刷新预览' }}
              </button>
            </div>
            <p v-if="previewError !== null" class="edit__preview-error">{{ previewError }}</p>
            <h2 class="edit__preview-title">{{ form.title }}</h2>
            <!-- 沙箱 iframe：禁脚本/同源；HTML 来自 Blog sanitize 管线，无注入面 -->
            <iframe
              v-if="previewHtml.length > 0"
              class="edit__preview-frame"
              sandbox=""
              :srcdoc="previewDocument"
              title="Blog 文章预览"
            ></iframe>
            <p v-else class="edit__preview-note">
              点击「刷新预览」以 Blog 真实渲染管线渲染当前草稿。
            </p>
          </aside>
        </div>

        <details class="edit__meta">
          <summary>分类 / 标签 / 系列 / Devlog / SEO</summary>
          <div class="edit__meta-body">
            <div class="edit__row">
              <DsInput v-model="form.categoryName" label="分类（名称，留空清除）" :maxlength="60" />
              <DsInput v-model="form.tagNames" label="标签（逗号分隔）" :maxlength="400" />
            </div>
            <div class="edit__row">
              <DsInput
                v-model="form.seriesSlug"
                label="系列 slug（留空移出系列）"
                :maxlength="200"
              />
              <DsInput v-model="form.seriesOrder" label="系列内序号" :maxlength="3" />
            </div>
            <div class="edit__row">
              <DsInput v-model="form.version" label="版本（Devlog）" :maxlength="40" />
              <DsInput v-model="form.milestone" label="里程碑（Devlog）" :maxlength="80" />
              <DsInput v-model="form.releaseUrl" label="Release URL（Devlog）" :maxlength="500" />
            </div>
            <DsInput v-model="form.seoTitle" label="SEO 标题覆盖（可选）" :maxlength="200" />
            <DsInput v-model="form.seoDescription" label="SEO 描述覆盖（可选）" :maxlength="500" />
            <div class="edit__row">
              <label class="edit__check">
                <input v-model="form.featured" type="checkbox" /> 精选
              </label>
              <label class="edit__check">
                <input v-model="form.pinned" type="checkbox" /> 置顶
              </label>
            </div>
          </div>
        </details>
      </template>
    </div>
  </AdminLayout>
</template>

<style scoped>
.edit {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.edit__state {
  padding: 60px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.edit__error {
  font-size: 13px;
  color: #b42318;
}

.edit__ok {
  font-size: 13px;
  color: var(--ds-color-teal);
}

.edit__actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.edit__preview-toggle {
  padding: 8px 14px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
  cursor: pointer;
}

.edit__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
}

.edit__grid--preview {
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
}

.edit__main {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.edit__row {
  display: flex;
  gap: 10px;
}

.edit__row > * {
  flex: 1;
  min-width: 0;
}

.edit__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.edit__label {
  font-size: 12px;
  color: var(--ds-color-text-secondary);
}

.edit__select {
  padding: 9px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 13px;
}

.edit__markdown {
  font-family: var(--ds-font-mono);
  font-size: 13px;
  line-height: 1.7;
  padding: 14px;
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  background-color: var(--ds-color-surface);
  resize: vertical;
  min-height: 320px;
}

.edit__preview {
  border: 1px dashed var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 16px 18px;
  overflow: auto;
  max-height: 640px;
}

.edit__preview-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.edit__preview-refresh {
  padding: 5px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 7px;
  background-color: var(--ds-color-surface);
  font-size: 12px;
  cursor: pointer;
}

.edit__preview-refresh:disabled {
  opacity: 0.55;
  cursor: default;
}

.edit__preview-error {
  font-size: 12.5px;
  color: #b42318;
}

.edit__preview-frame {
  width: 100%;
  min-height: 480px;
  border: 1px solid var(--ds-color-line);
  border-radius: 10px;
  background: #fff;
}

.edit__preview-note {
  font-size: 11.5px;
  color: var(--ds-color-text-muted);
  margin-bottom: 8px;
}

.edit__preview-title {
  font-size: 20px;
  margin-bottom: 12px;
}

.edit__preview-body {
  font-size: 14px;
  line-height: 1.8;
}

.edit__preview-body :deep(pre) {
  background-color: var(--ds-color-canvas);
  border: 1px solid var(--ds-color-line);
  border-radius: 8px;
  padding: 12px;
  overflow: auto;
  font-family: var(--ds-font-mono);
  font-size: 12.5px;
}

.edit__preview-body :deep(code) {
  font-family: var(--ds-font-mono);
  font-size: 0.92em;
}

.edit__meta {
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  background-color: var(--ds-color-surface);
  padding: 12px 16px;
}

.edit__meta summary {
  font-size: 13px;
  cursor: pointer;
  color: var(--ds-color-text-secondary);
}

.edit__meta-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 14px;
}

.edit__check {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}
</style>
