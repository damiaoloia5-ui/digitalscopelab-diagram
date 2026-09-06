import { describe, expect, it } from 'vitest'

import { outlineIndent, parseOutline } from './outline'

describe('parseOutline（大纲解析）', () => {
  it('解析 H1-H4 树并跳过围栏代码块内的 #', () => {
    const md = [
      '# 标题一',
      '',
      '## 二级',
      '正文',
      '',
      '```bash',
      '# 这不是标题',
      'echo hi',
      '```',
      '',
      '### 三级',
      '',
      '#### 四级',
      '',
      '##### 五级不进大纲',
    ].join('\n')
    const { nodes } = parseOutline(md)
    expect(nodes.map((node) => [node.level, node.text, node.line])).toEqual([
      [1, '标题一', 0],
      [2, '二级', 2],
      [3, '三级', 10],
      [4, '四级', 12],
    ])
    expect(outlineIndent(1)).toBe(0)
    expect(outlineIndent(3)).toBe(24)
  })

  it('警告多个 H1 与标题跳级', () => {
    const md = ['# 一', '', '# 又一个一', '', '### 跳到三'].join('\n')
    const { warnings } = parseOutline(md)
    expect(warnings.some((w) => w.kind === 'multiple-h1')).toBe(true)
    expect(warnings.some((w) => w.kind === 'skipped-level')).toBe(true)
  })

  it('围栏内标题不参与层级判断；空内容无警告', () => {
    const md = ['# 一', '', '```', '### 围栏内', '```', '', '## 二'].join('\n')
    const { nodes, warnings } = parseOutline(md)
    expect(nodes.map((node) => node.text)).toEqual(['一', '二'])
    expect(warnings).toEqual([])
    expect(parseOutline('').nodes).toEqual([])
    expect(parseOutline('纯正文').warnings).toEqual([])
  })
})
