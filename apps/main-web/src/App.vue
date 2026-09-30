<script setup lang="ts">
import { DsRouteProgress } from '@digitalscopelab/ui'
</script>

<template>
  <DsRouteProgress />
  <RouterView v-slot="{ Component }">
    <Transition name="page" mode="out-in">
      <component :is="Component" />
    </Transition>
  </RouterView>
</template>
