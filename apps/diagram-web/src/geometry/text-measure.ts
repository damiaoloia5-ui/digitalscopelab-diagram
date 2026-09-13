/**
 * 文本测量（T04 / D05）：布局/尺寸计算的唯一文字宽度来源。
 *
 * - 浏览器：等 document.fonts.ready 后安装 Canvas 真实测量（app 入口调用
 *   installBrowserTextMeasurer）；
 * - Node/测试：确定性启发式（CJK 与全角按 2 个 ASCII 宽），不依赖 DOM。
 *   启发式的字符范围只含真实 CJK/全角区间——历史实现把空格~U+303F
 *   整段计入双宽，ASCII 被双计（审计 D06 关联缺陷），此处修正。
 */
import { fontCss, type FontToken } from '../render/font-tokens'

export interface TextMeasurer {
  measureWidth(text: string, selected: FontToken): number
}

/** CJK / 全角 / 表意扩展与兼容区（不含 ASCII 与欧洲字母） */
const CJK_RANGES: Array<[number, number]> = [
  [0x1100, 0x115f], // 谚文字母
  [0x2e80, 0x303e], // CJK 部首/符号（U+3000 全角空格、U+3001–303F 标点）
  [0x3041, 0x33ff], // 假名 + CJK 兼容
  [0x3400, 0x4dbf], // 扩展 A
  [0x4e00, 0x9fff], // 基本 CJK
  [0xa000, 0xa4cf], // 彝文
  [0xac00, 0xd7a3], // 谚文音节
  [0xf900, 0xfaff], // CJK 兼容表意
  [0xfe30, 0xfe4f], // CJK 兼容形式
  [0xff00, 0xff60], // 全角形式
  [0xffe0, 0xffe6], // 全角符号
]

export function isWideChar(ch: string): boolean {
  const code = ch.codePointAt(0)
  if (code === undefined) return false
  if (code > 0xffff) return true // emoji/扩展平面按双宽保守处理
  return CJK_RANGES.some(([lo, hi]) => code >= lo && code <= hi)
}

/** 启发式每 ASCII 半角字符宽度系数（略保守，宁可盒宽不可溢出） */
const HYPOTHETICAL_HALF_WIDTH_RATIO = 0.62

export class HeuristicTextMeasurer implements TextMeasurer {
  measureWidth(text: string, selected: FontToken): number {
    let units = 0
    for (const ch of text) units += isWideChar(ch) ? 2 : 1
    return units * selected.size * HYPOTHETICAL_HALF_WIDTH_RATIO
  }
}

class CanvasTextMeasurer implements TextMeasurer {
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null

  private ensureContext(): CanvasRenderingContext2D | null {
    if (this.ctx !== null) return this.ctx
    if (typeof document === 'undefined') return null
    this.canvas = document.createElement('canvas')
    this.ctx = this.canvas.getContext('2d')
    return this.ctx
  }

  measureWidth(text: string, selected: FontToken): number {
    const ctx = this.ensureContext()
    if (ctx === null) return new HeuristicTextMeasurer().measureWidth(text, selected)
    ctx.font = fontCss(selected)
    return ctx.measureText(text).width
  }
}

let active: TextMeasurer = new HeuristicTextMeasurer()

export function measureTextWidth(text: string, selected: FontToken): number {
  return active.measureWidth(text, selected)
}

/** 当前测量器（诊断/测试用） */
export function activeTextMeasurer(): TextMeasurer {
  return active
}

/**
 * 浏览器入口安装真实字体测量：等待字体就绪后切换，避免用回退字体测量。
 * 幂等；失败时保持启发式（导出/布局仍可工作）。
 */
export async function installBrowserTextMeasurer(): Promise<void> {
  if (typeof document === 'undefined') return
  try {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
    if (fonts !== undefined) await fonts.ready
    active = new CanvasTextMeasurer()
  } catch {
    // 保持启发式
  }
}
