<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import type { BlogOverviewData, BlogPostKind } from '@digitalscopelab/types'
import { DsTag } from '@digitalscopelab/ui'

import { getBlogOverview } from '@/api/blog'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** Blog CMS 总览：内容计数与语言分布 */

const overview = ref<BlogOverviewData | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)

const KIND_LABEL: Record<BlogPostKind, string> = {
  ARTICLE: '文章',
  NOTE: '笔记',
  DEVLOG: '开发日志',
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    overview.value = await getBlogOverview()
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 总览</template>

    <div class="boverview">
      <div v-if="loading" class="boverview__state">加载中…</div>
      <p v-else-if="loadError !== null" class="boverview__error">{{ loadError }}</p>

      <template v-else-if="overview !== null">
        <div class="boverview__grid">
          <div class="boverview__stat">
            <span class="boverview__stat-label">文章总数</span>
            <span class="boverview__stat-value">{{ overview.posts.total }}</span>
            <span class="boverview__stat-sub">
              已发布 {{ overview.posts.published }} · 草稿 {{ overview.posts.draft }} · 归档
              {{ overview.posts.archived }}
            </span>
          </div>
          <div class="boverview__stat">
            <span class="boverview__stat-label">系列</span>
            <span class="boverview__stat-value">{{ overview.series }}</span>
            <span class="boverview__stat-sub">内容专题</span>
          </div>
          <div class="boverview__stat">
            <span class="boverview__stat-label">分类 / 标签</span>
            <span class="boverview__stat-value"
              >{{ overview.categories }} / {{ overview.tags }}</span
            >
            <span class="boverview__stat-sub">分类体系</span>
          </div>
          <div class="boverview__stat">
            <span class="boverview__stat-label">语言分布</span>
            <span class="boverview__stat-value">{{ overview.byLocale['zh-CN'] ?? 0 }}</span>
            <span class="boverview__stat-sub">
              <DsTag v-for="(count, locale) in overview.byLocale" :key="locale">
                {{ locale }} {{ count }}
              </DsTag>
            </span>
          </div>
        </div>

        <div class="boverview__kinds">
          <span v-for="(label, kind) in KIND_LABEL" :key="kind" class="boverview__kind">
            {{ label }}
            <code>{{ overview.byKind[kind as BlogPostKind] ?? 0 }}</code>
          </span>
        </div>
      </template>
    </div>
  </AdminLayout>
</template>

<style scoped>
.boverview {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.boverview__state {
  padding: 60px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.boverview__error {
  padding: 14px;
  border: 1px solid #fecdca;
  background-color: #fef3f2;
  color: #b42318;
  border-radius: var(--ds-radius-sm);
  font-size: 13px;
}

.boverview__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 14px;
}

.boverview__stat {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.boverview__stat-label {
  font-size: 12px;
  color: var(--ds-color-text-muted);
}

.boverview__stat-value {
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.02em;
}

.boverview__stat-sub {
  font-size: 12px;
  color: var(--ds-color-teal);
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.boverview__kinds {
  display: flex;
  gap: 10px;
}

.boverview__kind {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
  color: var(--ds-color-text-secondary);
}

.boverview__kind code {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
}
</style>
