import type { GraphDiagramType } from '@digitalscopelab/diagram-core'

/**
 * TEMPLATE-ENTRY-01：模板注册表（单一数据源）。
 * 每个公开图种 ≥1 入门模板；模板数据复用既有示例工厂（store.loadSample 的
 * per-type 分派与 diagram-core sample*），不引入第二文档格式。
 * loader 语义：'sample' = 载入该图种内置示例并自动排版；'blank' = startBlank。
 */

export interface TemplateEntry {
  /** 模板 id（注册表内唯一） */
  id: string
  /** 图种（graph 平台 7 种 + sequence；ER 页沿用自身首访预载，不在此列） */
  diagramType: GraphDiagramType | 'UML_SEQUENCE'
  /** 场景（词典 templates.scenarios.* 的键） */
  scenario: string
  /** 加载器 */
  loader: 'sample' | 'blank'
}

export const TEMPLATE_REGISTRY: TemplateEntry[] = [
  { id: 'uml-class-starter', diagramType: 'UML_CLASS', scenario: 'starter', loader: 'sample' },
  { id: 'flowchart-starter', diagramType: 'FLOWCHART', scenario: 'starter', loader: 'sample' },
  {
    id: 'uml-sequence-starter',
    diagramType: 'UML_SEQUENCE',
    scenario: 'starter',
    loader: 'sample',
  },
  {
    id: 'uml-use-case-starter',
    diagramType: 'UML_USE_CASE',
    scenario: 'starter',
    loader: 'sample',
  },
  {
    id: 'uml-activity-starter',
    diagramType: 'UML_ACTIVITY',
    scenario: 'starter',
    loader: 'sample',
  },
  { id: 'dfd-starter', diagramType: 'DFD', scenario: 'starter', loader: 'sample' },
  {
    id: 'architecture-starter',
    diagramType: 'ARCHITECTURE',
    scenario: 'starter',
    loader: 'sample',
  },
  {
    id: 'functional-module-starter',
    diagramType: 'FUNCTIONAL_MODULE',
    scenario: 'starter',
    loader: 'sample',
  },
]

export function templatesFor(diagramType: string): TemplateEntry[] {
  return TEMPLATE_REGISTRY.filter((entry) => entry.diagramType === diagramType)
}

/** 首访标记（每图种独立）：localStorage 键 */
export function firstRunKey(diagramType: string): string {
  return `dsl-diagram-firstrun-${diagramType}`
}

/** 引导完成标记（全局一次） */
export const COACH_DONE_KEY = 'dsl-diagram-coach-v1'

export function hasSeenFirstRun(diagramType: string): boolean {
  if (typeof window === 'undefined') return true
  return window.localStorage.getItem(firstRunKey(diagramType)) === '1'
}

export function markFirstRunSeen(diagramType: string): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(firstRunKey(diagramType), '1')
}
