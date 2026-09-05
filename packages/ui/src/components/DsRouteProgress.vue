<script setup lang="ts">
import { computed } from 'vue'

import { useRouteProgress } from '../composables/useRouteProgress'

const progress = useRouteProgress()

const rootStyle = computed(() => ({
  width: `${progress.value}%`,
  opacity: progress.value > 0 ? 1 : 0,
}))
</script>

<template>
  <div class="ds-route-progress" :style="rootStyle" aria-hidden="true"></div>
</template>

<style scoped>
.ds-route-progress {
  position: fixed;
  top: 0;
  left: 0;
  height: 2px;
  z-index: 1200;
  background: linear-gradient(90deg, var(--ds-color-primary), #2fb3a0);
  border-top-right-radius: 2px;
  border-bottom-right-radius: 2px;
  pointer-events: none;
  transition:
    width 0.2s ease,
    opacity 0.3s ease;
}
</style>
