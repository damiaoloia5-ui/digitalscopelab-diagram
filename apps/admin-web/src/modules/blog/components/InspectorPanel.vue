<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import type { WritableComputedRef } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostStatus } from '@digitalscopelab/types'

import { suggestServerSlugs, type ServerSlugSuggestion } from '@/api/blog'

import type { PostEditorForm } from '../composables/usePostEditor'

import SeoPreviewCard from './SeoPreviewCard.vue'

/**
 * Metadata Inspector（右侧 320 可折叠）：
 * CONTENT / TAXONOMY / LOCALIZATION / SEO / ADVANCED 分组；保存仍整表 PATCH（Phase E 改增量）。
 * 字段经 writable computed 双向绑定到父级 form（emit field 事件，避免 prop 突变）。
 */

const props = defineProps<{
  form: PostEditorForm
  status: BlogPostStatus
  updatedAt: string | null
  publishedAt: string | null
  /** slug 实时唯一性：unknown/checking/ok/bad */
  slugState: 'unknown' | 'checking' | 'ok' | 'bad'
  slugHint: string | null
  seriesOptions: Array<{ slug: string; title: string }>
  categoryOptions: string[]
  tagOptions: string[]
}>()

const emit = defineEmits<{ field: [key: keyof PostEditorForm, value: string | boolean] }>()

function bindString(key: keyof PostEditorForm): WritableComputedRef<string> {
  return computed({
    get: () => props.form[key] as string,
    set: (value) => emit('field', key, value),
  })
}

function bindBoolean(key: keyof PostEditorForm): WritableComputedRef<boolean> {
  return computed({
    get: () => props.form[key] as boolean,
    set: (value) => emit('field', key, value),
  })
}

const titleF = bindString('title')
const slugF = bindString('slug')
const descriptionF = bindString('description')
const categoryNameF = bindString('categoryName')
const tagNamesF = bindString('tagNames')
const seriesSlugF = bindString('seriesSlug')
const seriesOrderF = bindString('seriesOrder')
const versionF = bindString('version')
const milestoneF = bindString('milestone')
const releaseUrlF = bindString('releaseUrl')
const seoTitleF = bindString('seoTitle')
const seoDescriptionF = bindString('seoDescription')
const featuredF = bindBoolean('featured')
const pinnedF = bindBoolean('pinned')

const kindF = computed({
  get: () => props.form.kind as string,
  set: (value: string) => emit('field', 'kind', value),
})

const localeF = computed({
  get: () => props.form.locale,
  set: (value: string) => emit('field', 'locale', value),
})

const STATUS_LABEL: Record<BlogPostStatus, string> = {
  DRAFT: '草稿',
  SCHEDULED: '定时',
  PUBLISHED: '已发布',
  ARCHIVED: '归档',
}

const statusDot = computed(
  () =>
    ({ DRAFT: 'draft', SCHEDULED: 'scheduled', PUBLISHED: 'published', ARCHIVED: 'archived' })[
      props.status
    ],
)

function formatDate(iso: string | null): string {
  if (iso === null) return '—'
  return new Date(iso).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'short' })
}

/* ---------------- slug 建议 ---------------- */

const suggest = reactive({
  open: false,
  loading: false,
  error: null as string | null,
  items: [] as ServerSlugSuggestion[],
})

async function loadSuggestions(): Promise<void> {
  if (props.form.title.trim().length === 0) {
    suggest.error = '先填写标题'
    suggest.open = true
    return
  }
  suggest.open = true
  suggest.loading = true
  suggest.error = null
  try {
    const data = await suggestServerSlugs(props.form.title.trim(), props.form.locale)
    suggest.items = data.suggestions
  } catch (thrown) {
    suggest.error = thrown instanceof ApiClientError ? thrown.message : '建议获取失败'
  } finally {
    suggest.loading = false
  }
}

function applySuggestion(item: ServerSlugSuggestion): void {
  if (!item.available) return
  slugF.value = item.slug
  suggest.open = false
}

function onDocumentClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  if (target !== null && target.closest('.ins-suggest') === null) suggest.open = false
}

watch(
  () => suggest.open,
  (open) => {
    if (open) document.addEventListener('click', onDocumentClick)
    else document.removeEventListener('click', onDocumentClick)
  },
)
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick))

/* ---------------- SEO 计数条 ---------------- */

const SEO_TITLE_LIMIT = 60
const SEO_DESCRIPTION_LIMIT = 120

const seoTitleRatio = computed(() =>
  Math.min(100, Math.round((seoTitleF.value.length / SEO_TITLE_LIMIT) * 100)),
)
const seoDescriptionRatio = computed(() =>
  Math.min(100, Math.round((seoDescriptionF.value.length / SEO_DESCRIPTION_LIMIT) * 100)),
)
</script>

<template>
  <aside class="pe-inspector">
    <p class="au-section-label">inspector</p>

    <!-- CONTENT -->
    <section class="ins-group">
      <p class="ins-group__label">content</p>

      <label class="ins-field">
        <span class="ins-field__label">状态</span>
        <span class="ins-hint" style="display: flex; align-items: center; gap: 7px">
          <span class="au-dot" :class="`au-dot--${statusDot}`"></span>
          {{ STATUS_LABEL[status] }} · 更新 {{ formatDate(updatedAt) }}
        </span>
      </label>

      <label class="ins-field">
        <span class="ins-field__label">标题</span>
        <input v-model="titleF" class="ins-input" type="text" maxlength="200" />
      </label>

      <label class="ins-field">
        <span class="ins-field__label">类型</span>
        <select v-model="kindF" class="ins-select">
          <option value="ARTICLE">文章 Article</option>
          <option value="NOTE">笔记 Note</option>
          <option value="DEVLOG">开发日志 Devlog</option>
        </select>
      </label>

      <div class="ins-field ins-suggest">
        <span class="ins-field__label">
          slug
          <button
            type="button"
            class="pe-previewinner__retry"
            :disabled="suggest.loading"
            @click="loadSuggestions"
          >
            {{ suggest.loading ? '获取中…' : '建议' }}
          </button>
        </span>
        <input v-model="slugF" class="ins-input" type="text" maxlength="200" spellcheck="false" />
        <span
          v-if="slugState !== 'unknown'"
          class="ins-slugstate"
          :class="slugState === 'ok' ? 'ins-slugstate--ok' : 'ins-slugstate--bad'"
        >
          {{ slugState === 'checking' ? '检查唯一性…' : slugHint }}
        </span>

        <div v-if="suggest.open" class="ins-suggest__panel">
          <p v-if="suggest.error !== null" class="ins-hint" style="padding: 8px 10px">
            {{ suggest.error }}
          </p>
          <template v-else-if="suggest.items.length > 0">
            <button
              v-for="item in suggest.items"
              :key="item.slug"
              type="button"
              class="ins-suggest__item"
              :disabled="!item.available"
              :title="item.available ? '使用该 slug' : '已被占用'"
              @click="applySuggestion(item)"
            >
              <span class="ins-suggest__slug">{{ item.slug }}</span>
              <span class="au-meta">{{ item.available ? `可用 · ${item.source}` : '已占用' }}</span>
            </button>
          </template>
          <p v-else class="ins-hint" style="padding: 8px 10px">无候选（标题需含中文或英文词）</p>
        </div>
      </div>

      <label class="ins-field">
        <span class="ins-field__label">
          摘要
          <span class="au-meta">{{ descriptionF.length }}/500</span>
        </span>
        <textarea
          v-model="descriptionF"
          class="ins-textarea"
          maxlength="500"
          placeholder="列表与 SEO 回退使用的摘要（建议 80-160 字）"
        ></textarea>
      </label>
    </section>

    <!-- TAXONOMY -->
    <section class="ins-group">
      <p class="ins-group__label">taxonomy</p>

      <label class="ins-field">
        <span class="ins-field__label">分类</span>
        <input
          v-model="categoryNameF"
          class="ins-input"
          list="au-category-options"
          maxlength="60"
          placeholder="名称，留空清除"
        />
        <datalist id="au-category-options">
          <option v-for="name in categoryOptions" :key="name" :value="name"></option>
        </datalist>
      </label>

      <label class="ins-field">
        <span class="ins-field__label">标签</span>
        <input
          v-model="tagNamesF"
          class="ins-input"
          list="au-tag-options"
          maxlength="400"
          placeholder="逗号分隔"
        />
        <datalist id="au-tag-options">
          <option v-for="name in tagOptions" :key="name" :value="name"></option>
        </datalist>
      </label>

      <div class="ins-field" style="flex-direction: row; gap: 8px">
        <label class="ins-field" style="flex: 1">
          <span class="ins-field__label">系列</span>
          <select v-model="seriesSlugF" class="ins-select">
            <option value="">（无）</option>
            <option v-for="entry in seriesOptions" :key="entry.slug" :value="entry.slug">
              {{ entry.title }}
            </option>
          </select>
        </label>
        <label class="ins-field" style="width: 84px">
          <span class="ins-field__label">序号</span>
          <input
            v-model="seriesOrderF"
            class="ins-input"
            type="number"
            min="1"
            max="999"
            placeholder="—"
          />
        </label>
      </div>
    </section>

    <!-- LOCALIZATION -->
    <section class="ins-group">
      <p class="ins-group__label">localization</p>
      <label class="ins-field">
        <span class="ins-field__label">语言</span>
        <select v-model="localeF" class="ins-select">
          <option value="zh-CN">zh-CN（中文）</option>
          <option value="en-US">en-US（English）</option>
        </select>
      </label>
    </section>

    <!-- SEO -->
    <section class="ins-group">
      <p class="ins-group__label">seo</p>

      <label class="ins-field">
        <span class="ins-field__label">
          SEO 标题
          <span class="au-meta">{{ seoTitleF.length }}/{{ SEO_TITLE_LIMIT }}</span>
        </span>
        <input
          v-model="seoTitleF"
          class="ins-input"
          maxlength="200"
          placeholder="留空使用文章标题"
        />
        <span class="ins-meter">
          <span
            class="ins-meter__fill"
            :class="{ 'ins-meter__fill--over': seoTitleF.length > SEO_TITLE_LIMIT }"
            :style="{ width: `${seoTitleRatio}%` }"
          ></span>
        </span>
      </label>

      <label class="ins-field">
        <span class="ins-field__label">
          SEO 描述
          <span class="au-meta">{{ seoDescriptionF.length }}/{{ SEO_DESCRIPTION_LIMIT }}</span>
        </span>
        <textarea
          v-model="seoDescriptionF"
          class="ins-textarea"
          maxlength="500"
          placeholder="留空回退摘要"
        ></textarea>
        <span class="ins-meter">
          <span
            class="ins-meter__fill"
            :class="{ 'ins-meter__fill--over': seoDescriptionF.length > SEO_DESCRIPTION_LIMIT }"
            :style="{ width: `${seoDescriptionRatio}%` }"
          ></span>
        </span>
      </label>

      <SeoPreviewCard
        :title="form.title"
        :slug="form.slug"
        :description="form.description"
        :seo-title="form.seoTitle"
        :seo-description="form.seoDescription"
        :locale="form.locale"
        :kind="form.kind"
      />
    </section>

    <!-- ADVANCED -->
    <section class="ins-group">
      <p class="ins-group__label">advanced</p>

      <div style="display: flex; gap: 16px; flex-wrap: wrap">
        <label class="ins-check"> <input v-model="featuredF" type="checkbox" /> 精选 </label>
        <label class="ins-check"> <input v-model="pinnedF" type="checkbox" /> 置顶 </label>
      </div>

      <template v-if="form.kind === 'DEVLOG'">
        <label class="ins-field">
          <span class="ins-field__label">版本（Devlog）</span>
          <input v-model="versionF" class="ins-input" maxlength="40" placeholder="v1.2.0" />
        </label>
        <label class="ins-field">
          <span class="ins-field__label">里程碑（Devlog）</span>
          <input v-model="milestoneF" class="ins-input" maxlength="80" />
        </label>
        <label class="ins-field">
          <span class="ins-field__label">Release URL（Devlog）</span>
          <input v-model="releaseUrlF" class="ins-input" maxlength="500" placeholder="https://…" />
        </label>
      </template>

      <p class="ins-hint">
        发布于 {{ formatDate(publishedAt) }}
        <template v-if="form.kind === 'DEVLOG'"> · Devlog 字段仅在类型为 DEVLOG 时提交</template>
      </p>
    </section>
  </aside>
</template>
