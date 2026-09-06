/**
 * Rich 模式 Tiptap 扩展集（Authoring v1 Phase F）。
 *
 * 组成：StarterKit（含 link/underline/undoRedo）+ Highlight/Sub/Sup +
 * TableKit + Image + TaskList/TaskItem + data-ds-* 自定义 mark +
 * tiptap-markdown（html: true，未知 mark/节点以受控 HTML 序列化）。
 *
 * 本模块只依赖 @tiptap/*（无 Vue），RichTextEditor（异步 chunk）与
 * roundtrip 单测共用同一扩展集，保证测试口径与线上一致。
 */

import type { Extensions } from '@tiptap/core'
import { Extension } from '@tiptap/core'

import Highlight from '@tiptap/extension-highlight'
import Image from '@tiptap/extension-image'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { TableKit } from '@tiptap/extension-table/kit'
import TaskItem from '@tiptap/extension-task-item'
import TaskList from '@tiptap/extension-task-list'
import { StarterKit } from '@tiptap/starter-kit'
import { Markdown } from 'tiptap-markdown'

import { dsMarks } from './ds-marks'

/**
 * tiptap-markdown 的 tight 列表全局属性只挂 bulletList/orderedList，
 * taskList 缺失会导致任务列表序列化为松散形态（项间空行）——
 * 这里补挂同语义的 tight 属性（解析时按「无 <p> 即紧」判定）。
 */
const TightTaskList = Extension.create({
  name: 'dsTightTaskList',
  addGlobalAttributes() {
    return [
      {
        types: ['taskList'],
        attributes: {
          tight: {
            default: true,
            parseHTML: (element) =>
              element.getAttribute('data-tight') === 'true' || !element.querySelector('p'),
            renderHTML: () => ({}),
          },
        },
      },
    ]
  },
})

/** tiptap-markdown 在 editor.storage 上挂的序列化入口（类型收窄用） */
export interface MarkdownStorage {
  getMarkdown: () => string
}

export function getMarkdownStorage(editor: { storage: object }): MarkdownStorage | undefined {
  const storage = editor.storage as Record<string, MarkdownStorage | undefined>
  return storage.markdown
}

export function buildRichExtensions(): Extensions {
  return [
    StarterKit.configure({
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
      },
    }),
    Highlight,
    Subscript,
    Superscript,
    TableKit.configure({
      table: { resizable: false },
    }),
    Image.configure({
      inline: false,
      allowBase64: false,
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TightTaskList,
    ...dsMarks,
    Markdown.configure({
      html: true,
      tightLists: true,
      bulletListMarker: '-',
      breaks: false,
      linkify: false,
    }),
  ]
}
