<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { Editor } from '@tiptap/vue-3'

import { uploadBlogMedia } from '@/api/blog'

import type { RichActionId, RichActionPayload } from '../authoring/rich-actions'
import { DS_BG_PALETTE, DS_COLOR_PALETTE } from '../authoring/rich-actions'
import type { RichSelectionState } from '../authoring/rich-selection'
import { buildRichExtensions, getMarkdownStorage } from '../authoring/rich-extensions'
import { cleanPastedHtml, looksLikeCodeText, tsvToMarkdownTable } from '../authoring/richtext-paste'

/**
 * Rich Text 模式编辑器（Authoring v1 Phase F + Phase G 图片体验）：
 * - 统一文档模型：进入时 markdown → tiptap-markdown 解析为 Tiptap 文档；
 *   编辑 onUpdate 300ms 防抖 → 序列化回 markdown → emit 回 usePostEditor.content
 *   （与 Markdown 模式共享同一状态，两模式可无损互切）；
 * - 自绘 Bubble Menu（floating-ui 定位）+ Slash Command（行首 "/"）；
 * - 粘贴清洗：富文本 HTML 白名单清洗 / Excel TSV→表格 / 代码样文本→代码块；
 * - 图片：粘贴/拖入图片文件 → 先插 objectURL 预览图 → 上传完成原位替换为媒体 URL；
 * - 中文 IME：composition 期间不触发序列化，compositionend 后统一序列化。
 *
 * 本组件经 defineAsyncComponent 动态加载（Tiptap 体积独立成 chunk），
 * 不得被 PostEditor 之外的同步入口静态引用。
 */

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
  selection: [state: RichSelectionState]
}>()

const wrapEl = ref<HTMLElement | null>(null)
const hostEl = ref<HTMLElement | null>(null)
const bubbleEl = ref<HTMLElement | null>(null)
const slashEl = ref<HTMLElement | null>(null)

let editor: Editor | null = null
let composing = false
let lastEmitted = props.modelValue
let serializeTimer: ReturnType<typeof setTimeout> | null = null

/* ---------------- markdown ↔ 文档 同步 ---------------- */

function serializeNow(): void {
  if (composing || editor === null) return
  const md = getMarkdownStorage(editor)?.getMarkdown()
  if (md === undefined || md === lastEmitted) return
  lastEmitted = md
  emit('update:modelValue', md)
}

function scheduleSerialize(): void {
  if (serializeTimer !== null) clearTimeout(serializeTimer)
  serializeTimer = setTimeout(() => {
    serializeTimer = null
    serializeNow()
  }, 300)
}

// 外部覆写（Markdown 模式编辑 / 冲突处置 / 恢复草稿）：全量重解析（不回环 emit）
watch(
  () => props.modelValue,
  (next) => {
    if (editor === null || composing || next === lastEmitted) return
    lastEmitted = next
    editor.commands.setContent(next, { emitUpdate: false })
  },
)

/* ---------------- 选区状态快照（工具栏高亮） ---------------- */

function snapshotSelection(): void {
  if (editor === null) return
  const e = editor
  emit('selection', {
    marks: {
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      'inline-code': e.isActive('code'),
      sub: e.isActive('subscript'),
      sup: e.isActive('superscript'),
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      ul: e.isActive('bulletList'),
      ol: e.isActive('orderedList'),
      task: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      'code-block': e.isActive('codeBlock'),
      link: e.isActive('link'),
      highlight: e.isActive('highlight'),
      'align-left': e.isActive('dsAlign', { value: 'left' }),
      'align-center': e.isActive('dsAlign', { value: 'center' }),
      'align-right': e.isActive('dsAlign', { value: 'right' }),
    },
    inTable: e.isActive('table'),
  })
}

/* ---------------- 浮层定位（相对 rt-wrap 的局部坐标） ---------------- */

function localRect(from: number, to?: number): DOMRect {
  const wrapRect = wrapEl.value?.getBoundingClientRect()
  const coords = editor?.view.coordsAtPos(from, to) ?? { left: 0, right: 0, top: 0, bottom: 0 }
  const left = coords.left - (wrapRect?.left ?? 0)
  const top = coords.top - (wrapRect?.top ?? 0)
  return new DOMRect(left, top, coords.right - coords.left, coords.bottom - coords.top)
}

/* ---------------- Bubble Menu ---------------- */

const bubble = reactive({
  open: false,
  palette: null as null | 'color' | 'bg',
  x: 0,
  y: 0,
})

async function positionBubble(): Promise<void> {
  if (editor === null || bubbleEl.value === null) return
  const { from, to } = editor.state.selection
  const virtual = { getBoundingClientRect: () => localRect(from, to) }
  const { x, y } = await computePosition(virtual, bubbleEl.value, {
    placement: 'top',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
  })
  bubble.x = x
  bubble.y = y
}

function updateBubble(): void {
  if (
    editor === null ||
    composing ||
    editor.state.selection.empty ||
    editor.isActive('codeBlock')
  ) {
    bubble.open = false
    bubble.palette = null
    return
  }
  bubble.open = true
  void nextTick(() => void positionBubble())
}

/* ---------------- Slash Command（行首 "/" 插入菜单） ---------------- */

interface SlashItem {
  id: string
  label: string
  hint: string
  keywords: string
  run: (e: Editor) => void
}

const slash = reactive({
  open: false,
  query: '',
  index: 0,
  from: 0,
  to: 0,
  x: 0,
  y: 0,
})

function insertMarkdownSnippet(e: Editor, markdown: string): void {
  e.chain().focus().insertContent(`\n${markdown}\n`).run()
}

const SLASH_ITEMS: SlashItem[] = [
  {
    id: 'h1',
    label: '一级标题',
    hint: 'H1',
    keywords: 'h1 heading 标题',
    run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: '二级标题',
    hint: 'H2',
    keywords: 'h2 heading 标题',
    run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: '三级标题',
    hint: 'H3',
    keywords: 'h3 heading 标题',
    run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'ul',
    label: '无序列表',
    hint: '• list',
    keywords: 'ul bullet list 列表',
    run: (e) => e.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'ol',
    label: '有序列表',
    hint: '1. list',
    keywords: 'ol ordered list 列表',
    run: (e) => e.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'task',
    label: '任务列表',
    hint: '☑',
    keywords: 'task todo 任务',
    run: (e) => e.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'quote',
    label: '引用',
    hint: '❝',
    keywords: 'quote 引用',
    run: (e) => e.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'code',
    label: '代码块',
    hint: '{ }',
    keywords: 'code 代码',
    run: (e) => e.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'table',
    label: '表格',
    hint: '▦',
    keywords: 'table 表格',
    run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'image',
    label: '图片',
    hint: '▣',
    keywords: 'image 图片',
    run: (e) =>
      e
        .chain()
        .focus()
        .insertContent({
          type: 'image',
          attrs: { src: '/images/placeholder.png', alt: '图片描述' },
        })
        .run(),
  },
  {
    id: 'callout',
    label: 'Callout 提示块',
    hint: ':::note',
    keywords: 'callout note 提示',
    run: (e) => insertMarkdownSnippet(e, ':::note 标题\n在这里写提示内容。\n:::'),
  },
  {
    id: 'divider',
    label: '分隔线',
    hint: '---',
    keywords: 'divider hr 分隔线',
    run: (e) => e.chain().focus().setHorizontalRule().run(),
  },
  {
    id: 'math',
    label: '数学公式',
    hint: '$$',
    keywords: 'math 公式 katex',
    run: (e) => insertMarkdownSnippet(e, '$$\nE = mc^2\n$$'),
  },
  {
    id: 'mermaid',
    label: 'Mermaid 图表',
    hint: '```mermaid',
    keywords: 'mermaid 图表',
    run: (e) => insertMarkdownSnippet(e, '```mermaid\ngraph TD\n  A --> B\n```'),
  },
]

const slashItems = computed(() => {
  const query = slash.query.toLowerCase()
  if (query.length === 0) return SLASH_ITEMS
  return SLASH_ITEMS.filter((item) =>
    `${item.label}${item.keywords}${item.id}`.toLowerCase().includes(query),
  )
})

function openSlash(pos: number): void {
  slash.open = true
  slash.query = ''
  slash.index = 0
  slash.from = pos
  slash.to = pos + 1
  void nextTick(() => void positionSlash())
}

async function positionSlash(): Promise<void> {
  if (editor === null || slashEl.value === null) return
  const virtual = { getBoundingClientRect: () => localRect(slash.to) }
  const { x, y } = await computePosition(virtual, slashEl.value, {
    placement: 'bottom-start',
    middleware: [offset(4), flip(), shift({ padding: 8 })],
  })
  slash.x = x
  slash.y = y
}

function closeSlash(): void {
  slash.open = false
  slash.query = ''
}

function selectSlashItem(): void {
  const item = slashItems.value[slash.index]
  if (editor === null || item === undefined) {
    closeSlash()
    return
  }
  editor.chain().focus().deleteRange({ from: slash.from, to: slash.to }).run()
  item.run(editor)
  closeSlash()
}

/* ---------------- 粘贴清洗 ---------------- */

function insertPlainText(text: string): void {
  if (editor === null) return
  editor.chain().focus().insertContentAt(editor.state.selection.from, { type: 'text', text }).run()
}

/* ---------------- 图片上传（paste / drop，Phase G） ---------------- */

const IMAGE_MIME_RE = /^image\/(png|jpe?g|gif|webp|avif)$/i

function imageFilesOf(files: File[]): File[] {
  return files.filter((file) => IMAGE_MIME_RE.test(file.type))
}

function altFromFileName(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
}

/** 上传完成后把 objectURL 预览节点原位替换为媒体 URL */
function swapImageSrc(objectUrl: string, url: string, alt: string): void {
  if (editor === null) return
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'image' || node.attrs.src !== objectUrl) return false
    editor?.view.dispatch(
      editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: url, alt }),
    )
    return true
  })
  URL.revokeObjectURL(objectUrl)
}

/** 上传失败：移除 objectURL 预览节点（blob: 地址不能进 markdown），留失败说明 */
function removeImageAt(objectUrl: string, note: string): void {
  if (editor === null) return
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'image' || node.attrs.src !== objectUrl) return false
    editor
      ?.chain()
      .insertContentAt({ from: pos, to: pos + node.nodeSize }, { type: 'text', text: `[${note}]` })
      .run()
    return true
  })
  URL.revokeObjectURL(objectUrl)
}

function uploadImages(files: File[]): void {
  for (const file of files) {
    const objectUrl = URL.createObjectURL(file)
    editor
      ?.chain()
      .focus()
      .insertContent({ type: 'image', attrs: { src: objectUrl, alt: '上传中…' } })
      .run()
    void uploadBlogMedia(file)
      .then((result) => {
        swapImageSrc(objectUrl, result.url, result.alt ?? altFromFileName(file.name))
      })
      .catch(() => {
        removeImageAt(objectUrl, `图片上传失败：${file.name}`)
      })
  }
}

function handleDrop(_view: unknown, event: DragEvent): boolean {
  const files = [...(event.dataTransfer?.files ?? [])]
  if (imageFilesOf(files).length === 0) return false
  event.preventDefault()
  uploadImages(imageFilesOf(files))
  return true
}

/** 插入媒体库图片（媒体选择器「插入」用） */
function insertImage(url: string, alt: string): void {
  editor
    ?.chain()
    .focus()
    .insertContent({ type: 'image', attrs: { src: url, alt } })
    .run()
}

function handlePaste(_view: unknown, event: ClipboardEvent): boolean {
  if (editor === null || event.clipboardData === null) return false
  // 图片文件粘贴 → 上传（优先于富文本/纯文本路径）
  const files = [...event.clipboardData.files]
  if (imageFilesOf(files).length > 0) {
    event.preventDefault()
    uploadImages(imageFilesOf(files))
    return true
  }
  // 代码块内保持原生粘贴（保留缩进）
  if (editor.isActive('codeBlock')) return false

  const html = event.clipboardData.getData('text/html')
  const text = event.clipboardData.getData('text/plain')

  if (html.trim().length > 0) {
    // 富文本粘贴（Word/Excel/浏览器）：白名单清洗后插入（表格/列表语义保留）
    event.preventDefault()
    const cleaned = cleanPastedHtml(html)
    if (cleaned.trim().length > 0) {
      editor.chain().focus().insertContent(cleaned).run()
    } else if (text.length > 0) {
      insertPlainText(text)
    }
    return true
  }

  // Excel/Numbers 无 text/html 时：TSV → markdown 表格
  const table = tsvToMarkdownTable(text)
  if (table !== null && !editor.isActive('table')) {
    event.preventDefault()
    editor.chain().focus().insertContent(`\n${table}\n`).run()
    return true
  }

  // 代码样纯文本（多行、缩进/符号特征、低中文占比）→ 代码块
  if (looksLikeCodeText(text)) {
    event.preventDefault()
    editor.chain().focus().insertContent(`\n\`\`\`\n${text}\n\`\`\`\n`).run()
    return true
  }

  return false
}

/* ---------------- 工具栏/气泡动作 ---------------- */

function toggleDsAlign(value: 'left' | 'center' | 'right'): boolean {
  if (editor === null) return false
  const chain = editor.chain().focus()
  return editor.isActive('dsAlign', { value })
    ? chain.unsetMark('dsAlign').run()
    : chain.setMark('dsAlign', { value }).run()
}

function setLinkPrompt(): boolean {
  if (editor === null) return false
  const previous = editor.getAttributes('link').href
  const initial = typeof previous === 'string' && previous.length > 0 ? previous : 'https://'
  const url = window.prompt('链接 URL（清空则取消链接）', initial)
  if (url === null) return false
  const trimmed = url.trim()
  if (trimmed.length === 0) {
    return editor.chain().focus().extendMarkRange('link').unsetLink().run()
  }
  return editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run()
}

function runAction(id: RichActionId, payload?: RichActionPayload): boolean {
  if (editor === null) return false
  const e = editor
  switch (id) {
    case 'bold':
      return e.chain().focus().toggleBold().run()
    case 'italic':
      return e.chain().focus().toggleItalic().run()
    case 'underline':
      return e.chain().focus().toggleUnderline().run()
    case 'strike':
      return e.chain().focus().toggleStrike().run()
    case 'inline-code':
      return e.chain().focus().toggleCode().run()
    case 'sub':
      return e.chain().focus().toggleSubscript().run()
    case 'sup':
      return e.chain().focus().toggleSuperscript().run()
    case 'h1':
      return e.chain().focus().toggleHeading({ level: 1 }).run()
    case 'h2':
      return e.chain().focus().toggleHeading({ level: 2 }).run()
    case 'h3':
      return e.chain().focus().toggleHeading({ level: 3 }).run()
    case 'ul':
      return e.chain().focus().toggleBulletList().run()
    case 'ol':
      return e.chain().focus().toggleOrderedList().run()
    case 'task':
      return e.chain().focus().toggleTaskList().run()
    case 'quote':
      return e.chain().focus().toggleBlockquote().run()
    case 'code-block':
      return e.chain().focus().toggleCodeBlock().run()
    case 'link':
      return setLinkPrompt()
    case 'unlink':
      return e.chain().focus().extendMarkRange('link').unsetLink().run()
    case 'highlight':
      return e.chain().focus().toggleHighlight().run()
    case 'clear-format':
      return e.chain().focus().unsetAllMarks().clearNodes().run()
    case 'align-left':
      return toggleDsAlign('left')
    case 'align-center':
      return toggleDsAlign('center')
    case 'align-right':
      return toggleDsAlign('right')
    case 'set-color':
      return payload?.value !== undefined
        ? e.chain().focus().setMark('dsColor', { value: payload.value }).run()
        : e.chain().focus().unsetMark('dsColor').run()
    case 'set-bg':
      return payload?.value !== undefined
        ? e.chain().focus().setMark('dsBg', { value: payload.value }).run()
        : e.chain().focus().unsetMark('dsBg').run()
    case 'table-insert':
      return e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
    case 'table-add-row':
      return e.chain().focus().addRowAfter().run()
    case 'table-add-col':
      return e.chain().focus().addColumnAfter().run()
    case 'table-del-row':
      return e.chain().focus().deleteRow().run()
    case 'table-del-col':
      return e.chain().focus().deleteColumn().run()
    case 'table-delete':
      return e.chain().focus().deleteTable().run()
    default:
      return false
  }
}

function runBubbleAction(id: RichActionId, payload?: RichActionPayload): void {
  runAction(id, payload)
  snapshotSelection()
}

/* ---------------- Slash 输入钩子 ---------------- */

function handleTextInput(from: number, to: number, text: string): boolean {
  if (slash.open) {
    // 追加查询词；无匹配时关闭（字符仍正常插入）
    slash.to = to
    slash.query = `${slash.query}${text}`.slice(0, 24)
    slash.index = 0
    if (slashItems.value.length === 0) closeSlash()
    else void nextTick(() => void positionSlash())
    return false
  }
  if (text === '/' && editor !== null) {
    const $from = editor.state.doc.resolve(from)
    const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')
    if (textBefore.trim().length === 0) openSlash(from)
  }
  return false
}

function handleKeyDown(event: KeyboardEvent): boolean {
  if (!slash.open) return false
  if (event.key === 'ArrowDown') {
    if (slashItems.value.length > 0) slash.index = (slash.index + 1) % slashItems.value.length
    return true
  }
  if (event.key === 'ArrowUp') {
    if (slashItems.value.length > 0) {
      slash.index = (slash.index - 1 + slashItems.value.length) % slashItems.value.length
    }
    return true
  }
  if (event.key === 'Enter') {
    selectSlashItem()
    return true
  }
  if (event.key === 'Escape') {
    closeSlash()
    return true
  }
  if (event.key === 'Backspace') {
    if (slash.query.length === 0) closeSlash()
    else {
      slash.query = slash.query.slice(0, -1)
      slash.to -= 1
    }
    return false
  }
  return false
}

/* ---------------- 编辑器实例与生命周期 ---------------- */

onMounted(() => {
  if (hostEl.value === null) return
  editor = new Editor({
    element: hostEl.value,
    extensions: buildRichExtensions(),
    content: props.modelValue,
    editorProps: {
      attributes: { class: 'rt-prose' },
      handlePaste,
      handleDrop,
      handleTextInput: (_view, from, to, text) => handleTextInput(from, to, text),
      handleKeyDown: (_view, event) => handleKeyDown(event),
      handleDOMEvents: {
        compositionstart: () => {
          composing = true
        },
        compositionend: () => {
          composing = false
          scheduleSerialize()
        },
      },
    },
  })
  editor.on('update', () => scheduleSerialize())
  editor.on('selectionUpdate', () => {
    if (slash.open && editor !== null) {
      const selection = editor.state.selection
      if (!selection.empty || selection.from < slash.from) closeSlash()
    }
    snapshotSelection()
    updateBubble()
  })
  editor.on('blur', () => {
    bubble.open = false
    bubble.palette = null
  })
  snapshotSelection()
})

onBeforeUnmount(() => {
  if (serializeTimer !== null) clearTimeout(serializeTimer)
  editor?.destroy()
  editor = null
})

defineExpose({
  runAction,
  insertImage,
  focus: () => editor?.commands.focus(),
  /** Rich 模式不做 markdown offset 映射，本地草稿 cursor 记 0 */
  getCursor: (): number => 0,
})
</script>

<template>
  <div ref="wrapEl" class="rt-wrap">
    <div ref="hostEl" class="rt-host"></div>

    <!-- Bubble Menu（选区浮动工具条） -->
    <div
      v-if="bubble.open"
      ref="bubbleEl"
      class="rt-bubble"
      :style="{ left: `${bubble.x}px`, top: `${bubble.y}px` }"
      @mousedown.prevent
    >
      <template v-if="bubble.palette === null">
        <button
          v-for="entry in BUBBLE_ACTIONS"
          :key="entry.id"
          type="button"
          class="rt-bubble__btn"
          :class="entry.cls"
          :title="entry.title"
          @click="runBubbleAction(entry.id)"
        >
          {{ entry.label }}
        </button>
        <span class="rt-bubble__sep"></span>
        <button
          type="button"
          class="rt-bubble__btn rt-bubble__swatch-btn"
          title="文字颜色"
          @click="bubble.palette = 'color'"
        >
          A
        </button>
        <button
          type="button"
          class="rt-bubble__btn rt-bubble__swatch-btn"
          title="背景色"
          @click="bubble.palette = 'bg'"
        >
          ▦
        </button>
      </template>
      <template v-else-if="bubble.palette === 'color'">
        <button
          v-for="color in DS_COLOR_PALETTE"
          :key="color"
          type="button"
          class="rt-swatch"
          :style="{ backgroundColor: color }"
          :title="color"
          @click="runBubbleAction('set-color', { value: color })"
        ></button>
        <button
          type="button"
          class="rt-bubble__btn"
          title="清除颜色"
          @click="runBubbleAction('set-color')"
        >
          ✕
        </button>
      </template>
      <template v-else>
        <button
          v-for="color in DS_BG_PALETTE"
          :key="color"
          type="button"
          class="rt-swatch"
          :style="{ backgroundColor: color }"
          :title="color"
          @click="runBubbleAction('set-bg', { value: color })"
        ></button>
        <button
          type="button"
          class="rt-bubble__btn"
          title="清除背景"
          @click="runBubbleAction('set-bg')"
        >
          ✕
        </button>
      </template>
    </div>

    <!-- Slash Command 菜单 -->
    <div
      v-if="slash.open"
      ref="slashEl"
      class="rt-slash"
      :style="{ left: `${slash.x}px`, top: `${slash.y}px` }"
      @mousedown.prevent
    >
      <button
        v-for="(item, index) in slashItems"
        :key="item.id"
        type="button"
        class="rt-slash__item"
        :class="{ 'rt-slash__item--active': index === slash.index }"
        @mouseenter="slash.index = index"
        @click="selectSlashItem"
      >
        <span class="rt-slash__label">{{ item.label }}</span>
        <span class="rt-slash__hint">{{ item.hint }}</span>
      </button>
      <p v-if="slashItems.length === 0" class="rt-slash__empty">无匹配块类型（Esc 关闭）</p>
    </div>
  </div>
</template>

<script lang="ts">
/** 气泡按钮表（模板数据，非响应式） */
const BUBBLE_ACTIONS = [
  { id: 'bold', label: 'B', title: '粗体', cls: 'rt-bubble__btn--bold' },
  { id: 'italic', label: 'I', title: '斜体', cls: 'rt-bubble__btn--italic' },
  { id: 'underline', label: 'U', title: '下划线', cls: 'rt-bubble__btn--underline' },
  { id: 'strike', label: 'S', title: '删除线', cls: 'rt-bubble__btn--strike' },
  { id: 'inline-code', label: '</>', title: '行内代码', cls: '' },
  { id: 'link', label: '↗', title: '链接', cls: '' },
  { id: 'highlight', label: '▮', title: '高亮', cls: '' },
] as const
</script>
