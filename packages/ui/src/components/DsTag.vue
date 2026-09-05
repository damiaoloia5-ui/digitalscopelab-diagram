<script setup lang="ts">
import { computed } from 'vue'

type TagTone = 'neutral' | 'info' | 'success' | 'warning'

const props = withDefaults(
  defineProps<{
    tone?: TagTone
    /** 是否显示状态圆点 */
    dot?: boolean
  }>(),
  {
    tone: 'neutral',
    dot: false,
  },
)

const toneClass = computed(() => `ds-tag--${props.tone}`)
</script>

<template>
  <span class="ds-tag" :class="toneClass">
    <span v-if="dot" class="ds-tag__dot" aria-hidden="true"></span>
    <slot />
  </span>
</template>

<style scoped>
.ds-tag {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 550;
  line-height: 1.5;
  letter-spacing: 0.01em;
}

.ds-tag__dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background-color: currentColor;
}

.ds-tag--neutral {
  background-color: var(--ds-color-canvas);
  color: var(--ds-color-text-secondary);
  border: 1px solid var(--ds-color-line);
}

.ds-tag--info {
  background-color: var(--ds-color-primary-soft);
  color: var(--ds-color-primary-strong);
}

.ds-tag--success {
  background-color: var(--ds-color-teal-soft);
  color: var(--ds-color-teal);
}

.ds-tag--warning {
  background-color: var(--ds-color-amber-soft);
  color: var(--ds-color-amber);
}
</style>
