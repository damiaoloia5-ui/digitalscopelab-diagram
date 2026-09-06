<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'
import { DsTag } from '@digitalscopelab/ui'

import { api } from '@/api'
import AdminLayout from '@/layouts/AdminLayout.vue'

/** 使用统计：按日事件计数（轻量 SVG 柱状图，无图表库依赖） */

interface AnalyticsData {
  days: Array<{ date: string; counts: Record<string, number> }>
  totals: Record<string, number>
}

const EVENT_LABEL: Record<string, string> = {
  page_view: '页面访问',
  parse_success: '解析成功',
  parse_failure: '解析失败',
  diagram_generated: '生成图表',
  export_png: '导出 PNG',
  export_svg: '导出 SVG',
  export_json: '导出 JSON',
  save_cloud: '云端保存',
  login_success: '登录成功',
}

const data = ref<AnalyticsData | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(null)
const focus = ref('page_view')

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    data.value = await api.get<AnalyticsData>('/api/v1/admin/analytics?days=14')
  } catch (thrown) {
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

const chart = computed(() => {
  const current = data.value
  if (current === null) return null
  const width = 640
  const height = 180
  const padding = 26
  const bars = current.days.map((day, index) => {
    const count = day.counts[focus.value] ?? 0
    return {
      x: padding + (index * (width - padding * 2)) / current.days.length,
      count,
      date: day.date.slice(5),
    }
  })
  const max = Math.max(1, ...bars.map((bar) => bar.count))
  const barWidth = Math.max(8, (width - padding * 2) / current.days.length - 10)
  const scaleY = (count: number): number =>
    height - padding - (count / max) * (height - padding * 2)
  return { width, height, padding, bars, max, barWidth, scaleY }
})

onMounted(() => void load())
</script>

<template>
  <AdminLayout>
    <template #heading>使用统计</template>

    <div class="stats">
      <p v-if="loadError !== null" class="stats__error">{{ loadError }}</p>
      <div v-if="loading" class="stats__state">加载中…</div>

      <template v-else-if="data !== null">
        <div class="stats__events">
          <button
            v-for="(type, key) in EVENT_LABEL"
            :key="key"
            type="button"
            class="stats__event"
            :class="{ 'stats__event--active': focus === key }"
            @click="focus = String(key)"
          >
            {{ type }}
            <code>{{ data.totals[key] ?? 0 }}</code>
          </button>
        </div>

        <div v-if="chart !== null" class="stats__chart">
          <svg :viewBox="`0 0 ${chart.width} ${chart.height}`" role="img" aria-label="事件趋势">
            <line
              :x1="chart.padding"
              :y1="chart.height - chart.padding"
              :x2="chart.width - chart.padding"
              :y2="chart.height - chart.padding"
              stroke="#e4e7ee"
            />
            <text :x="chart.padding" :y="16" font-size="10" fill="#8a94a8">
              最大值 {{ chart.max }}
            </text>
            <g v-for="bar in chart.bars" :key="bar.date">
              <rect
                v-if="bar.count > 0"
                :x="bar.x"
                :y="chart.scaleY(bar.count)"
                :width="chart.barWidth"
                :height="chart.height - chart.padding - chart.scaleY(bar.count)"
                rx="3"
                fill="#2456e6"
                opacity="0.85"
              />
              <text
                :x="bar.x + chart.barWidth / 2"
                :y="chart.height - 10"
                font-size="9"
                fill="#8a94a8"
                text-anchor="middle"
              >
                {{ bar.date }}
              </text>
            </g>
          </svg>
        </div>

        <p class="stats__note">
          事件口径见 packages/analytics；漏斗：访问 → 生成 → 导出 → 云端保存。
          <DsTag tone="neutral">近 14 天</DsTag>
        </p>
      </template>
    </div>
  </AdminLayout>
</template>

<style scoped>
.stats {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.stats__error {
  font-size: 13px;
  color: #b42318;
  background-color: #fef3f2;
  border: 1px solid #fecdca;
  border-radius: var(--ds-radius-sm);
  padding: 8px 12px;
}

.stats__state {
  padding: 48px 0;
  text-align: center;
  color: var(--ds-color-text-muted);
}

.stats__events {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.stats__event {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid var(--ds-color-line);
  border-radius: 9px;
  background-color: var(--ds-color-surface);
  font-size: 12.5px;
  color: var(--ds-color-text-secondary);
  cursor: pointer;
}

.stats__event--active {
  border-color: var(--ds-color-primary);
  color: var(--ds-color-primary-strong);
  background-color: var(--ds-color-primary-soft);
}

.stats__event code {
  font-family: var(--ds-font-mono);
  font-size: 11.5px;
  color: var(--ds-color-text);
}

.stats__chart {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  padding: 14px;
}

.stats__chart svg {
  width: 100%;
  height: auto;
}

.stats__note {
  font-size: 12.5px;
  color: var(--ds-color-text-muted);
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
