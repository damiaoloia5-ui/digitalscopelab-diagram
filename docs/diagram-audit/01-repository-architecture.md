# 01 当前仓库架构与责任边界

本页依据当前工作树代码；旧 ADR 提供设计背景，不替代执行证据。codebase-memory-mcp 已尝试列出索引，未发现 DigitalScopeLab 项目，因此按允许的不足回退使用文件清单、rg 和源码定位。

## 仓库边界

`D:/AIProjects/DigitalScopeLab` 是治理工作区，不是 Git 仓库；未执行 git init。

| 仓库                         | 当前职责 / 框架                                                                  | 本轮范围                                             |
| ---------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------- |
| digitalscopelab-diagram      | 原 platform 谱系；Diagram Landing + /editor/；Vue 3 / Vite 6 / Pinia / SVG / ELK | 源码、依赖、所有图种、基线及浏览器验证               |
| digitalscopelab-api          | Express 5、Prisma×3、统一 API、deploy 基础设施                                   | 路由/数据库/配置所有权只读检查；未启动、迁库或改配置 |
| digitalscopelab-admin        | Vue 内部后台，中文；产品模块注册表                                               | 只读检查模块接入和品牌关系                           |
| digitalscopelab-main         | apex 品牌总站，Vue + vite-ssg                                                    | 只读检查生态产品配置和链接边界                       |
| digitalscopelab-blog         | Next.js 16 / npm，内容出版                                                       | 只读检查生态内容职责；没有替它执行全仓 QA            |
| digitalscopelab-intelligence | 已立项产品目录；当前后台已出现对应模块                                           | 只记录代码存在；不据此判定已上线                     |
| digitalscopelab-tools        | 预留目录                                                                         | 不是可展示的已上线能力                               |

API/Admin/Main/Blog 均存在用户预先暂存的改动，本轮未修改。根文档“Admin 三个模块”落后于当前 `apps/digitalscopelab-admin/apps/admin-web/src/registry/products.ts`：已有 Diagram、Blog、Main、Intelligence 四项；代码注册不等于生产可用，应以真实状态控制公开入口。

## Diagram monorepo

根 package `digitalscopelab-diagram@0.12.1`，pnpm@11.25.0，Node engines≥20；本机 Node24.16.0。`pnpm-workspace.yaml` 管理 `apps/*`、`packages/*`，根加八个子项目共九项。

| 路径                  | 责任 / 入口                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| apps/main-web         | Diagram 产品 Landing，`src/main.ts`、`src/router/index.ts`、`src/pages/HomePage.vue`；base `/`                        |
| apps/diagram-web      | 工作台，`src/main.ts`、`src/router/index.ts`；base `/editor/`                                                         |
| packages/diagram-core | SQL/Java/Sequence/Flowchart Parser；v2 semantic、projection、validation、commands、migration、serialization；所有者仓 |
| packages/ui           | 共享 UI/样式 tokens；所有者仓，跨仓镜像受 ADR-027 约束                                                                |
| packages/types        | API 数据契约镜像，所有者 api 仓                                                                                       |
| packages/api-client   | HTTP 客户端镜像，所有者 api 仓                                                                                        |
| packages/config       | public-env、版本和配置契约镜像，所有者 api 仓                                                                         |
| packages/analytics    | Diagram 分析事件封装                                                                                                  |

没有 Turbo 构建层；根 `pnpm -r build` 驱动两套 Vite 构建。TypeScript 根检查加各包检查；ESLint flat config；Prettier；Vitest。没有 Jest、Cypress、Storybook 或正式 Playwright 配置。新增审计 Playwright 配置在本报告目录，隔离工具在工作区 `.diagram-audit-tools`，不属于现有产品依赖。

## 数据流

```mermaid
flowchart TD
  SQL[SQL source] --> SP[Tokenizer / SqlParser]
  SP --> AST[AST / astToErModel]
  AST --> ER[ER v2 semantic]
  ER --> RP[projectRelational]
  ER --> CP[projectChen]
  RP --> RL[表布局 + 字段端口路由]
  CP --> CL[Chen layout]
  RL --> RC[ErCanvas / ErNode / ErEdge]
  CL --> CC[ChenCanvas]
  JAVA[Java source] --> JP[Class Parser]
  FLOW[Flow DSL] --> FP[Flowchart Parser]
  MAN[Palette / Sample / JSON] --> GS[Graph semantic]
  JP --> GS
  FP --> GS
  GS --> GL[ELK flat nodes]
  GL --> XY[x/y positions]
  XY --> GR[Custom orthogonal router]
  GR --> GC[GraphCanvas + type views]
  SEQ[Sequence DSL / manual] --> SS[Sequence semantic]
  SS --> SL[Fixed timeline layout]
  SL --> SC[SequenceCanvas]
  RC --> EXR[Independent relational SVG builder]
  CC -. 当前仍误走 relational .-> EXR
  GC --> EXG[Clone SVG + computed bounds]
  SC --> EXG
  EXR --> OUT[SVG / PNG]
  EXG --> OUT
  ER --> JSON[Document v2 JSON]
  GS --> JSON
  SS --> JSON
```

## 按层代码地图

以下位置均相对 Diagram 仓根，行号对应审计工作树；后续改动后以 symbol 再定位。

| 层                     | 文件 / symbol                                                                                                                                                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQL                    | `packages/diagram-core/src/sql/parser.ts:54` SqlParser，`:971` parseSql；`sql/er-model.ts:63` astToErModel                                                                                                             |
| Java / Flow / Sequence | `packages/diagram-core/src/uml/class-parser.ts:48` parseJavaToClassDiagram；`flowchart-parser.ts:39` parseFlowchartScript；`sequence-parser.ts:30` parseSequenceScript                                                 |
| 文档/语义              | `packages/diagram-core/src/document/semantics.ts`、`graph.ts`、`sequence.ts`、`graph-document.ts`、`migrate.ts`、`schema.ts`                                                                                           |
| Chen 投影              | `packages/diagram-core/src/document/chen.ts:84` projectChen，`:59` isPureJunction，`:238` fieldToChenAttribute                                                                                                         |
| 普通图布局             | `apps/diagram-web/src/services/graph-layout.ts:26` computeGraphLayout、`:35` layoutLayered、`:104` applyArchitectureBands、`:151` applyContainerEnvelopes                                                              |
| 时序布局               | 同文件 `:222` layoutSequenceDocument、`:258` measureSequenceParticipantBox                                                                                                                                             |
| Chen 布局              | `apps/diagram-web/src/services/chen-layout.ts:30` computeChenLayout、`:157` chenBounds                                                                                                                                 |
| 几何                   | `services/graph-measure.ts`、`graph-edge-routing.ts:67` routeGraphEdge、`:263` routeOrthogonal、`:305` applyLane；ER 独立 `components/er/edge-routing.ts`                                                              |
| SVG                    | `components/graph/GraphCanvas.vue`、`OrthogonalEdgeLayer.vue`、`ClassNodeView.vue`、`FlowchartNodeView.vue`、`node-views.ts`；`components/er/ErCanvas.vue`、`ChenCanvas.vue`；`components/sequence/SequenceCanvas.vue` |
| 编辑状态               | `stores/editor.ts` ER；`stores/graph-editor.ts:79` createGraphEditorStore；`stores/sequence-editor.ts`；各 store 包含 commands/viewport/drag/draft/cloud                                                               |
| UI 类型配置            | `graph/type-config.ts` 与 `type-config-extra.ts`；生成型和手绘型共用 GraphEditorShell，存在不适配的空 source 面板                                                                                                      |
| 导出                   | `services/export.ts:76` buildSvg（relational）；`graph-export.ts:36` computeGraphBounds、`:96` buildExportSvg；`png-scale.ts`                                                                                          |
| 本地持久化             | `services/draft.ts` IndexedDB `dsl-diagram` / `drafts`；各 store 1500ms 延迟保存；ER 与每类图分 key                                                                                                                    |
| 云端                   | store → api-client → 统一 API；v2 JSON 经契约传输，不跨仓 import                                                                                                                                                       |
| 配置                   | `packages/config/src/public-env.ts` resolvePublicConfig；两 app 的 public/config.js 与 index.html；runtime 值优先于 Vite env                                                                                           |
| i18n / SEO             | 两 app 各自 `locales/`、`router/index.ts`；Landing key `dsl-landing-locale`，Editor key `dsl-diagram-locale`                                                                                                           |

## 稳定资产与维护债务

保留：v2 semantic/view 分离、显式 schema 校验、命令栈、ER 两套 view positions、Sequence 专用语义、游客本地草稿、API 契约与 v1/旧 graph Sequence 迁移。不能以“旧代码”删除可读旧文档的迁移。

需要按责任提取的集中点：GraphEditorShell 约1252行、SQL parser973行、SqlToErPage924行、Sequence store808行、graph store802行。大小是导航信号，不是独立 bug。先提取尺寸/几何/导出，再拆复用编辑生命周期，不为缩行盲拆 Parser。

`components/graph/SequenceParticipantView.vue`、`SequenceEdgeLayer.vue` 只彼此引用旧 `measureSequenceElement`，当前路由使用 `components/sequence/`。高置信度为遗留分支；删除前跑全引用与旧文档迁移测试。旧 .phase6 检查脚本不是本次版本的验收证据。

数据库位置：Diagram SQLite schema 归 API 仓；Blog MySQL schema 正本归 Blog；Main MySQL schema 归 API。当前 `check-contracts-sync.mjs` 通过（5组、79文件；manifest/version 例外按脚本规定）。跨仓公共包只改所有者并同步镜像；本轮没有修改共享包。
