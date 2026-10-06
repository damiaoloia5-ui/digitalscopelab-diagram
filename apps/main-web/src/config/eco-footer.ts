/**
 * ECO-FOOTER 契约镜像（diagram main-web）· Wave 1.1 Phase 0.5 / Task B。
 * 正本 = main 仓 apps/digitalscopelab-main/src/config/eco-footer.ts；
 * 本文件内嵌同一 ECO_FOOTER_JSON（由工作区 scripts/check-eco-footer-sync.mjs
 * 校验一致）。本仓自有类型与渲染，零跨仓 import（铁律 8）。
 */

/** 与正本逐字节相同（勿手动修改——契约变更经正本同步） */
export const ECO_FOOTER_JSON =
  '{"version":1,"groups":[{"id":"products","zh":"产品","en":"Products","links":[{"id":"diagram","zh":"Diagram 制图","en":"Diagram","url":"https://diagram.digitalscopelab.com"},{"id":"tools","zh":"Tools 工具箱","en":"Tools","url":"https://tools.digitalscopelab.com"},{"id":"intelligence","zh":"Intelligence 情报","en":"Intelligence","url":"https://intelligence.digitalscopelab.com"}]},{"id":"resources","zh":"资源","en":"Resources","links":[{"id":"blog","zh":"Blog 博客","en":"Blog","url":"https://blog.digitalscopelab.com"},{"id":"open","zh":"Open 开源台","en":"Open","url":"https://open.digitalscopelab.com"}]},{"id":"learning","zh":"学习","en":"Learning","links":[{"id":"yanxi","zh":"研析 YanXi","en":"YanXi","url":"https://yanxi.digitalscopelab.com"}]},{"id":"about","zh":"关于","en":"About","links":[{"id":"about","zh":"关于 DigitalScopeLab","en":"About DigitalScopeLab","url":"https://digitalscopelab.com/about"}]}]}'

export interface EcoFooterLink {
  id: string
  zh: string
  en: string
  url: string
}

export interface EcoFooterGroup {
  id: 'products' | 'resources' | 'learning' | 'about'
  zh: string
  en: string
  links: EcoFooterLink[]
}

const parsed = JSON.parse(ECO_FOOTER_JSON) as { version: number; groups: EcoFooterGroup[] }
if (parsed.version !== 1) {
  throw new Error('eco-footer 契约版本不识别——请与 main 正本同步')
}
export const ecoFooterGroups: readonly EcoFooterGroup[] = Object.freeze(parsed.groups)

/** 本地评审端口表（生产域名 → localhost 端口；yanxi=80 为 docker staging 栈） */
const LOCAL_PORTS: Record<string, number> = {
  'digitalscopelab.com': 3500,
  'blog.digitalscopelab.com': 3400,
  'diagram.digitalscopelab.com': 3600,
  'intelligence.digitalscopelab.com': 3300,
  'tools.digitalscopelab.com': 5176,
  'open.digitalscopelab.com': 5177,
  'yanxi.digitalscopelab.com': 80,
}

/** localhost 评审环境重写为本地端口；生产环境原样 */
export function ecoFooterHref(url: string): string {
  if (typeof window === 'undefined') return url
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)) return url
  try {
    const parsedUrl = new URL(url)
    const port = LOCAL_PORTS[parsedUrl.hostname]
    if (port === undefined) return url
    parsedUrl.protocol = 'http:'
    parsedUrl.hostname = 'localhost'
    parsedUrl.port = port === 80 ? '' : String(port)
    return parsedUrl.toString()
  } catch {
    return url
  }
}

export function ecoFooterLabel(item: { zh: string; en: string }, locale: string): string {
  return locale === 'en-US' ? item.en : item.zh
}
