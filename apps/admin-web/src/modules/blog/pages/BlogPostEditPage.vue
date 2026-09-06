<script setup lang="ts">
import { useRoute } from 'vue-router'

import AdminLayout from '@/layouts/AdminLayout.vue'

import PostEditor from '../components/PostEditor.vue'

/** 写作编辑器宿主页（/blog/posts/:id）：hideShell 全屏变体，PostEditor 自带外壳 */

const route = useRoute()
const postId = String(route.params.id)
</script>

<template>
  <AdminLayout>
    <PostEditor :post-id="postId" />
  </AdminLayout>
</template>
