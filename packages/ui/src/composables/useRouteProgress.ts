import { readonly, ref } from 'vue'
import type { Router } from 'vue-router'

/**
 * 路由加载进度状态。
 *
 * installRouteProgress 挂载到 router 后，DsRouteProgress 组件即可
 * 在路由切换（懒加载组件解析）期间显示顶部进度条。
 *
 * 说明：该状态为模块级单例，每个前端应用只会初始化一次；
 * 未安装时 progress 恒为 0，组件不渲染任何内容。
 */

const progress = ref(0)

const STEP_INTERVAL_MS = 200

let stepper: ReturnType<typeof setInterval> | undefined

function startProgress(): void {
  if (stepper !== undefined) return
  progress.value = Math.max(progress.value, 8)
  stepper = setInterval(() => {
    // 越接近 90% 增长越慢，模拟真实加载曲线
    progress.value = Math.min(90, progress.value + Math.max(1, (90 - progress.value) * 0.18))
  }, STEP_INTERVAL_MS)
}

function finishProgress(): void {
  if (stepper !== undefined) {
    clearInterval(stepper)
    stepper = undefined
  }
  if (progress.value > 0) {
    progress.value = 100
    setTimeout(() => {
      progress.value = 0
    }, 320)
  }
}

export function installRouteProgress(router: Router): void {
  let pendingCount = 0

  router.beforeEach(() => {
    pendingCount += 1
    startProgress()
  })

  router.afterEach(() => {
    pendingCount = Math.max(0, pendingCount - 1)
    if (pendingCount === 0) finishProgress()
  })

  router.onError(() => {
    pendingCount = Math.max(0, pendingCount - 1)
    if (pendingCount === 0) finishProgress()
  })
}

export function useRouteProgress(): Readonly<{ value: number }> {
  return readonly(progress)
}
