<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogPostKind } from '@digitalscopelab/types'

import { createBlogPost, getBlogDashboard, type SeriesProgressItem } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'
import AdminLayout from '@/layouts/AdminLayout.vue'

import type { TemplateId } from '../authoring/templates'
import { renderTemplate, templatesForKind } from '../authoring/templates'
import { formatRelativeTime, formatShortDate, greeting } from '../authoring/time'
import { useBlogCommands } from '../composables/useBlogCommands'
import '../styles/authoring.css'

/**
 * Writing Dashboard（Authoring v1 Phase B + Phase H 模板 + Phase J 命令注册）：
 * 不是 BI 大屏：Continue Writing 第一屏 + Quick Create（含模板选择）+
 * Series Progress + Recent Published + Draft Health，全部来自 GET /dashboard 聚合。
 */

const router = useRouter()

useBlogCommands()

const dashboard = ref<Awaited<ReturnType<typeof getBlogDashboard>> | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const creating = ref<BlogPostKind | 'SERIES' | null>(null)

/** 模板选择菜单：点击 Quick Create 卡片后展开（kind + 模板列表） */
const templateMenu = ref<null | BlogPostKind>(null)

const QUICK_CARDS: Array<{ kind: BlogPostKind | 'SERIES'; name: string; desc: string }> = [
  { kind: 'ARTICLE', name: 'Article', desc: '体系化长文，进入系列' },
  { kind: 'NOTE', name: 'Note', desc: '轻量短记，快速发布' },
  { kind: 'DEVLOG', name: 'Devlog', desc: '开发日志，关联版本' },
  { kind: 'SERIES', name: 'Series', desc: '新系列规划章节' },
]

const hello = computed(() => greeting())

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    dashboard.value = await getBlogDashboard()
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

/** Quick Create：SERIES 跳系列页；文章类先展开模板菜单（含空白） */
function quickCreate(kind: BlogPostKind | 'SERIES'): void {
  if (kind === 'SERIES') {
    void router.push('/blog/series')
    return
  }
  templateMenu.value = templateMenu.value === kind ? null : kind
}

/** 按模板创建草稿并进入编辑器（模板仅预填初始内容，编辑器内可全改） */
async function createWithTemplate(kind: BlogPostKind, templateId: TemplateId): Promise<void> {
  creating.value = kind
  templateMenu.value = null
  loadError.value = null
  try {
    const created = await createBlogPost({
      title: '无标题草稿',
      kind,
      content: renderTemplate(templateId),
    })
    void router.push(`/blog/posts/${created.id}`)
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creating.value = null
  }
}

/** 「写下一篇」：以 nextSequentialOrder（max+1，作者心智的「接着写」）创建预填草稿 */
async function writeNext(series: SeriesProgressItem): Promise<void> {
  creating.value = 'ARTICLE'
  loadError.value = null
  try {
    const created = await createBlogPost({
      title: `无标题草稿（${series.title} #${series.nextSequentialOrder}）`,
      kind: 'ARTICLE',
      seriesSlug: series.slug,
      seriesOrder: series.nextSequentialOrder,
      content: renderTemplate('series-entry', {
        seriesTitle: series.title,
        seriesOrder: series.nextSequentialOrder,
      }),
    })
    void router.push(`/blog/posts/${created.id}`)
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creating.value = null
  }
}

/** 「补缺失章节」：以缺失的 order 创建补缺草稿（Audit #2：缺口与下一篇是两个信号） */
async function fillMissing(series: SeriesProgressItem, order: number): Promise<void> {
  creating.value = 'ARTICLE'
  loadError.value = null
  try {
    const created = await createBlogPost({
      title: `无标题草稿（${series.title} #${order} 补缺）`,
      kind: 'ARTICLE',
      seriesSlug: series.slug,
      seriesOrder: order,
      content: renderTemplate('series-entry', { seriesTitle: series.title, seriesOrder: order }),
    })
    void router.push(`/blog/posts/${created.id}`)
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '创建失败'
  } finally {
    creating.value = null
  }
}

function seriesPercent(series: SeriesProgressItem): number {
  if (series.total <= 0) return 0
  return Math.min(100, Math.round((series.publishedCount / series.total) * 100))
}

function formatWordCount(count: number): string {
  return count >= 10000 ? `${(count / 10000).toFixed(1)} 万字` : `${count.toLocaleString()} 字`
}

onMounted(() => void load())

/* 命令面板：把「继续写作」注册为可搜索的打开文章命令（Phase J） */
watch(dashboard, (data) => {
  if (data === null) return
  registerCommands(
    'blog-overview-posts',
    data.continueWriting.map((item) => ({
      id: `blog-open-${item.id}`,
      label: `打开文章：${item.title}`,
      group: '文章',
      keywords: `open post ${item.kind} ${item.locale}`,
      run: () => void router.push(`/blog/posts/${item.id}`),
    })),
  )
})
</script>

<template>
  <AdminLayout>
    <template #heading>Blog</template>

    <div class="authoring">
      <div class="au-page">
        <!-- 问候 + 主 CTA（常驻右上角） -->
        <div class="au-head">
          <div>
            <h2 class="au-head__title">{{ hello }}。今天写点什么？</h2>
            <p class="au-head__sub">写作工作台 · Continue where you left off</p>
          </div>
          <button
            type="button"
            class="au-mini-btn au-mini-btn--primary"
            :disabled="creating !== null"
            title="直接创建空白 Article（模板选择在 Quick Create）"
            @click="createWithTemplate('ARTICLE', 'blank')"
          >
            + 新文章
          </button>
        </div>

        <p v-if="loadError !== null" class="pe-error" role="alert">{{ loadError }}</p>
        <div v-if="loading" class="au-cw-empty">加载中…</div>

        <template v-else-if="dashboard !== null">
          <!-- WRITING STATS（本周，v1.1 / Audit #1） -->
          <section class="au-section">
            <p class="au-section-label">this week · writing stats</p>
            <div class="au-health">
              <div class="au-health__cell">
                <span class="au-health__value">{{
                  dashboard.weeklyStats.postsStarted.toLocaleString()
                }}</span>
                <span class="au-health__label">本周开写（新建草稿）</span>
              </div>
              <div class="au-health__cell">
                <span class="au-health__value">{{
                  dashboard.weeklyStats.postsPublished.toLocaleString()
                }}</span>
                <span class="au-health__label">本周发布</span>
              </div>
              <div class="au-health__cell">
                <span class="au-health__value">{{
                  formatWordCount(dashboard.weeklyStats.wordsWritten)
                }}</span>
                <span class="au-health__label">本周写下</span>
              </div>
            </div>
          </section>

          <!-- CONTINUE WRITING -->
          <section class="au-section">
            <p class="au-section-label">continue writing</p>

            <div v-if="dashboard.continueWriting.length === 0" class="au-cw-empty">
              <span>开始写第一篇文章 —— 从一个标题开始。</span>
              <button
                type="button"
                class="au-mini-btn au-mini-btn--primary"
                :disabled="creating !== null"
                @click="quickCreate('ARTICLE')"
              >
                创建第一篇
              </button>
            </div>

            <div v-else class="au-cw">
              <div v-for="item in dashboard.continueWriting" :key="item.id" class="au-cw-card">
                <span class="au-dot au-dot--draft"></span>
                <div class="au-cw-card__main">
                  <div class="au-cw-card__title-row">
                    <RouterLink
                      :to="`/blog/posts/${item.id}`"
                      class="au-cw-card__title"
                      :class="{ 'au-cw-card__title--empty': item.title === '无标题草稿' }"
                      >{{ item.title }}</RouterLink
                    >
                    <span class="au-kind">{{ item.kind }}</span>
                  </div>
                  <div class="au-cw-card__meta">
                    <span class="au-meta">Draft</span>
                    <span class="au-meta">{{ formatRelativeTime(item.updatedAt) }}</span>
                    <span class="au-meta">{{ formatWordCount(item.wordCount) }}</span>
                    <span class="au-meta">{{ item.locale }}</span>
                  </div>
                </div>
                <RouterLink
                  :to="`/blog/posts/${item.id}`"
                  class="au-mini-btn au-mini-btn--primary au-cw-card__continue"
                >
                  继续写 →
                </RouterLink>
              </div>
            </div>
          </section>

          <!-- QUICK CREATE -->
          <section class="au-section">
            <p class="au-section-label">quick create</p>
            <div class="au-quick">
              <button
                v-for="card in QUICK_CARDS"
                :key="card.kind"
                type="button"
                class="au-quick__card"
                :class="{ 'au-quick__card--active': templateMenu === card.kind }"
                :disabled="creating !== null"
                @click="quickCreate(card.kind)"
              >
                <span class="au-quick__name">{{ card.name }}</span>
                <span class="au-quick__desc">
                  {{ templateMenu === card.kind ? '选择模板 ↓' : card.desc }}
                </span>
              </button>
            </div>

            <!-- 模板菜单（点击文章类卡片展开；空白 = 不预填） -->
            <div v-if="templateMenu !== null" class="tpl-menu" role="menu">
              <button
                v-for="template in templatesForKind(templateMenu)"
                :key="template.id"
                type="button"
                class="tpl-menu__item"
                :disabled="creating !== null"
                @click="createWithTemplate(templateMenu, template.id)"
              >
                <span class="tpl-menu__label">{{ template.label }}</span>
                <span class="tpl-menu__desc">{{ template.description }}</span>
              </button>
            </div>
          </section>

          <!-- SERIES PROGRESS -->
          <section v-if="dashboard.seriesProgress.length > 0" class="au-section">
            <p class="au-section-label">series progress</p>
            <div class="au-series">
              <div
                v-for="series in dashboard.seriesProgress"
                :key="series.slug"
                class="au-series__row"
              >
                <div class="au-series__head">
                  <span class="au-series__title">{{ series.title }}</span>
                  <span class="au-series__count">
                    {{ series.publishedCount }}/{{ series.total > 0 ? series.total : '∞' }}
                  </span>
                  <span style="flex: 1"></span>
                  <button
                    type="button"
                    class="au-mini-btn"
                    :disabled="creating !== null"
                    @click="writeNext(series)"
                  >
                    写下一篇（#{{ series.nextSequentialOrder }}）
                  </button>
                </div>
                <div class="au-series__bar">
                  <div
                    class="au-series__fill"
                    :style="{ width: `${seriesPercent(series)}%` }"
                  ></div>
                </div>
                <div class="au-series__orders">
                  <span
                    v-for="order in series.publishedOrders"
                    :key="`done-${order}`"
                    class="au-chip au-chip--done"
                    >#{{ order }} 已发布</span
                  >
                  <RouterLink
                    v-for="writing in series.writingOrders"
                    :key="`writing-${writing.id}`"
                    :to="`/blog/posts/${writing.id}`"
                    class="au-chip au-chip--writing"
                    style="text-decoration: none"
                    >#{{ writing.order }} {{ writing.title }}</RouterLink
                  >
                  <button
                    v-for="missing in series.missingOrders"
                    :key="`missing-${missing}`"
                    type="button"
                    class="au-chip au-chip--missing"
                    :disabled="creating !== null"
                    title="以此 order 创建补缺文章"
                    @click="fillMissing(series, missing)"
                  >
                    补缺 #{{ missing }}
                  </button>
                  <span class="au-chip au-chip--next"
                    >下一篇 #{{ series.nextSequentialOrder }}</span
                  >
                </div>
              </div>
            </div>
          </section>

          <!-- RECENT PUBLISHED + DRAFT HEALTH -->
          <div class="au-section" style="flex-direction: row; gap: 16px; align-items: stretch">
            <section
              v-if="dashboard.recentPublished.length > 0"
              class="au-section"
              style="flex: 1.4"
            >
              <p class="au-section-label">recent published</p>
              <div class="au-recent">
                <div
                  v-for="item in dashboard.recentPublished"
                  :key="item.id"
                  class="au-recent__row"
                >
                  <span class="au-dot au-dot--published"></span>
                  <span class="au-recent__date">{{ formatShortDate(item.publishedAt) }}</span>
                  <RouterLink :to="`/blog/posts/${item.id}`" class="au-recent__title">
                    {{ item.title }}
                  </RouterLink>
                </div>
              </div>
            </section>

            <section class="au-section" style="flex: 1">
              <p class="au-section-label">draft health</p>
              <div class="au-health">
                <RouterLink class="au-health__cell" to="/blog/posts?status=DRAFT">
                  <span class="au-health__value au-health__value--warn">{{
                    dashboard.draftHealth.stale
                  }}</span>
                  <span class="au-health__label">停滞草稿（14 天未更新）</span>
                </RouterLink>
                <RouterLink class="au-health__cell" to="/blog/posts?status=DRAFT">
                  <span class="au-health__value">{{ dashboard.draftHealth.missingSeo }}</span>
                  <span class="au-health__label">草稿缺 SEO</span>
                </RouterLink>
                <RouterLink class="au-health__cell" to="/blog/posts?status=DRAFT">
                  <span class="au-health__value">{{ dashboard.draftHealth.unpublished }}</span>
                  <span class="au-health__label">未发布草稿</span>
                </RouterLink>
              </div>
            </section>
          </div>
        </template>
      </div>
    </div>
  </AdminLayout>
</template>
