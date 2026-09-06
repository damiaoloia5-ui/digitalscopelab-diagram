/**
 * data-ds-* 受控 HTML 自定义 Tiptap Mark（Authoring v1 Phase F）。
 *
 * 设计约束：
 * - Markdown 为唯一 Source of Truth：这些 mark 无 markdown 原生语法，
 *   序列化走 tiptap-markdown 的 HTMLMark 兜底（html: true）→
 *   `<span data-ds-color="#e03131">…</span>` 受控输出；
 * - attrs 严格 token 白名单（见 ./richtext）：parseHTML 校验失败返回 false
 *   （整条规则不命中，内容保留为纯文本），renderHTML 只输出白名单属性，
 *   任何情况下都不会产生 style=""。
 *
 * 本模块只依赖 @tiptap/core（无 Vue），供 RichTextEditor（异步 chunk）
 * 与 roundtrip 单测共用。
 */

import { Mark, mergeAttributes } from '@tiptap/core'

import type { DsAttrKind } from './richtext'
import { DS_ATTRS, isValidDsToken } from './richtext'

export type DsMarkValue = string

interface DsMarkSpec {
  /** Tiptap mark 名（dsColor/dsBg/…） */
  name: string
  kind: DsAttrKind
  /** 工具栏未传值时的默认 token（必在白名单内） */
  fallback: string
}

const SPECS: DsMarkSpec[] = [
  { name: 'dsColor', kind: 'color', fallback: '#e03131' },
  { name: 'dsBg', kind: 'bg', fallback: '#fff3bf' },
  { name: 'dsSize', kind: 'size', fallback: 'L' },
  { name: 'dsFont', kind: 'font', fallback: 'mono' },
  { name: 'dsAlign', kind: 'align', fallback: 'center' },
]

function createDsMark(spec: DsMarkSpec) {
  const attrName = DS_ATTRS[spec.kind]
  return Mark.create({
    name: spec.name,

    addAttributes() {
      return {
        value: {
          default: spec.fallback,
          parseHTML: (element) => element.getAttribute(attrName) ?? '',
          renderHTML: (attributes: { value: string }) =>
            isValidDsToken(spec.kind, attributes.value) ? { [attrName]: attributes.value } : {},
        },
      }
    },

    parseHTML() {
      return [
        {
          tag: `span[${attrName}]`,
          // 校验失败 → false：规则不命中，span 内容按纯文本/子级解析（不设置非法值）
          getAttrs: (element) => {
            if (typeof element === 'string') return false
            const value = element.getAttribute(attrName)
            return isValidDsToken(spec.kind, value) ? { value } : false
          },
        },
      ]
    },

    renderHTML({ mark }) {
      const value = mark.attrs.value as string
      const attrs = isValidDsToken(spec.kind, value) ? { [attrName]: value } : {}
      return ['span', mergeAttributes(attrs), 0]
    },
  })
}

export const DsColor = createDsMark(SPECS[0]!)
export const DsBg = createDsMark(SPECS[1]!)
export const DsSize = createDsMark(SPECS[2]!)
export const DsFont = createDsMark(SPECS[3]!)
export const DsAlign = createDsMark(SPECS[4]!)

export const dsMarks = [DsColor, DsBg, DsSize, DsFont, DsAlign]

/** mark 名 → data-ds-* 属性名（工具栏 setMark/unsetMark 使用） */
export const DS_MARK_ATTR: Record<string, string> = Object.fromEntries(
  SPECS.map((spec) => [spec.name, DS_ATTRS[spec.kind]]),
)
