<script setup lang="ts">
import { DsNotFound } from '@digitalscopelab/ui'

import PublicLayout from '@/layouts/PublicLayout.vue'
import { useI18n } from '@/locales'

const { t } = useI18n()
</script>

<template>
  <PublicLayout>
    <DsNotFound
      :title="t.notFound.heading"
      :description="t.notFound.description"
      link-to="/"
      :link-text="t.notFound.link"
    />
  </PublicLayout>
</template>
