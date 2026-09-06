<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'

import type { BlogMediaItem } from '@/api/blog'
import { listBlogMedia, uploadBlogMedia } from '@/api/blog'

/**
 * 媒体选择器（Phase G：编辑器「插入图片」入口）：
 * 网格 + 搜索 + 引用现有 / 上传新图；选中后 emit selected(BlogMediaItem)，
 * 由调用方按编辑模式转换为 markdown 或图片节点。
 */

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; selected: [item: BlogMediaItem] }>()

const PAGE_SIZE = 18

const items = ref<BlogMediaItem[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const errorMessage = ref<string | null>(null)
const query = ref('')

const pages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

async function load(): Promise<void> {
  loading.value = true
  errorMessage.value = null
  try {
    const data = await listBlogMedia({
      page: page.value,
      pageSize: PAGE_SIZE,
      ...(query.value.trim().length > 0 ? { q: query.value.trim() } : {}),
    })
    items.value = data.items
    total.value = data.total
  } catch (thrown) {
    errorMessage.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    loading.value = false
  }
}

let searchTimer: ReturnType<typeof setTimeout> | null = null
watch(query, () => {
  if (searchTimer !== null) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    void load()
  }, 300)
})
watch(page, () => void load())
watch(
  () => props.open,
  (open) => {
    if (open) {
      page.value = 1
      query.value = ''
      void load()
    }
  },
)
onBeforeUnmount(() => {
  if (searchTimer !== null) clearTimeout(searchTimer)
})

/* ---------------- 上传新图 ---------------- */

const uploading = ref(false)
const uploadError = ref<string | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

function pickFiles(): void {
  fileInput.value?.click()
}

async function onInputChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (files.length === 0) return
  uploading.value = true
  uploadError.value = null
  try {
    let last: BlogMediaItem | null = null
    for (const file of files) {
      last = await uploadBlogMedia(file)
    }
    await load()
    if (last !== null) emit('selected', last)
  } catch (thrown) {
    uploadError.value = thrown instanceof ApiClientError ? thrown.message : '上传失败'
  } finally {
    uploading.value = false
  }
}

/* ---------------- Esc 关闭 ---------------- */

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.open) emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

function pick(item: BlogMediaItem): void {
  emit('selected', item)
  emit('close')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="mpk-mask" @click="emit('close')"></div>
    <div v-if="open" class="mpk" role="dialog" aria-modal="true" aria-label="插入图片">
      <header class="mpk__head">
        <span class="au-section-label">insert image</span>
        <div style="display: flex; gap: 8px">
          <button
            type="button"
            class="au-mini-btn au-mini-btn--primary"
            :disabled="uploading"
            @click="pickFiles"
          >
            {{ uploading ? '上传中…' : '上传新图' }}
          </button>
          <button type="button" class="au-mini-btn" @click="emit('close')">关闭</button>
        </div>
      </header>

      <input
        v-model="query"
        class="mpk__search"
        type="search"
        placeholder="搜索文件名 / alt…"
        maxlength="80"
      />

      <p v-if="errorMessage !== null" class="pe-error">{{ errorMessage }}</p>
      <p v-else-if="uploadError !== null" class="pe-error">{{ uploadError }}</p>
      <p v-if="loading && items.length === 0" class="ins-hint">加载中…</p>
      <p v-else-if="items.length === 0" class="ins-hint">
        媒体库为空 —— 上传新图，或直接在编辑器里粘贴/拖入图片。
      </p>

      <div v-else class="mpk__grid">
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="mpk__card"
          :title="`${item.fileName}（${item.refCount} 引用）`"
          @click="pick(item)"
        >
          <span class="mpk__thumb">
            <img :src="item.url" :alt="item.alt ?? item.fileName" loading="lazy" />
          </span>
          <span class="mpk__name">{{ item.alt || item.fileName }}</span>
        </button>
      </div>

      <footer v-if="pages > 1" class="mpk__foot">
        <button
          type="button"
          class="au-mini-btn"
          :disabled="page <= 1 || loading"
          @click="page -= 1"
        >
          上一页
        </button>
        <span class="au-meta">{{ page }} / {{ pages }}</span>
        <button
          type="button"
          class="au-mini-btn"
          :disabled="page >= pages || loading"
          @click="page += 1"
        >
          下一页
        </button>
      </footer>

      <input
        ref="fileInput"
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
        multiple
        hidden
        @change="onInputChange"
      />
    </div>
  </Teleport>
</template>
