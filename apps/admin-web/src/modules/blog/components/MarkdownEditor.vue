<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { bracketMatching, indentOnInput } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view'

import { uploadBlogMedia } from '@/api/blog'

import type { ToolbarActionId } from '../authoring/markdown-actions'
import { buildToolbarPatch } from '../authoring/markdown-actions'

/**
 * CodeMirror 6 Markdown 源码编辑器（Authoring v1 Phase C + Phase G 图片体验）。
 * - markdown 语言高亮 / 行号 / 当前行高亮 / 括号匹配 / 软换行 / Ctrl+F 搜索；
 * - v-model 桥接：docChanges → emit；外部 setContent（冲突处置）经 watch dispatch；
 * - 中文 IME：使用默认输入行为，仅在非合成态响应外部覆写；
 * - 图片：粘贴/拖入图片文件 → 插入「上传中」占位 → 上传完成替换为 ![alt](url)
 *   （alt 预填文件名去扩展名；失败替换为失败说明行）。
 *
 * 本组件经 defineAsyncComponent 动态加载（CM6 体积独立成 chunk）。
 */

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const host = ref<HTMLElement | null>(null)
let view: EditorView | null = null
let composing = false

/** 执行工具栏/快捷键动作：纯函数生成补丁 → CM 事务 */
function runAction(action: ToolbarActionId): boolean {
  if (view === null) return false
  const selection = view.state.selection.main
  const patch = buildToolbarPatch(
    { text: view.state.doc.toString(), from: selection.from, to: selection.to },
    action,
  )
  if (patch === null) return false
  view.dispatch({
    changes: { from: patch.from, to: patch.to, insert: patch.insert },
    selection: { anchor: patch.nextFrom, head: patch.nextTo },
    scrollIntoView: true,
  })
  view.focus()
  return true
}

function gotoLine(line: number): void {
  if (view === null) return
  const lineNumber = Math.min(Math.max(1, line + 1), view.state.doc.lines)
  const target = view.state.doc.line(lineNumber)
  view.dispatch({
    selection: { anchor: target.from },
    effects: EditorView.scrollIntoView(target.from, { y: 'center' }),
  })
  view.focus()
}

/** 光标 offset（本地草稿保存用） */
function getCursor(): number {
  return view?.state.selection.main.head ?? 0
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

let uploadTokenSeq = 0

/** 在指定位置插入图片 markdown（媒体选择器「插入」用） */
function insertImageMarkdown(url: string, alt: string): void {
  if (view === null) return
  const pos = view.state.selection.main.to
  const line = view.state.doc.lineAt(pos)
  const atLineStart = pos === line.from
  const prefix = atLineStart ? '' : '\n\n'
  view.dispatch({
    changes: { from: pos, to: pos, insert: `${prefix}![${alt}](${url})\n` },
    selection: { anchor: pos + prefix.length + `![${alt}](${url})`.length + 1 },
    scrollIntoView: true,
  })
  view.focus()
}

/** 全文查找占位串并替换（doc 位置随编辑漂移，按内容定位最稳） */
function replacePlaceholder(placeholder: string, replacement: string): void {
  if (view === null) return
  const text = view.state.doc.toString()
  const index = text.indexOf(placeholder)
  if (index < 0) return // 用户已手动删除占位 → 静默放弃
  view.dispatch({
    changes: { from: index, to: index + placeholder.length, insert: replacement },
    scrollIntoView: true,
  })
}

function uploadImageAt(file: File, pos: number): number {
  const token = `dsl-img-uploading-${++uploadTokenSeq}`
  const placeholder = `![上传中…](${token})`
  view?.dispatch({
    changes: { from: pos, to: pos, insert: placeholder },
    selection: { anchor: pos + placeholder.length },
  })
  void uploadBlogMedia(file)
    .then((result) => {
      replacePlaceholder(
        placeholder,
        `![${result.alt ?? altFromFileName(file.name)}](${result.url})`,
      )
    })
    .catch(() => {
      replacePlaceholder(placeholder, `> [图片上传失败：${file.name}]`)
    })
  return pos + placeholder.length
}

function handleImageFiles(files: File[], pos: number | null): boolean {
  const images = imageFilesOf(files)
  if (images.length === 0) return false
  let cursor = pos ?? view?.state.selection.main.to ?? 0
  for (const file of images) {
    cursor = uploadImageAt(file, cursor)
  }
  return true
}

function onPaste(event: ClipboardEvent): boolean {
  const files = [...(event.clipboardData?.files ?? [])]
  if (imageFilesOf(files).length === 0) return false
  event.preventDefault()
  return handleImageFiles(files, null)
}

function onDrop(event: DragEvent): boolean {
  const files = [...(event.dataTransfer?.files ?? [])]
  if (imageFilesOf(files).length === 0) return false
  event.preventDefault()
  const hit =
    view !== null && event.clientX !== undefined && event.clientY !== undefined
      ? view.posAtCoords({ x: event.clientX, y: event.clientY })
      : null
  return handleImageFiles(files, hit === null ? null : hit)
}

/** 恢复草稿后跳转到保存时的光标位置 */
function gotoOffset(offset: number): void {
  if (view === null) return
  const clamped = Math.min(Math.max(0, offset), view.state.doc.length)
  const line = view.state.doc.lineAt(clamped)
  view.dispatch({
    selection: { anchor: clamped },
    effects: EditorView.scrollIntoView(line.from, { y: 'center' }),
  })
  view.focus()
}

defineExpose({
  runAction,
  gotoLine,
  gotoOffset,
  getCursor,
  insertImageMarkdown,
  focus: () => view?.focus(),
})

function createState(doc: string): EditorState {
  return EditorState.create({
    doc,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      bracketMatching(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      markdown({ base: markdownLanguage, addKeymap: true }),
      EditorView.lineWrapping,
      keymap.of([
        // Markdown 快捷键须先于 defaultKeymap/searchKeymap 命中
        { key: 'Mod-b', run: () => runAction('bold') },
        { key: 'Mod-i', run: () => runAction('italic') },
        { key: 'Mod-k', run: () => runAction('link') },
      ]),
      keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) emit('update:modelValue', update.state.doc.toString())
      }),
      EditorView.domEventHandlers({
        paste: (event) => onPaste(event),
        drop: (event) => onDrop(event),
        compositionstart: () => {
          composing = true
        },
        compositionend: () => {
          composing = false
        },
      }),
    ],
  })
}

onMounted(() => {
  if (host.value !== null) {
    view = new EditorView({ state: createState(props.modelValue), parent: host.value })
  }
})

onBeforeUnmount(() => {
  view?.destroy()
  view = null
})

// 外部覆写（使用服务器版本等）：全量替换并保持光标在文首附近可见
watch(
  () => props.modelValue,
  (next) => {
    if (view === null || composing) return
    const current = view.state.doc.toString()
    if (next === current) return
    view.dispatch({
      changes: { from: 0, to: current.length, insert: next },
      selection: { anchor: Math.min(view.state.selection.main.from, next.length) },
    })
  },
)
</script>

<template>
  <div ref="host" class="pe-cm"></div>
</template>
