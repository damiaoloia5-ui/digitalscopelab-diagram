<script setup lang="ts">
import { DsNotFound } from '@digitalscopelab/ui'

import DiagramLayout from '@/layouts/DiagramLayout.vue'
import { useI18n } from '@/locales'

const { t } = useI18n()
</script>

<template>
  <DiagramLayout>
    <DsNotFound
      :title="t.notFound.heading"
      :description="t.notFound.description"
      link-to="/"
      :link-text="t.notFound.link"
    />
  </DiagramLayout>
</template>
