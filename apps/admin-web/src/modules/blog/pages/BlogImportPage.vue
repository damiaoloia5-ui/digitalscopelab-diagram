<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiClientError } from '@digitalscopelab/api-client'

import type { BlogPostKind } from '@digitalscopelab/types'

import type { WorkBook, WorkSheet } from 'xlsx'

import { createBlogPost, importBlogPostFromUrl, uploadBlogMedia } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'
import AdminLayout from '@/layouts/AdminLayout.vue'

import {
  buildImportStats,
  detectScannedPdf,
  htmlToMarkdown,
  parseMarkdownFrontmatter,
  PDF_MAX_PAGES,
  previewMatrix,
  rebuildPdfMarkdown,
  worksheetToMarkdown,
  type FrontmatterFields,
  type ImportStats,
  type PdfPageText,
} from '../authoring/import-parsers'
import { useBlogCommands } from '../composables/useBlogCommands'
import '../styles/authoring.css'

/**
 * Import Center（Blog Authoring v1 Phase I）：
 * 统一拖放（md/docx/html/htm/xlsx/xls/pdf/txt）+ URL 导入 →
 * 全客户端解析（重组件 mammoth/xlsx/pdfjs 动态 import 拆 chunk）→
 * Review（统计卡 + 图片转存勾选 + 目标选择）→ 新建文章 / 插入当前编辑器。
 *
 * 诚实边界：PDF 仅提取 text layer，扫描件（无文字层）明确提示无法 OCR。
 */

const router = useRouter()
useBlogCommands()

const ACCEPT = ['.md', '.markdown', '.docx', '.html', '.htm', '.xlsx', '.xls', '.pdf', '.txt']
const SOURCE_LABEL: Record<string, string> = {
  md: 'Markdown',
  docx: 'Word (docx)',
  html: 'HTML',
  xlsx: 'Excel',
  pdf: 'PDF',
  url: 'URL',
  txt: '纯文本',
}

const stage = ref<'idle' | 'parsing' | 'review' | 'confirming'>('idle')
const parseError = ref<string | null>(null)
const sourceName = ref('')

const urlInput = ref('')
const urlBusy = ref(false)

interface ImportImage {
  /** markdown 中出现的 src（data: 或占位 token 或远程 URL） */
  src: string
  alt: string
  kind: 'data' | 'remote'
  /** remote：是否转存到媒体库（默认 true） */
  transfer: boolean
  uploadedUrl: string | null
  status: 'pending' | 'uploading' | 'done' | 'error'
  error: string | null
}

const parsed = reactive({
  source: 'md' as keyof typeof SOURCE_LABEL,
  markdown: '',
  title: '' as string,
  warnings: [] as string[],
  fields: {} as FrontmatterFields,
  images: [] as ImportImage[],
})

const stats = computed<ImportStats>(() => buildImportStats(parsed.markdown))

/* ---------------- 目标选择 ---------------- */

const lastPost = ref<{ id: string; title: string } | null>(null)
const LAST_POST_KEY = 'dsl-import-last-post'
const INSERT_KEY = 'dsl-import-insert'

const target = ref<'new' | 'insert'>('new')
const newKind = ref<BlogPostKind>('ARTICLE')

onMounted(() => {
  try {
    const raw = window.sessionStorage.getItem(LAST_POST_KEY)
    if (raw !== null) lastPost.value = JSON.parse(raw) as { id: string; title: string }
  } catch {
    lastPost.value = null
  }
  registerCommands('blog-import-page', [
    {
      id: 'import-reset',
      label: '重新导入',
      group: '导入',
      keywords: 'import reset reimport',
      run: () => reset(),
    },
  ])
})

function reset(): void {
  stage.value = 'idle'
  parseError.value = null
  parsed.markdown = ''
  parsed.title = ''
  parsed.warnings = []
  parsed.fields = {}
  parsed.images = []
  urlInput.value = ''
}

/* ---------------- 图片提取与替换 ---------------- */

const IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g

function extractImages(markdown: string): { markdown: string; images: ImportImage[] } {
  const images: ImportImage[] = []
  const result = markdown.replace(IMAGE_RE, (match, alt: string, src: string) => {
    if (src.startsWith('data:')) {
      const index = images.length
      images.push({
        src,
        alt,
        kind: 'data',
        transfer: true,
        uploadedUrl: null,
        status: 'pending',
        error: null,
      })
      return `![${alt}](__dsl-import-media-${index}__)`
    }
    if (/^https?:\/\//i.test(src)) {
      const index = images.length
      images.push({
        src,
        alt,
        kind: 'remote',
        transfer: true,
        uploadedUrl: null,
        status: 'pending',
        error: null,
      })
      return match.replace(src, `__dsl-import-media-${index}__`)
    }
    return match
  })
  return { markdown: result, images }
}

async function dataUrlToFile(dataUrl: string): Promise<Blob> {
  const response = await fetch(dataUrl)
  return response.blob()
}

async function remoteUrlToFile(src: string): Promise<Blob> {
  const response = await fetch(src, { mode: 'cors' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.blob()
}

function extensionOf(url: string, mime: string): string {
  const fromUrl = url.split('?')[0]?.split('.').pop()?.toLowerCase() ?? ''
  if (/^(png|jpg|jpeg|gif|webp|avif)$/.test(fromUrl)) return fromUrl
  if (mime.includes('png')) return 'png'
  if (mime.includes('gif')) return 'gif'
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('avif')) return 'avif'
  return 'jpg'
}

async function uploadImages(): Promise<void> {
  for (const image of parsed.images) {
    if (image.kind === 'remote' && !image.transfer) continue
    image.status = 'uploading'
    try {
      const blob =
        image.kind === 'data' ? await dataUrlToFile(image.src) : await remoteUrlToFile(image.src)
      const fileName = `import-${Date.now()}-${parsed.images.indexOf(image)}.${extensionOf(image.src, blob.type)}`
      const result = await uploadBlogMedia(blob, { fileName })
      image.uploadedUrl = result.url
      image.status = 'done'
      if (result.duplicate) {
        parsed.warnings.push(`图片与媒体库已有文件重复（${fileName}），已另存记录`)
      }
    } catch (thrown) {
      image.status = 'error'
      image.error = thrown instanceof ApiClientError ? thrown.message : '转存失败'
      parsed.warnings.push(
        `图片转存失败（${image.alt || image.src.slice(0, 48)}）：${image.error}；已保留原地址`,
      )
    }
  }
}

function resolveFinalMarkdown(): string {
  let markdown = parsed.markdown
  parsed.images.forEach((image, index) => {
    const token = `__dsl-import-media-${index}__`
    if (image.uploadedUrl !== null) {
      markdown = markdown.split(token).join(image.uploadedUrl)
    } else if (image.kind === 'remote') {
      markdown = markdown.split(token).join(image.src)
    } else {
      // data: 上传失败时丢弃内联 base64（超长），保留 alt 文本说明
      markdown = markdown.replace(`![${image.alt}](${token})`, `> [图片导入失败：${image.alt}]`)
    }
  })
  return markdown
}

/* ---------------- 各格式解析 ---------------- */

function applyParsed(input: {
  source: keyof typeof SOURCE_LABEL
  markdown: string
  title: string
  warnings: string[]
  fields?: FrontmatterFields
}): void {
  const { markdown, images } = extractImages(input.markdown)
  parsed.source = input.source
  parsed.markdown = markdown
  parsed.title = input.title
  parsed.warnings = [...input.warnings]
  parsed.fields = input.fields ?? {}
  parsed.images = images
  stage.value = 'review'
  target.value = 'new'
}

async function parseFile(file: File): Promise<void> {
  const extension = (file.name.split('.').pop() ?? '').toLowerCase()
  if (!ACCEPT.includes(`.${extension}`)) {
    parseError.value = `不支持的格式 .${extension}（支持 ${ACCEPT.join(' / ')}）`
    return
  }
  sourceName.value = file.name
  stage.value = 'parsing'
  parseError.value = null

  try {
    switch (extension) {
      case 'md':
      case 'markdown': {
        const text = await file.text()
        const { fields, warnings, content } = parseMarkdownFrontmatter(text)
        const title = fields.title ?? buildImportStats(content).title ?? fileBaseName(file.name)
        applyParsed({ source: 'md', markdown: content, title, warnings, fields })
        return
      }
      case 'txt': {
        const text = await file.text()
        applyParsed({
          source: 'txt',
          markdown: text,
          title: fileBaseName(file.name),
          warnings: [],
        })
        return
      }
      case 'docx': {
        const mammoth = await import('mammoth')
        const arrayBuffer = await file.arrayBuffer()
        const result = await mammoth.convertToHtml(
          { arrayBuffer },
          {
            styleMap: [
              "p[style-name='Title'] => h1:fresh",
              "p[style-name='Subtitle'] => h2:fresh",
              "p[style-name='Heading 1'] => h1:fresh",
              "p[style-name='Heading 2'] => h2:fresh",
              "p[style-name='Heading 3'] => h3:fresh",
              "p[style-name='Quote'] => blockquote:fresh",
              "r[style-name='Strong'] => strong",
            ],
          },
        )
        const converted = htmlToMarkdown(result.value)
        const statsNow = buildImportStats(converted.markdown)
        applyParsed({
          source: 'docx',
          markdown: converted.markdown,
          title: statsNow.title ?? fileBaseName(file.name),
          warnings: [...converted.warnings, ...result.messages.map((m) => `DOCX：${m.message}`)],
        })
        return
      }
      case 'html':
      case 'htm': {
        const text = await file.text()
        const converted = htmlToMarkdown(text)
        const statsNow = buildImportStats(converted.markdown)
        const titleFromTag = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? ''
        applyParsed({
          source: 'html',
          markdown: converted.markdown,
          title: titleFromTag || statsNow.title || fileBaseName(file.name),
          warnings: [...converted.warnings, '远程图片默认勾选转存到媒体库，可按需保留原 URL'],
        })
        return
      }
      case 'xlsx':
      case 'xls': {
        const XLSX = await import('xlsx')
        const arrayBuffer = await file.arrayBuffer()
        const workbook: WorkBook = XLSX.read(arrayBuffer, { type: 'array' })
        openSheetPicker(workbook, file.name)
        return
      }
      case 'pdf': {
        const pdfjs = await import('pdfjs-dist')
        const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
        pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default

        const arrayBuffer = await file.arrayBuffer()
        const doc = await pdfjs.getDocument({ data: arrayBuffer }).promise
        if (doc.numPages > PDF_MAX_PAGES) {
          stage.value = 'idle'
          parseError.value = `PDF 页数 ${doc.numPages} 超过上限 ${PDF_MAX_PAGES}，请先拆分后再导入`
          return
        }

        const pages: PdfPageText[] = []
        for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
          const page = await doc.getPage(pageNumber)
          const content = await page.getTextContent()
          pages.push({
            pageNumber,
            pieces: content.items.flatMap((item) =>
              'str' in item && typeof item.str === 'string' && 'transform' in item
                ? [
                    {
                      str: item.str,
                      x: item.transform[4] ?? 0,
                      y: item.transform[5] ?? 0,
                      height: Math.abs(item.transform[3] ?? 10),
                    },
                  ]
                : [],
            ),
          })
        }

        const scanned = detectScannedPdf(pages)
        if (scanned !== null) {
          stage.value = 'idle'
          parseError.value = scanned
          return
        }
        const markdown = rebuildPdfMarkdown(pages)
        if (markdown.length === 0) {
          stage.value = 'idle'
          parseError.value = 'PDF 中未提取到文本'
          return
        }
        applyParsed({
          source: 'pdf',
          markdown,
          title: fileBaseName(file.name),
          warnings: ['PDF 仅提取文字层（标题按字号启发式识别），版式/图片/表格结构不保留'],
        })
        return
      }
      default:
        parseError.value = `不支持的格式 .${extension}`
        stage.value = 'idle'
    }
  } catch (thrown) {
    stage.value = 'idle'
    parseError.value = thrown instanceof Error ? thrown.message : '解析失败'
  }
}

function fileBaseName(name: string): string {
  return name.replace(/\.[^.]+$/, '')
}

/* ---------------- XLSX 子流程（Sheet 选择 → 预览 → 区域） ---------------- */

interface XlsxState {
  open: boolean
  sheets: string[]
  active: string
  rows: string[][]
  fromRow: number
  toRow: number
  fromCol: number
  toCol: number
}

const xlsx = reactive<XlsxState>({
  open: false,
  sheets: [],
  active: '',
  rows: [],
  fromRow: 0,
  toRow: 0,
  fromCol: 0,
  toCol: 0,
})

const PREVIEW_LIMIT = 20

/** 当前 xlsx 工作簿（Sheet 切换用；仅本组件实例持有） */
let workbookRef: WorkBook | null = null

const xlsxPreview = computed(() => previewMatrix(xlsx.rows, PREVIEW_LIMIT))
const xlsxColName = (index: number): string =>
  index < 26
    ? String.fromCharCode(65 + index)
    : `${xlsxColName(Math.floor(index / 26) - 1)}${String.fromCharCode(65 + (index % 26))}`

async function switchSheet(sheetName: string): Promise<void> {
  const XLSX = await import('xlsx')
  if (workbookRef === null) return
  const sheet: WorkSheet | undefined = workbookRef.Sheets[sheetName]
  if (sheet === undefined) return
  xlsx.active = sheetName
  loadSheetRows(
    XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: false,
      defval: '',
    }) as unknown as string[][],
  )
}

function loadSheetRows(rows: string[][]): void {
  xlsx.rows = rows.map((row) => row.map((cell) => String(cell ?? '')))
  xlsx.fromRow = 0
  xlsx.toRow = Math.max(0, Math.min(xlsx.rows.length, PREVIEW_LIMIT) - 1)
  const width = Math.max(0, ...xlsx.rows.map((row) => row.length))
  xlsx.fromCol = 0
  xlsx.toCol = Math.max(0, Math.min(width, PREVIEW_LIMIT) - 1)
}

function openSheetPicker(workbook: WorkBook, fileName: string): void {
  workbookRef = workbook
  const sheets = workbook.SheetNames
  xlsx.open = true
  xlsx.sheets = sheets
  sourceName.value = fileName
  void switchSheet(sheets[0] ?? '')
}

const xlsxMarkdown = computed(() =>
  worksheetToMarkdown(xlsx.rows, {
    fromRow: xlsx.fromRow,
    toRow: xlsx.toRow,
    fromCol: xlsx.fromCol,
    toCol: xlsx.toCol,
  }),
)

function applyXlsxTable(): void {
  const table = xlsxMarkdown.value
  if (table.length === 0) {
    parseError.value = '所选区域为空'
    return
  }
  xlsx.open = false
  const headerCell = xlsx.rows[xlsx.fromRow]?.[xlsx.fromCol] ?? ''
  applyParsed({
    source: 'xlsx',
    markdown: table,
    title: headerCell.trim().length > 0 ? headerCell.trim() : fileBaseName(sourceName.value),
    warnings: ['Excel 导入仅保留所选区域的表格内容'],
  })
}

/* ---------------- URL 导入 ---------------- */

async function importUrl(): Promise<void> {
  const url = urlInput.value.trim()
  if (url.length === 0) return
  urlBusy.value = true
  parseError.value = null
  try {
    const data = await importBlogPostFromUrl(url)
    const converted = htmlToMarkdown(data.html)
    sourceName.value = url
    applyParsed({
      source: 'url',
      markdown: converted.markdown,
      title: data.title || converted.markdown.match(/^# (.+)$/m)?.[1]?.trim() || url,
      warnings: [
        ...data.warnings,
        ...converted.warnings,
        '远程图片默认勾选转存到媒体库，可按需保留原 URL',
      ],
    })
  } catch (thrown) {
    parseError.value = thrown instanceof ApiClientError ? thrown.message : '导入失败'
  } finally {
    urlBusy.value = false
  }
}

/* ---------------- 确认导入 ---------------- */

const confirmError = ref<string | null>(null)

async function confirmImport(): Promise<void> {
  stage.value = 'confirming'
  confirmError.value = null
  try {
    await uploadImages()
    const markdown = resolveFinalMarkdown()
    if (markdown.trim().length === 0) {
      confirmError.value = '没有可导入的内容'
      stage.value = 'review'
      return
    }

    if (target.value === 'insert' && lastPost.value !== null) {
      window.sessionStorage.setItem(INSERT_KEY, markdown)
      void router.push(`/blog/posts/${lastPost.value.id}`)
      return
    }

    const created = await createBlogPost({
      title: parsed.title.trim().length > 0 ? parsed.title.trim() : '导入草稿',
      kind: newKind.value,
      content: markdown,
      ...(parsed.fields.locale !== undefined ? { locale: parsed.fields.locale } : {}),
      ...(parsed.fields.category !== undefined ? { categoryName: parsed.fields.category } : {}),
      ...(parsed.fields.tags !== undefined ? { tagNames: parsed.fields.tags } : {}),
      ...(parsed.fields.series !== undefined ? { seriesSlug: parsed.fields.series } : {}),
      ...(parsed.fields.description !== undefined
        ? { description: parsed.fields.description }
        : {}),
      ...(parsed.fields.slug !== undefined ? { slug: parsed.fields.slug } : {}),
    })
    void router.push(`/blog/posts/${created.id}`)
  } catch (thrown) {
    confirmError.value = thrown instanceof ApiClientError ? thrown.message : '导入失败'
    stage.value = 'review'
  }
}

/* ---------------- 拖放 ---------------- */

const dragActive = ref(false)
let dragCounter = 0

function isFileDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files')
}

function onDragEnter(event: DragEvent): void {
  if (!isFileDrag(event)) return
  dragCounter += 1
  dragActive.value = true
}

function onDragLeave(): void {
  dragCounter = Math.max(0, dragCounter - 1)
  if (dragCounter === 0) dragActive.value = false
}

function onDrop(event: DragEvent): void {
  if (!isFileDrag(event)) return
  event.preventDefault()
  dragCounter = 0
  dragActive.value = false
  const file = event.dataTransfer?.files[0]
  if (file !== undefined) void parseFile(file)
}

const fileInput = ref<HTMLInputElement | null>(null)

function onInputChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file !== undefined) void parseFile(file)
  input.value = ''
}
</script>

<template>
  <AdminLayout>
    <template #heading>Blog 导入中心</template>

    <div class="authoring">
      <div class="au-page au-page--wide">
        <div class="au-head">
          <div>
            <h2 class="au-head__title">导入中心</h2>
            <p class="au-head__sub">把已有内容搬进写作工作台 · 全程本地解析</p>
          </div>
          <button v-if="stage !== 'idle'" type="button" class="au-mini-btn" @click="reset">
            ← 重新导入
          </button>
        </div>

        <!-- Step 1：来源 -->
        <section v-if="stage === 'idle'" class="au-section">
          <p class="au-section-label">source</p>
          <div
            class="imp-drop"
            :class="{ 'imp-drop--active': dragActive }"
            tabindex="0"
            role="button"
            aria-label="选择或拖入文件"
            @click="fileInput?.click()"
            @keydown.enter="fileInput?.click()"
            @dragenter.prevent="onDragEnter"
            @dragover.prevent
            @dragleave="onDragLeave"
            @drop.prevent="onDrop"
          >
            <p class="imp-drop__title">拖文件到这里，或点击选择</p>
            <p class="imp-drop__formats">{{ ACCEPT.join(' · ') }}</p>
            <p class="imp-drop__hint">
              Markdown 识别 frontmatter · DOCX 保留基础语义并转存图片 · HTML 清洗后导入 · Excel
              选区域转表格 · PDF 仅文字层（扫描件无法提取）
            </p>
          </div>
          <input
            ref="fileInput"
            type="file"
            :accept="ACCEPT.join(',')"
            hidden
            @change="onInputChange"
          />

          <div class="imp-url">
            <input
              v-model="urlInput"
              class="imp-url__input"
              type="url"
              placeholder="https://example.com/post（服务端抓取 + 清洗）"
              maxlength="2000"
              @keydown.enter="importUrl"
            />
            <button
              type="button"
              class="au-mini-btn au-mini-btn--primary"
              :disabled="urlBusy || urlInput.trim().length === 0"
              @click="importUrl"
            >
              {{ urlBusy ? '抓取中…' : '从 URL 导入' }}
            </button>
          </div>

          <p v-if="parseError !== null" class="pe-error" role="alert">{{ parseError }}</p>
        </section>

        <!-- 解析中 -->
        <section v-else-if="stage === 'parsing'" class="au-section">
          <p class="au-section-label">parsing</p>
          <p class="imp-hint">正在解析 {{ sourceName }}…（重组件按需加载）</p>
        </section>

        <!-- Step 2：Review -->
        <template v-else>
          <section class="au-section">
            <p class="au-section-label">review · {{ SOURCE_LABEL[parsed.source] }}</p>
            <div class="imp-stats">
              <div class="imp-stats__cell">
                <span class="imp-stats__value">{{ parsed.title || '（未识别）' }}</span>
                <span class="imp-stats__label">标题识别</span>
              </div>
              <div class="imp-stats__cell">
                <span class="imp-stats__value">{{ stats.images }}</span>
                <span class="imp-stats__label">图片</span>
              </div>
              <div class="imp-stats__cell">
                <span class="imp-stats__value">{{ stats.tables }}</span>
                <span class="imp-stats__label">表格</span>
              </div>
              <div class="imp-stats__cell">
                <span class="imp-stats__value">{{ stats.codeBlocks }}</span>
                <span class="imp-stats__label">代码块</span>
              </div>
              <div class="imp-stats__cell">
                <span class="imp-stats__value">{{ stats.totalChars.toLocaleString() }}</span>
                <span class="imp-stats__label">字数</span>
              </div>
            </div>

            <label class="imp-field">
              <span class="imp-field__label">标题</span>
              <input v-model="parsed.title" type="text" maxlength="200" />
            </label>

            <div v-if="parsed.warnings.length > 0" class="imp-warnings">
              <p
                v-for="(warning, index) in parsed.warnings"
                :key="index"
                class="imp-warnings__item"
              >
                {{ warning }}
              </p>
            </div>
          </section>

          <!-- 图片转存 -->
          <section v-if="parsed.images.length > 0" class="au-section">
            <p class="au-section-label">images（{{ parsed.images.length }}）</p>
            <div
              v-for="(image, index) in parsed.images"
              :key="index"
              class="imp-image"
              :class="{ 'imp-image--remote': image.kind === 'remote' }"
            >
              <img
                v-if="image.kind === 'data'"
                :src="image.src"
                :alt="image.alt"
                class="imp-image__thumb"
              />
              <span v-else class="imp-image__thumb imp-image__thumb--remote">↗</span>
              <span class="imp-image__alt" :title="image.alt">{{ image.alt || '（无 alt）' }}</span>
              <label v-if="image.kind === 'remote'" class="imp-image__check">
                <input v-model="image.transfer" type="checkbox" />
                导入到媒体库
              </label>
              <span v-else class="au-meta">内嵌图（导入时自动转存）</span>
            </div>
          </section>

          <!-- 内容预览 -->
          <section class="au-section">
            <p class="au-section-label">content preview</p>
            <pre class="imp-preview"
              >{{ parsed.markdown.slice(0, 2000)
              }}{{ parsed.markdown.length > 2000 ? '\n…（预览截断，导入为全文）' : '' }}</pre>
          </section>

          <!-- 目标选择 -->
          <section class="au-section">
            <p class="au-section-label">target</p>
            <div class="imp-target">
              <label class="imp-target__option">
                <input v-model="target" type="radio" value="new" />
                <span>新建文章</span>
                <select v-model="newKind" class="imp-target__kind" :disabled="target !== 'new'">
                  <option value="ARTICLE">Article</option>
                  <option value="NOTE">Note</option>
                  <option value="DEVLOG">Devlog</option>
                </select>
              </label>
              <label
                class="imp-target__option"
                :class="{ 'imp-target__option--disabled': lastPost === null }"
              >
                <input v-model="target" type="radio" value="insert" :disabled="lastPost === null" />
                <span>
                  插入当前打开文章的光标处
                  <template v-if="lastPost !== null">（{{ lastPost.title }}）</template>
                  <template v-else>（无打开文章）</template>
                </span>
              </label>
            </div>
            <p v-if="confirmError !== null" class="pe-error" role="alert">{{ confirmError }}</p>
            <div style="display: flex; gap: 8px; margin-top: 12px">
              <button type="button" class="au-mini-btn" @click="reset">取消</button>
              <button
                type="button"
                class="au-mini-btn au-mini-btn--primary"
                :disabled="stage === 'confirming'"
                @click="confirmImport"
              >
                {{
                  stage === 'confirming'
                    ? '导入中…'
                    : target === 'insert'
                      ? '插入到编辑器'
                      : '创建文章并进入编辑器'
                }}
              </button>
            </div>
          </section>
        </template>
      </div>
    </div>

    <!-- XLSX Sheet / 区域选择 -->
    <div v-if="xlsx.open" class="imp-picker-mask" @click="xlsx.open = false"></div>
    <div v-if="xlsx.open" class="imp-picker" role="dialog" aria-modal="true">
      <header class="imp-picker__head">
        <span class="au-section-label">worksheet</span>
        <button type="button" class="au-mini-btn" @click="xlsx.open = false">取消</button>
      </header>

      <div class="imp-picker__sheets" role="group" aria-label="Sheet 选择">
        <button
          v-for="sheet in xlsx.sheets"
          :key="sheet"
          type="button"
          class="mdm-types__btn"
          :class="{ 'mdm-types__btn--active': xlsx.active === sheet }"
          @click="switchSheet(sheet)"
        >
          {{ sheet }}
        </button>
      </div>

      <div class="imp-tablewrap">
        <table class="imp-table">
          <thead>
            <tr>
              <th class="imp-table__corner">#</th>
              <th v-for="col in xlsxPreview[0]?.length ?? 0" :key="col">
                {{ xlsxColName(col - 1) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in xlsxPreview" :key="rowIndex">
              <th class="imp-table__rowhead">{{ rowIndex + 1 }}</th>
              <td
                v-for="(cell, colIndex) in row"
                :key="colIndex"
                :class="{
                  'imp-table__selected':
                    rowIndex >= xlsx.fromRow &&
                    rowIndex <= xlsx.toRow &&
                    colIndex >= xlsx.fromCol &&
                    colIndex <= xlsx.toCol,
                }"
              >
                {{ cell }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="imp-range">
        <label
          >行
          <input v-model.number="xlsx.fromRow" type="number" min="0" :max="xlsx.toRow" />
          –
          <input v-model.number="xlsx.toRow" type="number" :min="xlsx.fromRow" />
        </label>
        <label
          >列
          <input v-model.number="xlsx.fromCol" type="number" min="0" :max="xlsx.toCol" />
          –
          <input v-model.number="xlsx.toCol" type="number" :min="xlsx.fromCol" />
        </label>
        <span class="au-meta">预览前 {{ PREVIEW_LIMIT }}×{{ PREVIEW_LIMIT }}，区域可超出预览</span>
      </div>

      <pre class="imp-preview">{{ xlsxMarkdown.slice(0, 800) }}</pre>

      <div style="display: flex; justify-content: flex-end; gap: 8px">
        <button type="button" class="au-mini-btn" @click="xlsx.open = false">取消</button>
        <button
          type="button"
          class="au-mini-btn au-mini-btn--primary"
          :disabled="xlsxMarkdown.length === 0"
          @click="applyXlsxTable"
        >
          以此区域导入
        </button>
      </div>
    </div>
  </AdminLayout>
</template>
