<script setup lang="ts">
import { APP_VERSION } from '@digitalscopelab/config'
import { DsCard, DsTag } from '@digitalscopelab/ui'

import AdminLayout from '@/layouts/AdminLayout.vue'

interface InfoRow {
  label: string
  value: string
  mono?: boolean
}

const systemRows: InfoRow[] = [
  { label: '平台版本', value: `v${APP_VERSION}`, mono: true },
  { label: '当前阶段', value: 'P0 · 工程初始化' },
  { label: '构建模式', value: import.meta.env.MODE, mono: true },
  { label: '构建时间', value: __BUILD_TIMESTAMP__, mono: true },
]

interface ModuleRow {
  name: string
  status: 'ready' | 'building'
}

const moduleRows: ModuleRow[] = [
  { name: 'main-web（主站）', status: 'ready' },
  { name: 'diagram-web（Diagram）', status: 'building' },
  { name: 'api-server（统一 API）', status: 'ready' },
  { name: 'admin-web（管理后台）', status: 'ready' },
]

const statusLabel: Record<ModuleRow['status'], string> = {
  ready: '已就绪',
  building: '构建中',
}

const nextSteps = [
  '用户认证体系（登录、会话与权限基础）',
  'DigitalScope Diagram：SQL 解析与 ER 模型（diagram-core）',
  '管理后台接入真实业务数据（用户、审计）',
]

const buildTime = new Date(__BUILD_TIMESTAMP__)
const buildTimeLabel = Number.isNaN(buildTime.getTime())
  ? __BUILD_TIMESTAMP__
  : buildTime.toLocaleString('zh-CN')
</script>

<template>
  <AdminLayout>
    <template #heading>概览</template>

    <div class="overview">
      <DsCard class="overview__notice">
        <p class="overview__notice-title">P0 占位控制台</p>
        <p class="overview__notice-text">
          管理后台当前处于工程奠基阶段：布局、路由与部署链路已就绪，但尚未接入任何业务数据。
          下方展示的全部为真实的工程信息，用户、订单等管理功能将在后续阶段提供。
        </p>
      </DsCard>

      <div class="overview__grid">
        <DsCard class="overview__panel">
          <h2 class="overview__panel-title">系统信息</h2>
          <dl class="overview__rows">
            <div v-for="row in systemRows" :key="row.label" class="overview__row">
              <dt>{{ row.label }}</dt>
              <dd :class="{ 'overview__row-mono': row.mono }">
                <template v-if="row.label === '构建时间'">{{ buildTimeLabel }}</template>
                <template v-else>{{ row.value }}</template>
              </dd>
            </div>
          </dl>
        </DsCard>

        <DsCard class="overview__panel">
          <h2 class="overview__panel-title">平台模块</h2>
          <ul class="overview__modules">
            <li v-for="row in moduleRows" :key="row.name" class="overview__module">
              <span>{{ row.name }}</span>
              <DsTag :tone="row.status === 'ready' ? 'success' : 'warning'" dot>
                {{ statusLabel[row.status] }}
              </DsTag>
            </li>
          </ul>
        </DsCard>

        <DsCard class="overview__panel overview__panel--wide">
          <h2 class="overview__panel-title">下一阶段方向（规划）</h2>
          <ol class="overview__steps">
            <li v-for="(step, index) in nextSteps" :key="step" class="overview__step">
              <span class="overview__step-index">{{ String(index + 1).padStart(2, '0') }}</span>
              <span>{{ step }}</span>
            </li>
          </ol>
          <p class="overview__footnote">以上为路线规划，不代表已完成；具体范围以各阶段任务为准。</p>
        </DsCard>
      </div>
    </div>
  </AdminLayout>
</template>

<style scoped>
.overview {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.overview__notice {
  border-left: 3px solid var(--ds-color-primary);
}

.overview__notice-title {
  font-size: 14px;
  font-weight: 650;
}

.overview__notice-text {
  margin-top: 6px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ds-color-text-secondary);
}

.overview__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 16px;
}

.overview__panel--wide {
  grid-column: 1 / -1;
}

.overview__panel-title {
  font-size: 14px;
  margin-bottom: 14px;
}

.overview__rows {
  display: flex;
  flex-direction: column;
}

.overview__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 9px 0;
  border-bottom: 1px solid var(--ds-color-line);
}

.overview__row:last-child {
  border-bottom: none;
}

.overview__row dt {
  font-size: 13px;
  color: var(--ds-color-text-secondary);
}

.overview__row dd {
  font-size: 13px;
  font-weight: 550;
}

.overview__row-mono {
  font-family: var(--ds-font-mono);
  font-size: 12.5px;
}

.overview__modules {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.overview__module {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid var(--ds-color-line);
  font-size: 13px;
}

.overview__module:last-child {
  border-bottom: none;
}

.overview__steps {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.overview__step {
  display: flex;
  align-items: baseline;
  gap: 12px;
  font-size: 13.5px;
}

.overview__step-index {
  font-family: var(--ds-font-mono);
  font-size: 12px;
  color: var(--ds-color-primary);
}

.overview__footnote {
  margin-top: 16px;
  font-size: 12px;
  color: var(--ds-color-text-muted);
}
</style>
