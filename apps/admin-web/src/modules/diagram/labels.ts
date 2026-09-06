/** Diagram 领域展示标签（模块私有，页面展示用） */

export const DIAGRAM_TYPE_LABELS: Record<string, string> = {
  ER: 'ER 图',
  UML_CLASS: '类图',
  UML_USE_CASE: '用例图',
  UML_SEQUENCE: '时序图',
  UML_ACTIVITY: '活动图',
  FLOWCHART: '流程图',
  DFD: 'DFD',
  ARCHITECTURE: '架构图',
  FUNCTIONAL_MODULE: '功能结构图',
}

export function diagramTypeLabel(type: string): string {
  return DIAGRAM_TYPE_LABELS[type] ?? type
}
