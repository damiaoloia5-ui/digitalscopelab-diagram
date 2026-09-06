import { describe, expect, it } from 'vitest'

import { PNG_BASE_SCALE, PNG_MIN_SCALE, pngScaleFor } from './png-scale'

describe('pngScaleFor', () => {
  it('常规尺寸保持 2x', () => {
    expect(pngScaleFor(494, 917)).toBe(PNG_BASE_SCALE)
    expect(pngScaleFor(6546, 4382)).toBe(PNG_BASE_SCALE)
  })

  it('单边超限时按边长降档', () => {
    // 宽 10000 → 2x = 20000 超过 16384，应降到 1.6384
    expect(pngScaleFor(10000, 1000)).toBeCloseTo(1.6384, 4)
    // 11500×9500（480 节点级别）→ 2x 后 23000×19000 超限，降到 16384/11500
    expect(pngScaleFor(11500, 9500)).toBeCloseTo(1.4247, 3)
  })

  it('降档后导出尺寸落在浏览器上限内', () => {
    const cases: Array<[number, number]> = [
      [6546, 4382],
      [10000, 8000],
      [11500, 9500],
      [30000, 4000],
    ]
    for (const [w, h] of cases) {
      const scale = pngScaleFor(w, h)
      expect(w * scale).toBeLessThanOrEqual(16384 + 1)
      expect(h * scale).toBeLessThanOrEqual(16384 + 1)
      expect(w * h * scale * scale).toBeLessThanOrEqual(16384 * 16384 + 16384)
    }
  })

  it('异常尺寸回退默认缩放', () => {
    expect(pngScaleFor(0, 100)).toBe(PNG_BASE_SCALE)
    expect(pngScaleFor(Number.NaN, 100)).toBe(PNG_BASE_SCALE)
    expect(pngScaleFor(-5, 100)).toBe(PNG_BASE_SCALE)
  })

  it('极端巨型图也保住下限', () => {
    expect(pngScaleFor(500000, 500000)).toBe(PNG_MIN_SCALE)
  })
})
