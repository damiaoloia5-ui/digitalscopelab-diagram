<script setup lang="ts">
import { DsNotFound } from '@digitalscopelab/ui'

import DiagramLayout from '@/layouts/DiagramLayout.vue'
</script>

<template>
  <DiagramLayout>
    <DsNotFound
      title="页面未找到"
      description="这个页面还不存在——也许它正在 diagram-core 里被构建。"
      link-to="/"
      link-text="回到 Diagram 入口"
    />
  </DiagramLayout>
</template>
