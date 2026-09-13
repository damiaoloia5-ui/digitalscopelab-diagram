import { describe, expect, it } from 'vitest'

import { HeuristicTextMeasurer, isWideChar } from './text-measure'
import { TEXT_TOKENS, fontCss, fontProps } from '../render/font-tokens'

/**
 * T04 / D05 回归：
 * - CJK 判定不得包含 ASCII（历史正则把空格~U+303F 整段计入双宽）；
 * - 启发式测量确定性（Node 环境布局/测试可复现）；
 * - token 派生的 CSS/属性可被 canvas 与 SVG 一致消费。
 */

describe('isWideChar', () => {
  it('ASCII 字母/数字/空格不是宽字符', () => {
    for (const ch of ['a', 'Z', '0', ' ', '+', ':', '_', '-']) {
      expect(isWideChar(ch), `ASCII ${ch}`).toBe(false)
    }
  })

  it('CJK 汉字与全角标点是宽字符', () => {
    for (const ch of ['中', '文', '图', '，', '。', '：', '　', 'Ａ', '（）']) {
      expect(isWideChar(ch), `CJK ${ch}`).toBe(true)
    }
  })

  it('emoji（代理对）按宽字符保守处理', () => {
    expect(isWideChar('📊')).toBe(true)
  })
})

describe('HeuristicTextMeasurer', () => {
  const measurer = new HeuristicTextMeasurer()

  it('英文文本宽度与字符数成比例', () => {
    const w1 = measurer.measureWidth('abc', TEXT_TOKENS.node)
    const w2 = measurer.measureWidth('abcdef', TEXT_TOKENS.node)
    expect(w2).toBeCloseTo(w1 * 2, 5)
  })

  it('相同字数的中文宽于英文（双宽）', () => {
    const en = measurer.measureWidth('abcdef', TEXT_TOKENS.node)
    const zh = measurer.measureWidth('中文字', TEXT_TOKENS.node)
    expect(zh).toBeCloseTo(en, 5)
  })

  it('字号缩放线性', () => {
    const s13 = measurer.measureWidth('用户服务', TEXT_TOKENS.nodeTitle)
    const s12 = measurer.measureWidth('用户服务', TEXT_TOKENS.label)
    expect(s12 / s13).toBeCloseTo(12 / 13, 5)
  })

  it('确定性：两次测量结果一致', () => {
    const a = measurer.measureWidth('订单服务 OrderService', TEXT_TOKENS.node)
    const b = measurer.measureWidth('订单服务 OrderService', TEXT_TOKENS.node)
    expect(a).toBe(b)
    expect(Number.isFinite(a)).toBe(true)
  })
})

describe('font tokens', () => {
  it('fontCss 生成 canvas 可用的 font 简写', () => {
    expect(fontCss(TEXT_TOKENS.nodeTitle)).toBe(`600 13px ${TEXT_TOKENS.nodeTitle.family}`)
  })

  it('fontProps 展开为 SVG 分量属性（不含 font 简写）', () => {
    const props = fontProps(TEXT_TOKENS.node)
    expect(props).toEqual({
      'font-family': expect.any(String),
      'font-size': 13,
      'font-weight': 400,
    })
    expect('font' in props).toBe(false)
  })

  it('成员 token 使用等宽族（测量与渲染同源）', () => {
    expect(TEXT_TOKENS.member.family).toContain('monospace')
  })
})
