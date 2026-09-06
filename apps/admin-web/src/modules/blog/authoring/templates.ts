/**
 * Quick Create 文章模板（Blog Authoring v1 Phase H）：
 * 创建草稿时预填骨架 markdown（仅初始草稿，进入编辑器后可全改）。
 * 纯函数无依赖，模板内容与站点 Callout/Mermaid 语法对齐。
 */

import type { BlogPostKind } from '@digitalscopelab/types'

export type TemplateId =
  'blank' | 'technical-article' | 'tutorial' | 'bug-fix' | 'devlog' | 'note' | 'series-entry'

export interface PostTemplate {
  id: TemplateId
  label: string
  description: string
  /** 该模板适用的内容类型（Quick Create 卡片过滤用） */
  kinds: BlogPostKind[]
}

export const POST_TEMPLATES: PostTemplate[] = [
  {
    id: 'blank',
    label: '空白',
    description: '从零开始',
    kinds: ['ARTICLE', 'NOTE', 'DEVLOG'],
  },
  {
    id: 'technical-article',
    label: 'Technical Article',
    description: '背景 → 方案 → 取舍 → 结论',
    kinds: ['ARTICLE'],
  },
  {
    id: 'tutorial',
    label: 'Tutorial',
    description: '目标 → 步骤 → 验证 → 常见问题',
    kinds: ['ARTICLE'],
  },
  {
    id: 'bug-fix',
    label: 'Bug Fix',
    description: '现象 → 定位 → 根因 → 修复 → 复盘',
    kinds: ['ARTICLE', 'DEVLOG'],
  },
  {
    id: 'devlog',
    label: 'Devlog',
    description: '做了什么 / 为什么 / 下一步',
    kinds: ['DEVLOG'],
  },
  {
    id: 'note',
    label: 'Note',
    description: '轻量短记结构',
    kinds: ['NOTE'],
  },
  {
    id: 'series-entry',
    label: 'Series Entry',
    description: '系列章节骨架（承上启下）',
    kinds: ['ARTICLE'],
  },
]

export function templatesForKind(kind: BlogPostKind): PostTemplate[] {
  return POST_TEMPLATES.filter((template) => template.kinds.includes(kind))
}

export interface TemplateContext {
  /** 系列章节：系列标题 */
  seriesTitle?: string
  /** 系列章节：序号 */
  seriesOrder?: number
}

const T = '```'

function technicalArticle(ctx: TemplateContext): string {
  const head =
    ctx.seriesTitle !== undefined && ctx.seriesOrder !== undefined
      ? `> 本篇是《${ctx.seriesTitle}》系列第 ${ctx.seriesOrder} 篇。`
      : ''
  return [
    head,
    '',
    '## 背景',
    '',
    '要解决什么问题，为什么值得记录。',
    '',
    '## 方案',
    '',
    '整体思路与关键设计。',
    '',
    T + 'ts',
    '// 关键代码',
    T,
    '',
    '## 取舍',
    '',
    '- 备选 A：为何不选',
    '- 备选 B：为何不选',
    '',
    '## 结论',
    '',
    '结果与后续计划。',
  ]
    .filter((line, index) => !(index === 0 && line.length === 0))
    .join('\n')
}

export function renderTemplate(id: TemplateId, ctx: TemplateContext = {}): string {
  switch (id) {
    case 'technical-article':
    case 'tutorial':
      if (id === 'tutorial') {
        return [
          '## 目标',
          '',
          '读完这篇你能做到什么。',
          '',
          '## 准备',
          '',
          '- 环境/版本要求',
          '',
          '## 步骤',
          '',
          '1. 第一步',
          '2. 第二步',
          '3. 第三步',
          '',
          '## 验证',
          '',
          '如何确认成功。',
          '',
          '## 常见问题',
          '',
          ':::note 提示',
          '踩坑记录。',
          ':::',
        ].join('\n')
      }
      return technicalArticle(ctx)
    case 'bug-fix':
      return [
        '## 现象',
        '',
        '什么场景下出现什么异常。',
        '',
        '## 定位',
        '',
        '排查路径：日志 → 复现 → 缩小范围。',
        '',
        '## 根因',
        '',
        '真正的因果关系。',
        '',
        '## 修复',
        '',
        T + 'diff',
        '- 旧代码',
        '+ 新代码',
        T,
        '',
        '## 复盘',
        '',
        '为什么测试没拦住，如何预防。',
      ].join('\n')
    case 'devlog':
      return [
        '## 做了什么',
        '',
        '- ',
        '',
        '## 为什么',
        '',
        '决策与取舍。',
        '',
        '## 下一步',
        '',
        '- [ ] ',
      ].join('\n')
    case 'note':
      return [':::note 主题', '一句话结论。', ':::', '', '> 来源/关联：'].join('\n')
    case 'series-entry':
      return technicalArticle({
        seriesTitle: ctx.seriesTitle ?? '系列',
        seriesOrder: ctx.seriesOrder ?? 1,
      })
    case 'blank':
    default:
      return ''
  }
}
