<script setup lang="ts">
import { DsNotFound } from '@digitalscopelab/ui'

import PublicLayout from '@/layouts/PublicLayout.vue'
</script>

<template>
  <PublicLayout>
    <DsNotFound
      title="页面未找到"
      description="你访问的页面不存在，或者它已经在某个迭代中被移动了。"
      link-to="/"
      link-text="回到首页"
    />
  </PublicLayout>
</template>
