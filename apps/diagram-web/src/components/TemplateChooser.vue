<script setup lang="ts">
/**
 * DIAGRAM-ONBOARDING-01：首次运行模板选择器。
 * 无草稿首访时替代"无解释的空画布"：模板卡（复用注册表）+ 空白画布 + 跳过。
 * 选择结果经 choose 事件交宿主 Shell 执行（loadSample / startBlank）。
 */
import { computed } from 'vue'

import { useI18n } from '@/locales'
import { interpolate } from '@/sql/parse-issue-format'
import { templatesFor, type TemplateEntry } from '@/config/templates'
import { GRAPH_TYPE_PREFIX } from '@/composables/graph-type-label'

const props = defineProps<{
  diagramType: string
}>()

const emit = defineEmits<{
  choose: [loader: TemplateEntry['loader']]
  skip: []
}>()

const { t } = useI18n()

const entries = computed(() => templatesFor(props.diagramType))
const title = computed(() => {
  const prefix = GRAPH_TYPE_PREFIX[props.diagramType as keyof typeof GRAPH_TYPE_PREFIX]
  const table = t.value.graphType as Record<string, string | undefined>
  const key =
    props.diagramType === 'UML_SEQUENCE'
      ? 'sequence.title'
      : prefix !== undefined
        ? `${prefix}.title`
        : undefined
  return (key !== undefined ? table[key] : undefined) ?? props.diagramType
})
const chooserTitle = computed(() =>
  interpolate(t.value.templates.chooserTitle, { title: title.value }),
)
</script>

<template>
  <div class="tpl-chooser" role="dialog" :aria-label="chooserTitle">
    <div class="tpl-chooser__panel">
      <h2 class="tpl-chooser__title">{{ chooserTitle }}</h2>
      <p class="tpl-chooser__subtitle">{{ t.templates.chooserSubtitle }}</p>

      <div class="tpl-chooser__grid">
        <button
          v-for="entry in entries"
          :key="entry.id"
          type="button"
          class="tpl-chooser__card"
          @click="emit('choose', entry.loader)"
        >
          <span class="tpl-chooser__badge">{{ t.templates.templateBadge }}</span>
          <span class="tpl-chooser__name">{{ title }}</span>
          <span class="tpl-chooser__scenario">
            {{ t.templates.scenarios[entry.scenario as 'starter'] ?? entry.scenario }}
          </span>
          <span class="tpl-chooser__action">{{ t.templates.useTemplate }}</span>
        </button>

        <button
          type="button"
          class="tpl-chooser__card tpl-chooser__card--blank"
          @click="emit('choose', 'blank')"
        >
          <span class="tpl-chooser__name">{{ t.templates.blankTitle }}</span>
          <span class="tpl-chooser__scenario">{{ t.templates.blankDescription }}</span>
          <span class="tpl-chooser__action">{{ t.templates.useBlank }}</span>
        </button>
      </div>

      <button type="button" class="tpl-chooser__skip" @click="emit('skip')">
        {{ t.templates.skip }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.tpl-chooser {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 完全遮蔽底层编辑器文字（此前 92% 半透明：英文长引导语透出，
     与弹层内容视觉交织成"文字越过组件"；中文文字短未暴露） */
  background: rgb(245 247 250 / 99%);
  backdrop-filter: blur(6px);
  padding: 24px;
}

.tpl-chooser__panel {
  width: min(560px, 100%);
  background: #fff;
  border: 1px solid #dfe4ec;
  border-radius: 12px;
  box-shadow: 0 12px 36px rgb(31 45 61 / 12%);
  padding: 22px 22px 16px;
}

.tpl-chooser__title {
  margin: 0 0 4px;
  font-size: 17px;
  font-weight: 700;
  color: #1f2d3d;
}

.tpl-chooser__subtitle {
  margin: 0 0 14px;
  font-size: 13px;
  color: #5a6a7a;
}

.tpl-chooser__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 10px;
}

.tpl-chooser__card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  text-align: left;
  border: 1px solid #dfe4ec;
  border-radius: 10px;
  background: #fafbfd;
  padding: 14px;
  cursor: pointer;
  transition:
    border-color 120ms ease-out,
    background-color 120ms ease-out;
}

.tpl-chooser__card:hover,
.tpl-chooser__card:focus-visible {
  border-color: #3563e9;
  background: #f0f4ff;
}

.tpl-chooser__badge {
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #3563e9;
  background: #e8eeff;
  border-radius: 4px;
  padding: 2px 6px;
}

.tpl-chooser__name {
  font-size: 14px;
  font-weight: 600;
  color: #1f2d3d;
}

.tpl-chooser__scenario {
  font-size: 12px;
  color: #5a6a7a;
  line-height: 1.5;
}

.tpl-chooser__action {
  margin-top: auto;
  font-size: 12.5px;
  font-weight: 600;
  color: #3563e9;
}

.tpl-chooser__card--blank {
  border-style: dashed;
}

.tpl-chooser__skip {
  margin-top: 12px;
  border: none;
  background: none;
  font-size: 12.5px;
  color: #8a95a5;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

@media (max-width: 640px) {
  .tpl-chooser {
    padding: 12px;
    align-items: flex-start;
    overflow-y: auto;
  }
}
</style>
