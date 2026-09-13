/**
 * Diagram 能力注册表（T16 / A24 / A27）。
 *
 * 产品能力的单一事实源：
 * - 首页图种入口、能力陈述、SEO 摘要都从这里派生；
 * - 只登记真实可用的图种与表示法（禁止占位假入口）；
 * - mode: generate = 有确定性解析器；manual = 调色板手绘编辑器。
 */

export type DiagramMode = 'generate' | 'manual'

export interface DiagramCapability {
  /** 路由 slug（/editor/<slug>） */
  readonly slug: string
  /** 图种类型标识（与文档 type 一致；ER 含双表示法） */
  readonly typeId: string
  /** 表示法数量（ER = relational + Chen 双表示法） */
  readonly representations: number
  readonly mode: DiagramMode
  /** locale 键（main-web locales home.capabilities.<key>） */
  readonly localeKey: string
}

export const DIAGRAM_CAPABILITIES: readonly DiagramCapability[] = [
  {
    slug: 'sql-to-er-diagram',
    typeId: 'ER',
    representations: 2,
    mode: 'generate',
    localeKey: 'er',
  },
  {
    slug: 'diagram/uml-class',
    typeId: 'UML_CLASS',
    representations: 1,
    mode: 'generate',
    localeKey: 'umlClass',
  },
  {
    slug: 'diagram/uml-sequence',
    typeId: 'UML_SEQUENCE',
    representations: 1,
    mode: 'generate',
    localeKey: 'umlSequence',
  },
  {
    slug: 'diagram/flowchart',
    typeId: 'FLOWCHART',
    representations: 1,
    mode: 'generate',
    localeKey: 'flowchart',
  },
  {
    slug: 'diagram/uml-use-case',
    typeId: 'UML_USE_CASE',
    representations: 1,
    mode: 'manual',
    localeKey: 'umlUseCase',
  },
  {
    slug: 'diagram/uml-activity',
    typeId: 'UML_ACTIVITY',
    representations: 1,
    mode: 'manual',
    localeKey: 'umlActivity',
  },
  { slug: 'diagram/dfd', typeId: 'DFD', representations: 1, mode: 'manual', localeKey: 'dfd' },
  {
    slug: 'diagram/architecture',
    typeId: 'ARCHITECTURE',
    representations: 1,
    mode: 'manual',
    localeKey: 'architecture',
  },
  {
    slug: 'diagram/functional-module',
    typeId: 'FUNCTIONAL_MODULE',
    representations: 1,
    mode: 'manual',
    localeKey: 'functionalModule',
  },
]

/** 图种总数与表示法总数（首页/SEO 摘要用，禁止手写漂移） */
export function capabilityTotals(): { types: number; representations: number } {
  return {
    types: DIAGRAM_CAPABILITIES.length,
    representations: DIAGRAM_CAPABILITIES.reduce((sum, item) => sum + item.representations, 0),
  }
}
