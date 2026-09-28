<script setup lang="ts">
/**
 * SQL-MESSAGE-UX-01：解析结果汇总面板。
 * 分组呈现——fatal（红色，展开）/ warning（琥珀，展开）/ info（折叠的"已安全忽略"）；
 * 顶部一行结构统计（X 表 / Y 列 / Z 关系）；红色只留给 fatal，dump/DML 不再是错误墙。
 */
import { computed } from 'vue'

import type { ParseIssue } from '@digitalscopelab/diagram-core'

import { useI18n } from '@/locales'
import { interpolate, sqlIssueText } from '@/sql/parse-issue-format'

const props = defineProps<{
  issues: ParseIssue[]
  /** 模型层提示（如 Chen 布局回退）——按 warning 呈现 */
  modelIssues?: string[]
  stats?: { tables: number; columns: number; relations: number }
  /** 每组最多展示条数 */
  maxPerGroup?: number
}>()

const { t } = useI18n()

interface DisplayIssue {
  key: string
  position: string | null
  text: string
}

const DEFAULT_MAX = 8

const fatal = computed<DisplayIssue[]>(() => group('fatal'))
const warning = computed<DisplayIssue[]>(() => {
  const parserWarnings = group('warning')
  const model = (props.modelIssues ?? []).map((text, index) => ({
    key: `m${index}`,
    position: null,
    text,
  }))
  return [...parserWarnings, ...model]
})
const info = computed<DisplayIssue[]>(() => group('info'))

function group(severity: ParseIssue['severity']): DisplayIssue[] {
  return props.issues
    .filter((issue) => issue.severity === severity)
    .map((issue, index) => ({
      key: `${severity}-${index}-${issue.line}-${issue.column}`,
      position: interpolate(t.value.sql.summary.lineLabel, {
        line: issue.line,
        column: issue.column,
      }),
      text: sqlIssueText(issue, t.value.sql.issues),
    }))
}

const statsTitle = computed(() =>
  props.stats === undefined
    ? null
    : interpolate(t.value.sql.summary.title, {
        tables: props.stats.tables,
        columns: props.stats.columns,
        relations: props.stats.relations,
      }),
)

const infoOverflow = computed(() =>
  info.value.length > (props.maxPerGroup ?? DEFAULT_MAX)
    ? interpolate(t.value.sql.summary.moreIssues, {
        count: props.maxPerGroup ?? DEFAULT_MAX,
        total: info.value.length,
      })
    : null,
)
</script>

<template>
  <div v-if="statsTitle !== null" class="sql-summary__stats">{{ statsTitle }}</div>

  <div v-if="fatal.length > 0" class="sql-summary__group sql-summary__group--fatal" role="alert">
    <p class="sql-summary__group-title">
      {{ interpolate(t.sql.summary.fatal, { count: fatal.length }) }}
    </p>
    <ul>
      <li v-for="issue in fatal.slice(0, maxPerGroup ?? DEFAULT_MAX)" :key="issue.key">
        <code v-if="issue.position">{{ issue.position }}</code>
        <span>{{ issue.text }}</span>
      </li>
    </ul>
  </div>

  <div v-if="warning.length > 0" class="sql-summary__group sql-summary__group--warning">
    <p class="sql-summary__group-title">
      {{ interpolate(t.sql.summary.warning, { count: warning.length }) }}
    </p>
    <ul>
      <li v-for="issue in warning.slice(0, maxPerGroup ?? DEFAULT_MAX)" :key="issue.key">
        <code v-if="issue.position">{{ issue.position }}</code>
        <span>{{ issue.text }}</span>
      </li>
    </ul>
  </div>

  <details v-if="info.length > 0" class="sql-summary__group sql-summary__group--info">
    <summary>
      {{ interpolate(t.sql.summary.info, { count: info.length }) }}
      <span class="sql-summary__hint">{{ t.sql.summary.infoCollapsedHint }}</span>
    </summary>
    <ul>
      <li v-for="issue in info.slice(0, maxPerGroup ?? DEFAULT_MAX)" :key="issue.key">
        <code v-if="issue.position">{{ issue.position }}</code>
        <span>{{ issue.text }}</span>
      </li>
    </ul>
    <p v-if="infoOverflow !== null" class="sql-summary__more">{{ infoOverflow }}</p>
  </details>

  <p
    v-if="statsTitle === null && fatal.length === 0 && warning.length === 0 && info.length === 0"
    class="sql-summary__empty"
  >
    —
  </p>
</template>

<style scoped>
.sql-summary__stats {
  font-size: 13px;
  font-weight: 600;
  color: var(--dsl-text-primary, #1f2d3d);
  margin: 0 0 6px;
}

.sql-summary__group {
  margin: 0 0 8px;
}

.sql-summary__group-title {
  font-size: 12.5px;
  font-weight: 600;
  margin: 0 0 4px;
}

.sql-summary__group--fatal .sql-summary__group-title {
  color: #c0392b;
}

.sql-summary__group--warning .sql-summary__group-title {
  color: #9a6700;
}

.sql-summary__group ul {
  margin: 0;
  padding-left: 0;
  list-style: none;
}

.sql-summary__group li {
  display: flex;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.55;
  padding: 2px 0;
}

.sql-summary__group--fatal li {
  color: #a93226;
}

.sql-summary__group--warning li {
  color: #7a5a00;
}

.sql-summary__group--info li {
  color: #5a6a7a;
}

.sql-summary__group code {
  flex-shrink: 0;
  font-size: 11.5px;
  color: #6f7b90;
  background: transparent;
}

.sql-summary__group--info summary {
  cursor: pointer;
  font-size: 12.5px;
  color: #5a6a7a;
  user-select: none;
}

.sql-summary__hint {
  display: block;
  font-size: 11.5px;
  color: #8a95a5;
  font-weight: 400;
}

.sql-summary__more {
  font-size: 11.5px;
  color: #8a95a5;
  margin: 4px 0 0;
}

.sql-summary__empty {
  display: none;
}
</style>
