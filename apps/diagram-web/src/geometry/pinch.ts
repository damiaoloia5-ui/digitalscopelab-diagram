/**
 * 双指捏合缩放（V0.14 DEFERRED #6）：Pointer Events 两指追踪的纯几何计算。
 *
 * 设计要点：
 * - 纯函数核心（两点距→缩放因子 / 中点→锚点），单测直接构造 pointer 序列断言；
 * - PinchTracker 只做指针簿记（press/move/release），不触达 DOM、不感知 store——
 *   画布层把 client 坐标喂进来，拿到 PinchStep 后自行换算画布局部坐标并应用
 *   （zoomAt 锚点=两指中点，复用既有缩放上下限；panDx/panDy 让内容跟随两指整体移动）；
 * - 单步 factor 做区间钳制：单次 pointer 事件的采样抖动不会产生爆炸性缩放。
 */

/** 一次指针采样（client 坐标；pointerId 用于多指簿记） */
export interface PinchPointer {
  pointerId: number
  x: number
  y: number
}

/** 一个捏合步进的增量（因子 / 锚点 / 中点位移） */
export interface PinchStep {
  /** 本步缩放因子 = 当前两点距 / 上一步两点距（>1 放大，<1 缩小） */
  factor: number
  /** 锚点 = 当前两指中点（与采样同坐标系，由调用方换算画布局部坐标） */
  anchorX: number
  anchorY: number
  /** 两指中点位移（两指整体平移的增量） */
  panDx: number
  panDy: number
}

/** 单步因子的安全区间（防止采样抖动/飞掠造成跳变） */
const MIN_STEP_FACTOR = 0.5
const MAX_STEP_FACTOR = 2
/** 两点距小于该值视为退化采样（因子按 1 处理） */
const MIN_DISTANCE = 1

export function pinchDistance(a: PinchPointer, b: PinchPointer): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function pinchMidpoint(a: PinchPointer, b: PinchPointer): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/** 两步采样 → 缩放因子（距离比钳制在 [0.5, 2]；退化距离返回 1） */
export function pinchFactor(prevDistance: number, nextDistance: number): number {
  if (prevDistance < MIN_DISTANCE || nextDistance < MIN_DISTANCE) return 1
  const ratio = nextDistance / prevDistance
  return Math.min(MAX_STEP_FACTOR, Math.max(MIN_STEP_FACTOR, ratio))
}

/** 由上一步与当前一步的两指采样计算增量（纯函数；不修改入参） */
export function computePinchStep(
  prevA: PinchPointer,
  prevB: PinchPointer,
  nextA: PinchPointer,
  nextB: PinchPointer,
): PinchStep {
  const factor = pinchFactor(pinchDistance(prevA, prevB), pinchDistance(nextA, nextB))
  const prevMid = pinchMidpoint(prevA, prevB)
  const nextMid = pinchMidpoint(nextA, nextB)
  return {
    factor,
    anchorX: nextMid.x,
    anchorY: nextMid.y,
    panDx: nextMid.x - prevMid.x,
    panDy: nextMid.y - prevMid.y,
  }
}

/**
 * 两指追踪器：维护活跃指针，凑满两指即产出 PinchStep。
 * 第三指落下时以「最后两根」为准（真实设备边缘情形，行为确定）；
 * 任一指抬起即结束捏合（剩余手指不产生增量，直到再次按下）。
 */
export class PinchTracker {
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private pair: [PinchPointer, PinchPointer] | null = null

  get isPinching(): boolean {
    return this.pair !== null
  }

  /** 指针落下；返回是否由此进入捏合状态（恰好两指） */
  press(sample: PinchPointer): boolean {
    this.pointers.set(sample.pointerId, { x: sample.x, y: sample.y })
    if (this.pair === null && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.entries()].slice(-2).map(([pointerId, position]) => ({
        pointerId,
        ...position,
      }))
      this.pair = [a as PinchPointer, b as PinchPointer]
      return true
    }
    return false
  }

  /** 指针移动；捏合中返回增量（并推进基准采样），否则返回 null */
  move(sample: PinchPointer): PinchStep | null {
    if (!this.pointers.has(sample.pointerId)) return null
    this.pointers.set(sample.pointerId, { x: sample.x, y: sample.y })
    const pair = this.pair
    if (pair === null) return null
    const nextA =
      pair[0].pointerId === sample.pointerId
        ? { ...sample }
        : { ...pair[0], ...this.pointers.get(pair[0].pointerId) }
    const nextB =
      pair[1].pointerId === sample.pointerId
        ? { ...sample }
        : { ...pair[1], ...this.pointers.get(pair[1].pointerId) }
    const step = computePinchStep(pair[0], pair[1], nextA, nextB)
    this.pair = [nextA, nextB]
    return step
  }

  /** 指针抬起/取消；不足两指时结束捏合 */
  release(pointerId: number): void {
    this.pointers.delete(pointerId)
    if (this.pair === null) return
    const alive =
      this.pointers.has(this.pair[0].pointerId) && this.pointers.has(this.pair[1].pointerId)
    if (!alive || this.pointers.size < 2) this.pair = null
  }

  /** 全部复位（画布卸载等场景） */
  reset(): void {
    this.pointers.clear()
    this.pair = null
  }
}
