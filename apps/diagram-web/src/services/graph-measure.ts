import type { GraphElement } from '@digitalscopelab/diagram-core'

import { measureTextWidth } from '@/geometry/text-measure'
import { TEXT_TOKENS } from '@/render/font-tokens'

/**
 * 图形图种节点尺寸度量（F2 / ADR-013）。
 * 画布渲染、自动布局、导出取景共用同一份几何，保证三者一致。
 * 文字宽度统一经 geometry/text-measure（浏览器=真实字体，Node=确定性启发式），
 * 与渲染层 font-tokens 同源（T04 / D05）。
 */

export interface NodeSize {
  width: number
  height: number
}

const PADDING_X = 16
const ROW_HEIGHT = 20
const COMPARTMENT_GAP = 1

export interface ClassMemberRow {
  text: string
}

/** 类图：三隔间（名称/属性/方法），宽度取最长行（成员为等宽字体，与渲染 token 同源） */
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
    120,
    measureTextWidth(nameText, TEXT_TOKENS.nodeTitle) + PADDING_X * 2,
    ...(attributeTexts.length > 0 ? attributeTexts : ['']).map(memberRowWidth),
    ...(methodTexts.length > 0 ? methodTexts : ['']).map(memberRowWidth),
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
  return measureTextWidth(text, TEXT_TOKENS.node) + PADDING_X * 2
}

/** 类成员行（等宽字体渲染） */
function memberRowWidth(text: string): number {
  return measureTextWidth(text, TEXT_TOKENS.member) + PADDING_X * 2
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

/* ---------------- 五新图种度量（C4–C8） ---------------- */

/** 容器类元素（边界/泳道/分组）：由布局按成员包络计算，这里给最小占位 */
export const CONTAINER_KINDS = new Set(['system-boundary', 'lane', 'group'])

function textWidthOf(text: string): number {
  return textWidth(text)
}

/** 用例图：actor 人形宽、用例椭圆外接盒、系统边界占位 */
export function measureUseCaseElement(element: GraphElement): NodeSize {
  const name = String(element.data.name ?? '')
  if (element.kind === 'actor') return { width: Math.max(90, textWidthOf(name)), height: 78 }
  if (element.kind === 'system-boundary') return { width: 320, height: 220 }
  // 椭圆：文字 + 40% 余量
  return { width: Math.max(120, textWidthOf(name) * 1.35), height: 58 }
}

/** 活动图：按符号类型 */
export function measureActivityElement(element: GraphElement): NodeSize {
  const name = String(element.data.name ?? '')
  switch (element.kind) {
    case 'initial':
      return { width: 30, height: 30 }
    case 'final':
      return { width: 34, height: 34 }
    case 'fork':
    case 'join':
      return { width: 12, height: 96 }
    case 'decision':
    case 'merge':
      return {
        width: Math.max(140, textWidthOf(name) + 60),
        height: Math.max(76, textWidthOf(name) * 0.55 + 40),
      }
    case 'lane':
      return { width: 160, height: 80 }
    default:
      return { width: Math.max(140, textWidthOf(name) + 44), height: 52 }
  }
}

/** DFD（Yourdon）：过程圆、外部实体矩形、数据存储双线 */
export function measureDfdElement(element: GraphElement): NodeSize {
  const name = String(element.data.name ?? '')
  const number = typeof element.data.number === 'string' ? element.data.number : ''
  const label = number.length > 0 ? `${number}. ${name}` : name
  if (element.kind === 'process') {
    const width = Math.max(110, textWidthOf(label) * 1.3)
    return { width, height: Math.max(width * 0.82, 92) }
  }
  if (element.kind === 'data-store')
    return { width: Math.max(130, textWidthOf(label) + 40), height: 46 }
  return { width: Math.max(120, textWidthOf(label) + 30), height: 56 }
}

/** 功能结构图：模块矩形（根模块加粗在渲染层） */
export function measureFunctionalModuleElement(element: GraphElement): NodeSize {
  const name = String(element.data.name ?? '')
  return { width: Math.max(130, textWidthOf(name) + 40), height: 44 }
}

/** 架构图：组件矩形（含技术栈第二行）+ 分组占位 */
export function measureArchitectureElement(element: GraphElement): NodeSize {
  const name = String(element.data.name ?? '')
  const technology =
    typeof element.data.technology === 'string' && element.data.technology.length > 0
  if (element.kind === 'group') return { width: 340, height: 240 }
  const width = Math.max(
    140,
    textWidthOf(name) + 36,
    technology ? textWidthOf(String(element.data.technology)) + 36 : 0,
  )
  return { width, height: technology ? 62 : 48 }
}

export function measureGraphElement(
  type:
    | 'UML_CLASS'
    | 'UML_USE_CASE'
    | 'UML_ACTIVITY'
    | 'FLOWCHART'
    | 'DFD'
    | 'ARCHITECTURE'
    | 'FUNCTIONAL_MODULE',
  element: GraphElement,
): NodeSize {
  switch (type) {
    case 'UML_CLASS':
      return measureClassElement(element)
    case 'UML_USE_CASE':
      return measureUseCaseElement(element)
    case 'UML_ACTIVITY':
      return measureActivityElement(element)
    case 'DFD':
      return measureDfdElement(element)
    case 'ARCHITECTURE':
      return measureArchitectureElement(element)
    case 'FUNCTIONAL_MODULE':
      return measureFunctionalModuleElement(element)
    default:
      return measureFlowchartElement(element)
  }
}
