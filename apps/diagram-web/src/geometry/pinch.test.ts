import { describe, expect, it } from 'vitest'

import { PinchTracker, computePinchStep, pinchDistance, pinchFactor, pinchMidpoint } from './pinch'

/**
 * V0.14 DEFERRED #6：双指捏合缩放纯函数单测。
 * 构造 pointer 序列，断言缩放因子、锚点（两指中点）与中点位移。
 */

const p = (pointerId: number, x: number, y: number) => ({ pointerId, x, y })

describe('pinch 纯几何函数', () => {
  it('两点距与中点', () => {
    expect(pinchDistance(p(1, 0, 0), p(2, 30, 40))).toBe(50)
    expect(pinchMidpoint(p(1, 0, 0), p(2, 30, 40))).toEqual({ x: 15, y: 20 })
  })

  it('距离比映射缩放因子：外扩 >1、内收 <1、等距 =1', () => {
    expect(pinchFactor(100, 150)).toBe(1.5)
    expect(pinchFactor(200, 100)).toBe(0.5)
    expect(pinchFactor(120, 120)).toBe(1)
  })

  it('极端采样被钳制在 [0.5, 2]（抖动/飞掠不产生爆炸缩放）', () => {
    expect(pinchFactor(100, 10000)).toBe(2)
    expect(pinchFactor(10000, 1)).toBe(0.5)
    // 退化距离（两指几乎重合）按因子 1 处理
    expect(pinchFactor(0.5, 100)).toBe(1)
  })

  it('computePinchStep：围绕中点对称外扩 → 因子>1、锚点=新中点、无平移', () => {
    const step = computePinchStep(p(1, 100, 100), p(2, 200, 100), p(1, 50, 100), p(2, 250, 100))
    // 距离 100 → 200：因子 2（恰好触顶）
    expect(step.factor).toBe(2)
    expect(step.anchorX).toBe(150)
    expect(step.anchorY).toBe(100)
    expect(step.panDx).toBe(0)
    expect(step.panDy).toBe(0)
  })

  it('computePinchStep：捏合同时平移 → 锚点与位移都跟随新中点', () => {
    const step = computePinchStep(p(1, 200, 300), p(2, 400, 300), p(1, 260, 340), p(2, 340, 340))
    // 距离 200 → 80：因子 0.4 → 钳制为 0.5
    expect(step.factor).toBe(0.5)
    expect(step.anchorX).toBe(300)
    expect(step.anchorY).toBe(340)
    expect(step.panDx).toBeCloseTo(0)
    expect(step.panDy).toBe(40)
  })

  it('computePinchStep 不修改入参（纯函数）', () => {
    const prevA = p(1, 0, 0)
    const prevB = p(2, 10, 0)
    computePinchStep(prevA, prevB, p(1, 0, 0), p(2, 20, 0))
    expect(prevA).toEqual(p(1, 0, 0))
    expect(prevB).toEqual(p(2, 10, 0))
  })
})

describe('PinchTracker 指针序列', () => {
  it('单指不产生增量；第二指落下进入捏合', () => {
    const tracker = new PinchTracker()
    expect(tracker.press(p(1, 100, 100))).toBe(false)
    expect(tracker.isPinching).toBe(false)
    expect(tracker.move(p(1, 120, 100))).toBeNull()

    expect(tracker.press(p(2, 300, 100))).toBe(true)
    expect(tracker.isPinching).toBe(true)
  })

  it('两指序列逐步产出增量：基准 = 上一步采样', () => {
    const tracker = new PinchTracker()
    tracker.press(p(1, 100, 100))
    tracker.press(p(2, 200, 100))

    const first = tracker.move(p(1, 100, 100)) // 距离不变 → 因子 1
    expect(first?.factor).toBe(1)

    const second = tracker.move(p(2, 300, 100)) // 距离 100 → 200
    expect(second?.factor).toBe(2)
    expect(second?.anchorX).toBe(200)
    expect(second?.panDx).toBe(50)

    const third = tracker.move(p(1, 300, 100)) // 距离 200 → 0（重合）
    expect(third?.factor).toBe(1)
  })

  it('任一指抬起结束捏合；余指移动不再产出增量，再落一指恢复', () => {
    const tracker = new PinchTracker()
    tracker.press(p(1, 100, 100))
    tracker.press(p(2, 200, 100))
    expect(tracker.isPinching).toBe(true)

    tracker.release(1)
    expect(tracker.isPinching).toBe(false)
    expect(tracker.move(p(2, 260, 100))).toBeNull()

    // 剩余指（2，已移到 260）与新指（3）重新组成捏合对
    expect(tracker.press(p(3, 300, 100))).toBe(true)
    const step = tracker.move(p(2, 220, 100)) // 距离 40 → 80 → 因子 2
    expect(step?.factor).toBe(2)
  })

  it('pointercancel 同样释放并结束捏合', () => {
    const tracker = new PinchTracker()
    tracker.press(p(1, 0, 0))
    tracker.press(p(2, 100, 0))
    tracker.release(2)
    expect(tracker.isPinching).toBe(false)
    expect(tracker.move(p(1, 10, 0))).toBeNull()
  })

  it('第三指落下不改变既有捏合对；捏合指移动仍按原对计算', () => {
    const tracker = new PinchTracker()
    tracker.press(p(1, 100, 100))
    tracker.press(p(2, 200, 100))
    expect(tracker.press(p(3, 500, 500))).toBe(false)
    expect(tracker.isPinching).toBe(true)

    const step = tracker.move(p(2, 300, 100))
    expect(step?.factor).toBe(2)
  })

  it('未 press 过的指针 move 被忽略', () => {
    const tracker = new PinchTracker()
    expect(tracker.move(p(9, 1, 1))).toBeNull()
  })

  it('reset 清空全部状态', () => {
    const tracker = new PinchTracker()
    tracker.press(p(1, 0, 0))
    tracker.press(p(2, 10, 0))
    tracker.reset()
    expect(tracker.isPinching).toBe(false)
    expect(tracker.move(p(1, 5, 5))).toBeNull()
    expect(tracker.press(p(3, 0, 0))).toBe(false)
  })
})
