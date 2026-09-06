/**
 * Product Registry —— DigitalScope Admin 的产品模块注册表。
 *
 * 新产品接入后台 = 在此注册一个 ProductDefinition（并落地其页面/路由/API）。
 * 只允许注册真实已上线的模块；禁止用占位条目制造未交付入口。
 */

export interface ProductNavItem {
  label: string
  to: string
}

export interface ProductDefinition {
  /** 产品唯一 id（与 API 命名空间 /api/v1/admin/<id>/* 对齐） */
  id: string
  /** 展示名（侧边栏产品分组标题） */
  name: string
  /** 该产品管理路由命名空间，如 /diagram */
  routeBase: string
  /** 产品分组在侧边栏中的排序 */
  order: number
  /** capability 元数据：为未来权限模型（diagram.manage 等）预留；当前为 role-based 执行 */
  permissions: string[]
  /** 该产品的模块导航 */
  nav: ProductNavItem[]
}

/** 当前真实存在的产品模块（main 等在各自阶段接入时注册） */
export const products: ProductDefinition[] = [
  {
    id: 'diagram',
    name: 'DigitalScope Diagram',
    routeBase: '/diagram',
    order: 10,
    permissions: ['diagram.manage'],
    nav: [
      { label: '项目', to: '/diagram/projects' },
      { label: '使用统计', to: '/diagram/analytics' },
    ],
  },
  {
    id: 'blog',
    name: 'DigitalScope Blog',
    routeBase: '/blog',
    order: 20,
    permissions: ['blog.manage'],
    nav: [
      { label: '总览', to: '/blog' },
      { label: '文章', to: '/blog/posts' },
      { label: '系列', to: '/blog/series' },
      { label: '媒体', to: '/blog/media' },
      { label: '分类与标签', to: '/blog/taxonomy' },
      { label: '导入', to: '/blog/import' },
    ],
  },
  {
    id: 'main',
    name: 'DigitalScopeLab Main',
    routeBase: '/main',
    order: 30,
    permissions: ['main.manage'],
    nav: [
      { label: '总览与发布', to: '/main' },
      { label: '产品矩阵', to: '/main/services' },
      { label: '更新日志', to: '/main/updates' },
    ],
  },
]

export function getProduct(id: string): ProductDefinition | undefined {
  return products.find((product) => product.id === id)
}
