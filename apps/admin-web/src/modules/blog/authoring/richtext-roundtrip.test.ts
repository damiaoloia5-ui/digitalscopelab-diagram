// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'

import { Editor } from '@tiptap/core'

import { buildRichExtensions, getMarkdownStorage } from './rich-extensions'

/**
 * Rich 模式 Roundtrip 保真测试（Phase F）：
 * happy-dom 下构造真实 Tiptap Editor（与 RichTextEditor 同一扩展集），
 * markdown → parse → serialize 回 markdown，断言语法不丢（允许空格规范化）。
 * 服务器端（Blog remark 管线）渲染与编辑器序列化共享同一 markdown 字符串，
 * 因此往返保真即「两模式互切 / Rich 编辑后不破坏 Markdown 模式」的保障。
 */

const editors: Editor[] = []

function roundtrip(markdown: string): string {
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: buildRichExtensions(),
    content: markdown,
  })
  editors.push(editor)
  return getMarkdownStorage(editor)?.getMarkdown() ?? ''
}

afterEach(() => {
  while (editors.length > 0) {
    editors.pop()?.destroy()
  }
})

/** 规范化：去首尾空行/空白行折叠/行尾空白（允许的空格规范化） */
function normalize(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

describe('基础语法往返无损', () => {
  it('标题', () => {
    expect(normalize(roundtrip('# 一级\n\n## 二级\n\n### 三级'))).toBe(
      '# 一级\n\n## 二级\n\n### 三级',
    )
  })

  it('行内强调：粗体/斜体/删除线/行内代码', () => {
    const md = '**粗** *斜* ~~删~~ `code`'
    expect(normalize(roundtrip(md))).toBe(md)
  })

  it('列表：无序/有序/任务', () => {
    expect(normalize(roundtrip('- a\n- b'))).toBe('- a\n- b')
    expect(normalize(roundtrip('1. 一\n2. 二'))).toBe('1. 一\n2. 二')
    expect(normalize(roundtrip('- [ ] 待办\n- [x] 完成'))).toBe('- [ ] 待办\n- [x] 完成')
  })

  it('引用与分隔线', () => {
    expect(normalize(roundtrip('> 引用文字'))).toBe('> 引用文字')
    expect(normalize(roundtrip('上\n\n---\n\n下'))).toBe('上\n\n---\n\n下')
  })

  it('代码块（含语言）', () => {
    const md = '```ts\nconst a = 1\n```'
    expect(normalize(roundtrip(md))).toBe(md)
    expect(normalize(roundtrip('```\nplain\n```'))).toBe('```\nplain\n```')
  })

  it('链接与图片', () => {
    expect(normalize(roundtrip('[文字](https://example.com)'))).toBe('[文字](https://example.com)')
    expect(normalize(roundtrip('![替代](/img.png)'))).toBe('![替代](/img.png)')
  })

  it('表格', () => {
    const md = ['| 列一 | 列二 |', '| --- | --- |', '| A | B |'].join('\n')
    expect(normalize(roundtrip(md))).toBe(md)
  })
})

describe('受控 HTML 往返无损', () => {
  it('下划线/高亮/上下标', () => {
    expect(normalize(roundtrip('<u>下划线</u>'))).toBe('<u>下划线</u>')
    expect(normalize(roundtrip('<mark>高亮</mark>'))).toBe('<mark>高亮</mark>')
    expect(normalize(roundtrip('x<sup>2</sup>'))).toBe('x<sup>2</sup>')
    expect(normalize(roundtrip('H<sub>2</sub>O'))).toBe('H<sub>2</sub>O')
  })

  it('data-ds-* 自定义 mark（token 白名单内）', () => {
    expect(normalize(roundtrip('<span data-ds-color="#e03131">红字</span>'))).toBe(
      '<span data-ds-color="#e03131">红字</span>',
    )
    expect(normalize(roundtrip('<span data-ds-size="XL">大字</span>'))).toBe(
      '<span data-ds-size="XL">大字</span>',
    )
    expect(normalize(roundtrip('<span data-ds-font="mono">等宽</span>'))).toBe(
      '<span data-ds-font="mono">等宽</span>',
    )
    expect(normalize(roundtrip('<span data-ds-align="center">居中</span>'))).toBe(
      '<span data-ds-align="center">居中</span>',
    )
  })

  it('非法 token 不注入（span 降级为纯文本，无 style 产生）', () => {
    const out = roundtrip('<span data-ds-color="javascript:alert(1)">文字</span>')
    expect(out).not.toContain('javascript:')
    expect(out).not.toContain('style=')
    expect(out).toContain('文字')
  })

  it('嵌套强调中的受控 HTML 语义保留', () => {
    const out = roundtrip('<span data-ds-color="#e03131">**红字加粗**</span>')
    expect(out).toContain('红字加粗')
    expect(out).toContain('data-ds-color="#e03131"')
    expect(out).toContain('**')
  })
})

describe('长文档综合往返', () => {
  it('混合文档序列化后语义不丢（结构断言）', () => {
    const md = [
      '# 架构总览',
      '',
      '本文覆盖 **编辑器** 与 *渲染管线* 两部分，详见 [文档](https://example.com)。',
      '',
      '## 编辑器',
      '',
      '- Markdown 模式（CodeMirror）',
      '- Rich 模式（Tiptap）',
      '',
      '## 渲染',
      '',
      '> 同一份 markdown 字符串是唯一事实源。',
      '',
      '```ts',
      'const source = "markdown"',
      '```',
      '',
      '| 模式 | 内核 |',
      '| --- | --- |',
      '| Markdown | CM6 |',
      '| Rich | Tiptap |',
      '',
      '<u>下划线</u> 与 <mark>高亮</mark> 与 <span data-ds-color="#2456e6">蓝字</span>。',
    ].join('\n')
    const out = roundtrip(md)
    const normalized = normalize(out)
    expect(normalized).toContain('# 架构总览')
    expect(normalized).toContain('**编辑器**')
    expect(normalized).toContain('[文档](https://example.com)')
    expect(normalized).toContain('- Markdown 模式（CodeMirror）')
    expect(normalized).toContain('> 同一份 markdown 字符串是唯一事实源。')
    expect(normalized).toContain('```ts')
    expect(normalized).toContain('| 模式 | 内核 |')
    expect(normalized).toContain('<u>下划线</u>')
    expect(normalized).toContain('<mark>高亮</mark>')
    expect(normalized).toContain('<span data-ds-color="#2456e6">蓝字</span>')
  })
})

describe('已知降级（以纯文本保留，不破坏发布渲染）', () => {
  it('::: 容器与 $$ 公式以文本形式保留', () => {
    const out = normalize(roundtrip(':::note 标题\n内容\n:::'))
    expect(out).toContain(':::note 标题')
    expect(out).toContain(':::')
    expect(normalize(roundtrip('$$\nE = mc^2\n$$'))).toContain('E = mc^2')
  })

  it('mermaid 代码块按普通 fenced code 往返', () => {
    const md = '```mermaid\ngraph TD\n  A --> B\n```'
    expect(normalize(roundtrip(md))).toBe(md)
  })
})
