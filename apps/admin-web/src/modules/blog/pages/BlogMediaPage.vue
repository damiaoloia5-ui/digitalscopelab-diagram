<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

import { ApiClientError } from '@digitalscopelab/api-client'

import type { BlogMediaItem } from '@/api/blog'
import { deleteBlogMedia, listBlogMedia, updateBlogMedia, uploadBlogMedia } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'
import AdminLayout from '@/layouts/AdminLayout.vue'

import '../styles/authoring.css'

import { useBlogCommands } from '../composables/useBlogCommands'

/**
 * Media Library（Blog Authoring v1 Phase G）：
 * 160px 网格 + 搜索/类型过滤/引用排序/分页；整页拖放上传（队列进度 +
 * 压缩前后大小 + duplicate 提示）；右滑 480px 详情 Sheet（alt/caption 编辑、
 * 复制 URL/Markdown、引用守卫删除）。视觉层复用 authoring.css。
 */

const PAGE_SIZE = 24

useBlogCommands()

const items = ref<BlogMediaItem[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadError = ref<string | null>(null)

const query = ref('')
const typeFilter = ref<'' | 'image' | 'gif'>('')
const sortByRefs = ref(false)

let searchTimer: ReturnType<typeof setTimeout> | null = null
let searchSequence = 0

const pages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

/** 引用排序为当前页内排序（服务端契约仅支持 createdAt desc，见已知限制） */
const displayItems = computed(() => {
  if (!sortByRefs.value) return items.value
  return [...items.value].sort((a, b) => b.refCount - a.refCount)
})

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  const current = ++searchSequence
  try {
    const data = await listBlogMedia({
      page: page.value,
      pageSize: PAGE_SIZE,
      ...(query.value.trim().length > 0 ? { q: query.value.trim() } : {}),
      ...(typeFilter.value !== '' ? { type: typeFilter.value } : {}),
    })
    if (current !== searchSequence) return
    items.value = data.items
    total.value = data.total
  } catch (thrown) {
    if (current !== searchSequence) return
    loadError.value = thrown instanceof ApiClientError ? thrown.message : '加载失败'
  } finally {
    if (current === searchSequence) loading.value = false
  }
}

watch([query, typeFilter], () => {
  if (searchTimer !== null) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    page.value = 1
    void load()
  }, 300)
})

watch(page, () => void load())

onMounted(() => void load())

/* ---------------- 上传队列 ---------------- */

interface UploadEntry {
  id: number
  fileName: string
  rawSize: number
  progress: number
  status: 'uploading' | 'done' | 'error'
  storedSize: number | null
  duplicate: boolean
  width: number | null
  height: number | null
  error: string | null
}

const uploads = ref<UploadEntry[]>([])
const dragActive = ref(false)
let uploadSeq = 0
let dragCounter = 0

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(2)} MB`
}

async function uploadFiles(files: File[]): Promise<void> {
  const images = files.filter(
    (file) => file.type.startsWith('image/') && file.type !== 'image/svg+xml',
  )
  if (images.length === 0) {
    loadError.value = '未识别到可上传图片（SVG 被拒绝，仅支持 png/jpg/jpeg/gif/webp/avif）'
    return
  }
  loadError.value = null

  for (const file of images) {
    const entry: UploadEntry = {
      id: ++uploadSeq,
      fileName: file.name,
      rawSize: file.size,
      progress: 0,
      status: 'uploading',
      storedSize: null,
      duplicate: false,
      width: null,
      height: null,
      error: null,
    }
    uploads.value.unshift(entry)
    void uploadBlogMedia(file, {
      onProgress: (fraction) => {
        entry.progress = Math.min(0.99, fraction)
      },
    })
      .then((result) => {
        entry.status = 'done'
        entry.progress = 1
        entry.storedSize = result.size
        entry.duplicate = result.duplicate
        entry.width = result.width
        entry.height = result.height
        void refreshAfterUpload()
      })
      .catch((thrown: unknown) => {
        entry.status = 'error'
        entry.error = thrown instanceof ApiClientError ? thrown.message : '上传失败'
      })
  }
}

async function refreshAfterUpload(): Promise<void> {
  if (page.value === 1) await load()
  else page.value = 1
}

const uploadingCount = computed(() => uploads.value.filter((e) => e.status === 'uploading').length)

watch(
  () => uploadingCount.value,
  (now, before) => {
    if (before > 0 && now === 0) {
      // 队列跑完 8s 后自动清空结果
      setTimeout(() => {
        if (uploadingCount.value === 0) uploads.value = []
      }, 8000)
    }
  },
)

/* ---------------- 整页拖放 ---------------- */

function isFileDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

function onWindowDragEnter(event: DragEvent): void {
  if (!isFileDrag(event)) return
  dragCounter += 1
  dragActive.value = true
}

function onWindowDragOver(event: DragEvent): void {
  if (!isFileDrag(event)) return
  event.preventDefault()
}

function onWindowDragLeave(): void {
  dragCounter = Math.max(0, dragCounter - 1)
  if (dragCounter === 0) dragActive.value = false
}

function onWindowDrop(event: DragEvent): void {
  if (!isFileDrag(event)) return
  event.preventDefault()
  dragCounter = 0
  dragActive.value = false
  void uploadFiles([...(event.dataTransfer?.files ?? [])])
}

const fileInput = ref<HTMLInputElement | null>(null)

function pickFiles(): void {
  fileInput.value?.click()
}

function onInputChange(event: Event): void {
  const input = event.target as HTMLInputElement
  void uploadFiles([...(input.files ?? [])])
  input.value = ''
}

onMounted(() => {
  window.addEventListener('dragenter', onWindowDragEnter)
  window.addEventListener('dragover', onWindowDragOver)
  window.addEventListener('dragleave', onWindowDragLeave)
  window.addEventListener('drop', onWindowDrop)
})

onBeforeUnmount(() => {
  window.removeEventListener('dragenter', onWindowDragEnter)
  window.removeEventListener('dragover', onWindowDragOver)
  window.removeEventListener('dragleave', onWindowDragLeave)
  window.removeEventListener('drop', onWindowDrop)
})

/* ---------------- 详情 Sheet ---------------- */

const sheet = reactive({
  open: false,
  item: null as BlogMediaItem | null,
  alt: '',
  caption: '',
  saving: false,
  savedAt: null as number | null,
  saveError: null as string | null,
})

function openSheet(item: BlogMediaItem): void {
  sheet.open = true
  sheet.item = item
  sheet.alt = item.alt ?? ''
  sheet.caption = item.caption ?? ''
  sheet.saving = false
  sheet.savedAt = null
  sheet.saveError = null
}

watch(
  () => [sheet.alt, sheet.caption],
  () => {
    sheet.savedAt = null
    sheet.saveError = null
  },
)

async function saveMeta(): Promise<void> {
  if (sheet.item === null) return
  sheet.saving = true
  sheet.saveError = null
  try {
    const updated = await updateBlogMedia(sheet.item.id, {
      alt: sheet.alt.trim().length > 0 ? sheet.alt.trim() : null,
      caption: sheet.caption.trim().length > 0 ? sheet.caption.trim() : null,
    })
    sheet.item = updated
    const index = items.value.findIndex((entry) => entry.id === updated.id)
    if (index >= 0) items.value.splice(index, 1, updated)
    sheet.savedAt = Date.now()
  } catch (thrown) {
    sheet.saveError = thrown instanceof ApiClientError ? thrown.message : '保存失败'
  } finally {
    sheet.saving = false
  }
}

/* ---------------- 复制 / 删除 ---------------- */

const copied = ref<string | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | null = null

async function copyText(text: string, tag: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = tag
    if (copiedTimer !== null) clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => {
      copied.value = null
    }, 1800)
  } catch {
    loadError.value = '复制失败（浏览器未授权剪贴板）'
  }
}

function markdownOfItem(item: BlogMediaItem): string {
  return `![${item.alt ?? item.fileName}](${item.url})`
}

const deleteConfirm = reactive({
  open: false,
  busy: false,
  error: null as string | null,
})

function askDelete(): void {
  if (sheet.item === null) return
  deleteConfirm.open = true
  deleteConfirm.error = null
}

async function confirmDelete(): Promise<void> {
  if (sheet.item === null) return
  deleteConfirm.busy = true
  deleteConfirm.error = null
  try {
    await deleteBlogMedia(sheet.item.id)
    deleteConfirm.open = false
    sheet.open = false
    sheet.item = null
    if (items.value.length === 1 && page.value > 1) page.value -= 1
    else await load()
  } catch (thrown) {
    if (thrown instanceof ApiClientError && thrown.status === 409) {
      const details = thrown.details as { refCount?: number } | undefined
      deleteConfirm.error =
        details?.refCount !== undefined
          ? `仍有 ${details.refCount} 篇文章引用该媒体，无法删除`
          : thrown.message
    } else {
      deleteConfirm.error = thrown instanceof ApiClientError ? thrown.message : '删除失败'
    }
  } finally {
    deleteConfirm.busy = false
  }
}

function onSheetKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && sheet.open && !deleteConfirm.open) {
    sheet.open = false
  }
}

onMounted(() => window.addEventListener('keydown', onSheetKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onSheetKeydown)
  if (copiedTimer !== null) clearTimeout(copiedTimer)
})

/* ---------------- 命令面板 ---------------- */

registerCommands('blog-media-page', [
  {
    id: 'media-refresh',
    label: '刷新媒体库',
    group: '媒体库',
    keywords: 'refresh media reload',
    run: () => void load(),
  },
  {
    id: 'media-upload',
    label: '上传图片',
    group: '媒体库',
    keywords: 'upload image 上传',
    run: () => pickFiles(),
  },
])
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 媒体库</template>

    <div class="authoring">
      <div class="au-page au-page--wide">
        <!-- 顶部：搜索 + 过滤 + 排序 + 上传 -->
        <div class="au-head">
          <div>
            <h2 class="au-head__title">媒体库</h2>
            <p class="au-head__sub">
              {{ total.toLocaleString() }} 个文件 · png/jpg/jpeg/gif/webp/avif · 单文件 ≤ 8MB
            </p>
          </div>
          <div style="display: flex; gap: 8px">
            <button type="button" class="au-mini-btn" @click="sortByRefs = !sortByRefs">
              {{ sortByRefs ? '按引用数 ↓' : '按时间 ↓' }}
            </button>
            <button type="button" class="au-mini-btn au-mini-btn--primary" @click="pickFiles">
              上传图片
            </button>
          </div>
        </div>

        <div class="mdm-toolbar">
          <input
            v-model="query"
            class="mdm-search"
            type="search"
            placeholder="搜索文件名 / alt…"
            maxlength="80"
          />
          <div class="mdm-types" role="group" aria-label="类型过滤">
            <button
              v-for="entry in [
                { key: '', label: '全部' },
                { key: 'image', label: '图片' },
                { key: 'gif', label: 'GIF' },
              ]"
              :key="entry.key"
              type="button"
              class="mdm-types__btn"
              :class="{ 'mdm-types__btn--active': typeFilter === entry.key }"
              @click="typeFilter = entry.key as '' | 'image' | 'gif'"
            >
              {{ entry.label }}
            </button>
          </div>
          <span v-if="sortByRefs" class="au-meta" title="服务端契约按时间分页，引用排序作用于当前页"
            >（引用排序作用于当前页）</span
          >
        </div>

        <p v-if="loadError !== null" class="pe-error" role="alert">{{ loadError }}</p>
        <div v-if="loading && items.length === 0" class="mdm-empty">加载中…</div>

        <!-- 空态 -->
        <div v-else-if="items.length === 0" class="mdm-empty mdm-empty--hero">
          <p class="mdm-empty__title">还没有媒体</p>
          <p class="mdm-empty__sub">拖一张图到页面任意位置，或点「上传图片」开始。</p>
          <p class="mdm-empty__sub">编辑器里粘贴/拖入图片也会自动进入这里。</p>
        </div>

        <!-- 网格 -->
        <div v-else class="mdm-grid">
          <button
            v-for="item in displayItems"
            :key="item.id"
            type="button"
            class="mdm-card"
            @click="openSheet(item)"
          >
            <span class="mdm-card__thumb">
              <img :src="item.url" :alt="item.alt ?? item.fileName" loading="lazy" />
              <span v-if="item.refCount > 0" class="mdm-card__ref" title="被引用文章数"
                >{{ item.refCount }} 引用</span
              >
            </span>
            <span class="mdm-card__meta">
              <span class="mdm-card__name" :title="item.fileName">{{ item.fileName }}</span>
              <span class="au-meta">
                {{ formatBytes(item.size)
                }}<template v-if="item.width !== null && item.height !== null">
                  · {{ item.width }}×{{ item.height }}</template
                >
              </span>
            </span>
          </button>
        </div>

        <!-- 分页 -->
        <div v-if="pages > 1" class="mdm-pager">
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
        </div>

        <!-- 上传队列 -->
        <section v-if="uploads.length > 0" class="au-section">
          <p class="au-section-label">upload queue</p>
          <div
            v-for="entry in uploads"
            :key="entry.id"
            class="mdm-upload"
            :class="`mdm-upload--${entry.status}`"
          >
            <span class="mdm-upload__name" :title="entry.fileName">{{ entry.fileName }}</span>
            <span v-if="entry.status === 'uploading'" class="mdm-upload__bar">
              <span class="mdm-upload__fill" :style="{ width: `${entry.progress * 100}%` }"></span>
            </span>
            <span v-if="entry.status === 'uploading'" class="au-meta">
              {{ Math.round(entry.progress * 100) }}%
            </span>
            <span v-else-if="entry.status === 'done'" class="au-meta">
              {{ formatBytes(entry.rawSize) }} →
              {{ formatBytes(entry.storedSize ?? entry.rawSize) }}
              <template v-if="entry.width !== null && entry.height !== null">
                · {{ entry.width }}×{{ entry.height }}</template
              >
            </span>
            <span v-if="entry.status === 'done' && entry.duplicate" class="mdm-upload__warn">
              内容重复（hash 已存在，已另存一条记录）
            </span>
            <span v-else-if="entry.status === 'error'" class="mdm-upload__error">
              {{ entry.error }}
            </span>
          </div>
        </section>
      </div>
    </div>

    <!-- 整页拖放高亮 -->
    <div v-if="dragActive" class="mdm-dropzone" aria-hidden="true">
      <p class="mdm-dropzone__text">松开以上传图片</p>
    </div>

    <input
      ref="fileInput"
      type="file"
      accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
      multiple
      hidden
      @change="onInputChange"
    />

    <!-- 详情 Sheet（右滑 480px） -->
    <div
      v-if="sheet.open"
      class="mdm-sheet-mask"
      @click="sheet.open = false"
      @keydown.esc="sheet.open = false"
    ></div>
    <aside v-if="sheet.open && sheet.item !== null" class="mdm-sheet" aria-label="媒体详情">
      <header class="mdm-sheet__head">
        <span class="au-section-label">media detail</span>
        <button type="button" class="au-mini-btn" @click="sheet.open = false">关闭</button>
      </header>

      <div class="mdm-sheet__preview">
        <img :src="sheet.item.url" :alt="sheet.item.alt ?? sheet.item.fileName" />
      </div>

      <dl class="mdm-sheet__facts">
        <div class="mdm-sheet__fact">
          <dt>文件</dt>
          <dd :title="sheet.item.fileName">{{ sheet.item.fileName }}</dd>
        </div>
        <div class="mdm-sheet__fact">
          <dt>规格</dt>
          <dd>
            {{ sheet.item.mimeType }} · {{ formatBytes(sheet.item.size) }}
            <template v-if="sheet.item.width !== null && sheet.item.height !== null">
              · {{ sheet.item.width }}×{{ sheet.item.height }}</template
            >
          </dd>
        </div>
        <div class="mdm-sheet__fact">
          <dt>引用</dt>
          <dd>
            <span
              class="au-dot"
              :class="sheet.item.refCount > 0 ? 'au-dot--published' : 'au-dot--archived'"
            ></span>
            {{ sheet.item.refCount > 0 ? `${sheet.item.refCount} 篇文章` : '未被引用' }}
          </dd>
        </div>
        <div class="mdm-sheet__fact">
          <dt>上传</dt>
          <dd>{{ new Date(sheet.item.createdAt).toLocaleString('zh-CN') }}</dd>
        </div>
      </dl>

      <label class="mdm-sheet__field">
        <span class="mdm-sheet__label">alt（无障碍/SEO）</span>
        <input v-model="sheet.alt" type="text" maxlength="200" placeholder="图片替代文本" />
      </label>
      <label class="mdm-sheet__field">
        <span class="mdm-sheet__label">caption（题注）</span>
        <input v-model="sheet.caption" type="text" maxlength="500" placeholder="图片题注" />
      </label>

      <div class="mdm-sheet__save">
        <button
          type="button"
          class="au-mini-btn au-mini-btn--primary"
          :disabled="sheet.saving"
          @click="saveMeta"
        >
          {{ sheet.saving ? '保存中…' : '保存元信息' }}
        </button>
        <span v-if="sheet.savedAt !== null" class="mdm-sheet__ok">已保存</span>
        <span v-else-if="sheet.saveError !== null" class="mdm-upload__error">{{
          sheet.saveError
        }}</span>
      </div>

      <div class="mdm-sheet__actions">
        <button type="button" class="au-mini-btn" @click="copyText(sheet.item.url, 'url')">
          {{ copied === 'url' ? '已复制' : '复制 URL' }}
        </button>
        <button
          type="button"
          class="au-mini-btn"
          @click="copyText(markdownOfItem(sheet.item), 'md')"
        >
          {{ copied === 'md' ? '已复制' : '复制 Markdown' }}
        </button>
        <button
          type="button"
          class="au-mini-btn"
          :class="{ 'mdm-sheet__delete-guard': sheet.item.refCount > 0 }"
          @click="askDelete"
        >
          删除
        </button>
      </div>
      <p v-if="sheet.item.refCount > 0" class="mdm-sheet__hint">
        该媒体被 {{ sheet.item.refCount }} 篇文章引用，删除需先解除引用。
      </p>
    </aside>

    <!-- 删除确认 -->
    <div v-if="deleteConfirm.open" class="mdm-sheet-mask" @click="deleteConfirm.open = false"></div>
    <div v-if="deleteConfirm.open" class="mdm-confirm" role="dialog" aria-modal="true">
      <p class="mdm-confirm__title">删除「{{ sheet.item?.fileName }}」？</p>
      <p class="mdm-confirm__text">
        <template v-if="(sheet.item?.refCount ?? 0) > 0">
          <span class="mdm-upload__error"
            >该媒体仍被 {{ sheet.item?.refCount }} 篇文章引用，删除将被服务端拒绝（409）。</span
          >
        </template>
        <template v-else>删除后文件立即从媒体库移除，不可恢复。</template>
      </p>
      <p v-if="deleteConfirm.error !== null" class="mdm-upload__error" role="alert">
        {{ deleteConfirm.error }}
      </p>
      <div class="mdm-confirm__actions">
        <button type="button" class="au-mini-btn" @click="deleteConfirm.open = false">取消</button>
        <button
          type="button"
          class="au-mini-btn"
          style="border-color: var(--au-error); color: var(--au-error)"
          :disabled="deleteConfirm.busy"
          @click="confirmDelete"
        >
          {{ deleteConfirm.busy ? '删除中…' : '确认删除' }}
        </button>
      </div>
    </div>
  </AdminLayout>
</template>
