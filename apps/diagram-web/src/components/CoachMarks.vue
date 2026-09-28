<script setup lang="ts">
/**
 * DIAGRAM-ONBOARDING-01：首次使用引导（coach marks）。
 * 3 步卡片（拖动/重新排版/导出保存），固定于画布底部居中；下一步/完成/跳过；
 * 完成或跳过写 localStorage（全局一次），不打断后续访问。
 */
import { computed, ref } from 'vue'

import { useI18n } from '@/locales'
import { interpolate } from '@/sql/parse-issue-format'
import { COACH_DONE_KEY } from '@/config/templates'

const emit = defineEmits<{ done: [] }>()

const { t } = useI18n()
const step = ref(0)

const steps = computed(() => t.value.onboarding.steps)
const total = computed(() => steps.value.length)
const isLast = computed(() => step.value >= total.value - 1)
const heading = computed(() =>
  interpolate(t.value.onboarding.coachTitle, { step: step.value + 1, total: total.value }),
)

function finish(): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(COACH_DONE_KEY, '1')
  emit('done')
}

function next(): void {
  if (isLast.value) {
    finish()
    return
  }
  step.value += 1
}
</script>

<template>
  <div v-if="step < total" class="coach" role="dialog" :aria-label="heading">
    <div class="coach__card">
      <p class="coach__counter">{{ heading }}</p>
      <h3 class="coach__title">{{ steps[step]!.title }}</h3>
      <p class="coach__body">{{ steps[step]!.body }}</p>
      <div class="coach__actions">
        <button type="button" class="coach__skip" @click="finish">
          {{ t.onboarding.skip }}
        </button>
        <button type="button" class="coach__next" @click="next">
          {{ isLast ? t.onboarding.done : t.onboarding.next }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.coach {
  position: fixed;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 55;
}

.coach__card {
  width: min(420px, calc(100vw - 32px));
  background: #1f2d3d;
  color: #f4f7fb;
  border-radius: 10px;
  box-shadow: 0 10px 30px rgb(15 23 36 / 35%);
  padding: 14px 16px;
}

.coach__counter {
  margin: 0 0 2px;
  font-size: 11px;
  letter-spacing: 0.05em;
  color: #9fb1c7;
}

.coach__title {
  margin: 0 0 4px;
  font-size: 14.5px;
  font-weight: 700;
}

.coach__body {
  margin: 0 0 10px;
  font-size: 12.5px;
  line-height: 1.6;
  color: #cfd9e6;
}

.coach__actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.coach__skip {
  border: none;
  background: none;
  color: #9fb1c7;
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.coach__next {
  border: none;
  border-radius: 6px;
  background: #4c7dff;
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  padding: 7px 16px;
  cursor: pointer;
}

.coach__next:hover {
  background: #3563e9;
}
</style>
