import type { GraphElement, GraphDiagramType } from '@digitalscopelab/diagram-core'

/**
 * 图形图种节点尺寸度量（F2 / ADR-013）。
 * 画布渲染、自动布局、导出取景共用同一份几何，保证三者一致。
 */

export interface NodeSize {
  width: number
  height: number
}

const CHAR_WIDTH = 7.6
const MIN_WIDTH = 120
const PADDING_X = 16
const ROW_HEIGHT = 20
const COMPARTMENT_GAP = 1

export interface ClassMemberRow {
  text: string
}

/** 类图：三隔间（名称/属性/方法），宽度取最长行 */
export function measureClassElement(element: GraphElement): NodeSize {
  const data = element.data as {
    name?: string
    attributes?: Array<{ name: string; type?: string; isStatic?: boolean; visibility?: string }>
    methods?: Array<{
      name: string
      returnType?: string
      parameters?: Array<{ name: string; type?: string }>
      isStatic?: boolean
      isAbstract?: boolean
      visibility?: string
    }>
  }
  const nameText = `${element.kind === 'interface' ? '«interface» ' : ''}${data.name ?? ''}`
  const attributeTexts = (data.attributes ?? []).map((attribute) =>
    memberText(attribute.name, attribute.type, attribute.visibility, attribute.isStatic),
  )
  const methodTexts = (data.methods ?? []).map((method) => methodText(method, method.visibility))

  const longest = Math.max(
    MIN_WIDTH,
    textWidth(nameText),
    ...(attributeTexts.length > 0 ? attributeTexts : ['']).map(textWidth),
    ...(methodTexts.length > 0 ? methodTexts : ['']).map(textWidth),
  )
  const height =
    36 +
    Math.max(attributeTexts.length, 1) * ROW_HEIGHT +
    Math.max(methodTexts.length, 1) * ROW_HEIGHT +
    COMPARTMENT_GAP * 2
  return { width: Math.ceil(longest), height: Math.ceil(height) }
}

function methodText(
  method: {
    name: string
    returnType?: string
    parameters?: Array<{ name: string; type?: string }>
    isStatic?: boolean
    isAbstract?: boolean
  },
  visibility?: string,
): string {
  const params = (method.parameters ?? []).map((parameter) =>
    parameter.type ? `${parameter.type} ${parameter.name}` : parameter.name,
  )
  const returns = method.returnType ? `: ${method.returnType}` : ''
  return `${visibilityGlyph(visibility)}${method.name}(${params.join(', ')})${returns}`
}

function memberText(name: string, type?: string, visibility?: string, isStatic?: boolean): string {
  const typeSuffix = type ? `: ${type}` : ''
  return `${visibilityGlyph(visibility)}${name}${typeSuffix}${isStatic ? ' {static}' : ''}`
}

function visibilityGlyph(visibility?: string): string {
  if (visibility === 'private') return '- '
  if (visibility === 'protected') return '# '
  if (visibility === 'package') return '~ '
  return '+ '
}

function textWidth(text: string): number {
  // CJK 字符按 2 倍宽度估算
  let units = 0
  for (const ch of text) units += /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 2 : 1
  return units * CHAR_WIDTH + PADDING_X * 2
}

/** 时序图参与者：宽度按名称 + 构造型，高度固定 */
export function measureSequenceElement(element: GraphElement): NodeSize {
  const data = element.data as { name?: string; stereotype?: string }
  const rows = [data.stereotype ? `«${data.stereotype}»` : '', data.name ?? ''].filter(
    (row) => row.length > 0,
  )
  const width = Math.max(110, ...rows.map((row) => textWidth(row)))
  return { width: Math.ceil(width), height: element.kind === 'actor' ? 64 : 52 }
}

/** 流程图：按符号类型给标准包围盒（菱形给对角线外接盒） */
export function measureFlowchartElement(element: GraphElement): NodeSize {
  const data = element.data as { name?: string }
  const text = data.name ?? ''
  const textW = textWidth(text)
  switch (element.kind) {
    case 'start':
    case 'end':
      return { width: Math.max(90, textW + 40), height: 44 }
    case 'decision':
      return { width: Math.max(150, textW + 70), height: Math.max(84, textW * 0.6 + 50) }
    case 'connector':
      return { width: 44, height: 44 }
    default:
      // process / input / output / document
      return { width: Math.max(150, textW + 50), height: 56 }
  }
}

export function measureGraphElement(type: GraphDiagramType, element: GraphElement): NodeSize {
  if (type === 'UML_CLASS') return measureClassElement(element)
  if (type === 'UML_SEQUENCE') return measureSequenceElement(element)
  return measureFlowchartElement(element)
}
