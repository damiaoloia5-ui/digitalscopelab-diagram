<script setup lang="ts">
withDefaults(
  defineProps<{
    /** 是否启用悬停上浮效果（用于可点击或强调的卡片） */
    interactive?: boolean
    /** 是否取消默认内边距（默认 20px） */
    padded?: boolean
  }>(),
  {
    interactive: false,
    padded: true,
  },
)
</script>

<template>
  <div class="ds-card" :class="{ 'ds-card--interactive': interactive, 'ds-card--flush': !padded }">
    <slot />
  </div>
</template>

<style scoped>
.ds-card {
  background-color: var(--ds-color-surface);
  border: 1px solid var(--ds-color-line);
  border-radius: var(--ds-radius-lg);
  box-shadow: var(--ds-shadow-sm);
  padding: 20px;
}

.ds-card--flush {
  padding: 0;
}

.ds-card--interactive {
  transition:
    transform 0.18s ease,
    box-shadow 0.18s ease,
    border-color 0.18s ease;
}

.ds-card--interactive:hover {
  transform: translateY(-2px);
  box-shadow: var(--ds-shadow-md);
  border-color: color-mix(in srgb, var(--ds-color-primary) 24%, var(--ds-color-line));
}
</style>
