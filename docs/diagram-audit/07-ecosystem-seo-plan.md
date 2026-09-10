# 07 生态契约、双语与SEO规划

## 当前事实与边界

apex `digitalscopelab.com` 永久属于独立Main仓；`diagram.digitalscopelab.com/` 是本仓apps/main-web的Diagram Landing，`/editor/`是编辑器；Blog/Admin/API独立子域。保持ADR-026仓边界与ADR-027所有者/镜像，不跨仓import源码，不给Diagram新建Admin。

当前Main已有 `src/config/ecosystem.ts`、`product-urls.ts`；Admin已有 `apps/admin-web/src/registry/products.ts`。不能说“生态没有任何registry”。问题是公开展示、后台模块、Diagram图种三种不同用途的事实可能漂移：Main文案宣称“脚本描述生成十种图”，Diagram实际五类手绘；Main当前URL和status来自配置，不能据此认定生产健康。

Admin代码当前四模块（含Intelligence），工作区治理文字仍写三模块。只登记差异，本轮不修改其他仓。Tools是预留，Intelligence是否公开可访问必须用上线登记证据决定；后台模块存在不能自动变成公开产品LIVE。

## Global Product Registry 方案

先复用Main CMS的产品矩阵/发布JSON能力，制定版本化公开内容契约，避免同时新增另一数据库/服务。建议公开catalog由Main内容所有者维护，Admin作为写侧，其他产品经HTTP或构建时JSON快照消费；API只承担既有CMS读取/发布，不让editor运行时因catalog不可用而无法画图。

```json
{
  "schemaVersion": 1,
  "id": "diagram",
  "name": { "zh-CN": "DigitalScope Diagram", "en-US": "DigitalScope Diagram" },
  "category": "diagramming",
  "visibility": "HIDDEN",
  "maturity": "beta",
  "availability": "unverified",
  "url": null,
  "capabilities": ["sql-er", "java-class", "sequence-dsl", "flow-dsl", "manual-editing"],
  "updatedAt": "2026-09-10T00:00:00Z"
}
```

这是契约草案示例，不是要将当前线上Diagram设HIDDEN。实际发布值由真实上线登记填写；没有证据的新产品默认HIDDEN/url=null。maturity与availability分开：功能成熟度不能冒充线上可达。公开卡片仅显示PUBLISHED且可进入的URL；内部计划页可显示研发进度但无假入口。

图种能力放Diagram本地 `capabilities` 单一事实源（类型/表示法/source/manual/export/locales/status）；公开catalog仅摘要，通过JSON契约导出，不直接importDiagram TS。Admin registry继续只定义真实模块/权限/route，不把它当公开catalog；ID统一diagram/blog/main/intelligence/tools，字段允许两种语言，不强行给内部Admin增加英文。

同步检查：ID唯一、URL域名所有权、HIDDEN无可点击卡片、两locale文案齐全、capability与真实路由/生成器一致、schemaVersion、消费者旧版容错与快照回退。跨仓修改由T17声明文件和所有者，禁止顺带重做Admin/Blog。

## SEO现状

| 项目                               | 证据                                                                                 | 判定                                                    |
| ---------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| 两Diagram应用                      | index.html的app空容器；Vite SPA，router客户端meta                                    | 原始HTML无产品正文；不能借用apex的vite-ssg称本仓SSG     |
| Landing canonical                  | 浏览器实际href=`https://digitalscopelab.com`；apps/main-web/public/config.js siteUrl | 错指apex，需改为Diagram域名且按语言/内容路径自引用      |
| Editor title/description/canonical | router/index.ts applyPageMeta已按路由更新                                            | 已有基础，不要重复造第二head管理器                      |
| 404                                | 从类图router.push到不存在页仍保留类图canonical/WebApplication JSON-LD                | 元信息清理失败；dev fallback200不能当生产HTTP404已验证  |
| zh/en                              | storage切换，缺独立语言URL和hreflang                                                 | 英文可切换，但发现/分享/索引语言不可确定                |
| OG/Twitter                         | 静态与动态meta混合；Landing locale watch只更新title/description                      | 切语言OG可能保留旧语言；需统一head输入                  |
| sitemap/robots                     | 两app已有静态文件                                                                    | 缺语言对应/新内容页策略；不能说没有sitemap              |
| JSON-LD                            | Editor已有WebApplication                                                             | 不应在404/私有云文档继续残留；不添加虚构评分/用户数     |
| 性能                               | ELK是大型lazy chunk                                                                  | 内容Landing应不加载editor/ELK；首屏预算与编辑器预算分开 |

Google能处理部分JavaScript内容，但渲染/发现与HTTP状态仍需正确。建议内容Landing静态生成，编辑器保持客户端；这不是“SPA绝对无法SEO”的结论。[Google JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)。

## URL与可索引内容

推荐中文默认路径`/`、英文`/en/`；保留现有editor路径。对产品说明页用`/er-diagram/`、`/chen-er-diagram/`、`/uml-class-diagram/`、`/sequence-diagram/`、`/use-case-diagram/`、`/activity-diagram/`、`/flowchart/`、`/data-flow-diagram/`、`/architecture-diagram/`、`/functional-module-diagram/`，英语镜像`/en/...`。路径为方案，当前不存在，未公开假链接。

每页至少：独有title/description、单主H1、具体用途、正式符号解释、可执行输入/输出示例、限制、进入对应工具CTA、相关教程链接。不要仅换type名称复制正文。静态生成技术可复用本生态已用vite-ssg的经验，但仅用于本仓Landing；不迁移到Next或合并apex。

编辑器公共空工作台可保留可索引概要或canonical到对应内容页（选一种并说明），用户云文档/账户/登录/临时分享不进sitemap、明确noindex与访问控制；robots不代替鉴权。JSON源、SQL内容、projectId不进入公开meta/分析日志。

`canonical`按本语言自引用；hreflang互相返回`zh-CN`、`en`并设置合理x-default；不要将英文canonical全部指中文导致替代页面身份丢失。无真实译文不制造英文文章；Blog继续内容locale独立。[Google语言版本指引](https://developers.google.com/search/docs/specialty/international/localized-versions)。

## Head / JSON-LD / sitemap执行要求

统一RouteSeo输入：title/description/url/locale/alternates/robots/image/type；SSG初始HTML与hydrated DOM一致。切换路由/locale一次替换所有相关meta，404清理canonical和产品schema并noindex，静态host提供真实404状态（本地生产产物预览先验证，不改生产Nginx）。

结构化数据仅使用真实Organization、WebSite、SoftwareApplication或WebApplication和BreadcrumbList，图种内容与可用能力一致；FAQ正文可以提供，不把富结果曝光作为承诺。OG/Twitter图片为各语言真实图例，不从生产截假数据；图片有绝对HTTPS地址、宽高和alt。站点图只含公开200自canonical URL，排除account、editor内部state、404与未上线项目。

build后HTTP/HTML Gate：禁JavaScript仍有H1/正文/CTA；每页title/description唯一；canonical域名/路径正确；alternates双向；lang对应；无断链/假入口；robots/sitemap域名相符；404状态+meta正确。可加本地lighthouse/axe/爬链，但未安装先修环境，不能空报分数。

## 双语实际修复范围

Diagram public UI和Landing完整zh-CN/en-US；默认新文档/节点/按钮/错误/语法说明/文件导入反馈使用locale。用户内容与模板原始源码保持原文，提供真实两语言模板而非运行时机器翻译。core validation返回code+params，应用层本地化；不要将Vue i18n依赖塞进纯core。

切换语言保留当前图/草稿/viewport，导航进入对应内容URL；保存locale只是偏好，不作为唯一可分享语言标识。Admin保持zh-CN；Blog文章不存在对应locale时诚实空态，不补伪翻译。本轮未改这些仓。

下一轮跨仓范围只允许同步产品描述/发布契约和必要链接；先以当前Main新ecosystem配置为基础review差异，防止覆盖用户正在进行的首页重构。所有域名/SSL/数据库/部署仍冻结，本报告不授权服务器操作。
