<script setup lang="ts">
import { DsNotFound } from '@digitalscopelab/ui'

import AdminLayout from '@/layouts/AdminLayout.vue'
</script>

<template>
  <AdminLayout>
    <template #heading>页面未找到</template>
    <DsNotFound
      title="页面未找到"
      description="该管理页面不存在，或属于尚未交付的后续阶段。"
      link-to="/"
      link-text="回到概览"
    />
  </AdminLayout>
</template>
