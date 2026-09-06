import { products } from './products'

/**
 * 侧边栏导航组合：总览 + 产品（来自 Product Registry）+ 平台公共能力 + 系统。
 * 产品组只渲染 status 实际可用的注册项，避免侧边栏随产品增多而硬编码膨胀。
 */

export interface NavItem {
  label: string
  to?: string
  /** 预留的规划中条目标记；当前注册表只允许真实已上线模块 */
  planned?: boolean
}

export interface NavGroup {
  title: string
  items: NavItem[]
}

export function buildNavGroups(): NavGroup[] {
  const productGroups: NavGroup[] = [...products]
    .sort((a, b) => a.order - b.order)
    .map((product) => ({ title: product.name, items: product.nav }))

  return [
    {
      title: '总览',
      items: [{ label: '概览', to: '/' }],
    },
    ...productGroups,
    {
      title: '平台',
      items: [
        { label: '用户', to: '/users' },
        { label: '审计日志', to: '/audit' },
        { label: '平台设置', to: '/settings' },
      ],
    },
    {
      title: '系统',
      items: [{ label: '监控', to: '/system/monitoring' }],
    },
  ]
}
