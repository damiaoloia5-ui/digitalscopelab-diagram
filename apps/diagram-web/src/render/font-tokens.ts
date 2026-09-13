/**
 * 字体令牌（T04 / D05）：测量与渲染共用同一份字体定义。
 *
 * 规则：
 * - SVG 文本禁止使用 font 简写属性（Chromium 不再支持其作为 presentation
 *   attribute，导致声明 13px 实际渲染全局 15px——审计 D05）；
 *   必须用 font-family / font-size / font-weight 分量属性（见 fontProps）。
 * - 节点测量（geometry/text-measure）与 SVG 渲染引用同一 token，
 *   保证「测量宽度 = 绘制宽度」契约。
 */

export interface FontToken {
  /** SVG font-family 栈（含 CJK 回退，独立打开的导出文件同样生效） */
  readonly family: string
  readonly size: number
  readonly weight: 400 | 600
  /** 行高（px），多行文本布局使用 */
  readonly lineHeight: number
}

export const SVG_FONT_FAMILY =
  "system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"

export const MONO_FONT_FAMILY = "ui-monospace, 'Cascadia Mono', Consolas, monospace"

const token = (
  size: number,
  weight: 400 | 600,
  lineHeight: number,
  family = SVG_FONT_FAMILY,
): FontToken => ({
  family,
  size,
  weight,
  lineHeight,
})

/** 全部图表文本 token：新增样式先在这里登记，再被测量/渲染引用 */
export const TEXT_TOKENS = {
  /** 普通节点正文（流程标签/消息） */
  node: token(13, 400, 20),
  /** 节点标题（参与者名/类名/流程名/连接符） */
  nodeTitle: token(13, 600, 20),
  /** 类成员（等宽） */
  member: token(13, 400, 20, MONO_FONT_FAMILY),
  /** 次要标签（边标签/构造型等） */
  label: token(12, 400, 17),
  /** 分组标签（fragment 页签等） */
  labelBold: token(12, 600, 17),
  /** 构造型 «stereotype» */
  stereotype: token(11, 400, 15),
} as const

export type TextTokenId = keyof typeof TEXT_TOKENS

/** CSS font 简写（canvas measureText / 导出内联使用） */
export function fontCss(selected: FontToken): string {
  return `${selected.weight} ${selected.size}px ${selected.family}`
}

/** SVG 文本分量属性（v-bind 到 <text>） */
export function fontProps(selected: FontToken): {
  'font-family': string
  'font-size': number
  'font-weight': number
} {
  return {
    'font-family': selected.family,
    'font-size': selected.size,
    'font-weight': selected.weight,
  }
}
