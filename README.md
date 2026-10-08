# DigitalScope Diagram

> 生态当前状态与本轮验收边界：[工作区当前状态](../../docs/ECOSYSTEM_CURRENT_STATE.md)（2026-10-08）；历史记录不代表今天的生产状态。

DigitalScopeLab 生态的在线软件工程与专业制图产品（当前源码版本以 `package.json` 为准），
部署于 `diagram.digitalscopelab.com`（根 = 产品 Landing，`/editor/` = 编辑器，旧深链 301）。
本仓由原 digitalscopelab-platform 仓原地演变而来（ADR-026，完整 git 历史保留）。

提供覆盖软件工程全场景的 **9 类 10 种专业图**的在线生成与编辑，游客免费使用。

## 当前能力（v0.12 真实功能）

| 分组       | 图种                                                | 入口（编辑器内路径）         |
| ---------- | --------------------------------------------------- | ---------------------------- |
| 数据库设计 | SQL → ER 图（鸦脚关系型 + 陈氏双表示法切换）        | `/sql-to-er-diagram`         |
| UML 建模   | Java → UML 类图（确定性解析）                       | `/diagram/uml-class`         |
| UML 建模   | UML 用例图（手绘编辑器）                            | `/diagram/uml-use-case`      |
| UML 建模   | 交互脚本 → UML 时序图（激活条 + alt/opt/loop 片段） | `/diagram/uml-sequence`      |
| UML 建模   | UML 活动图（泳道 + 守卫）                           | `/diagram/uml-activity`      |
| 软件设计   | 流程脚本 → 流程图                                   | `/diagram/flowchart`         |
| 软件设计   | 数据流图 DFD（Yourdon/DeMarco）                     | `/diagram/dfd`               |
| 软件设计   | 架构图（20 预置组件 + 分组/分层 + 协议）            | `/diagram/architecture`      |
| 软件设计   | 功能结构图（层级树，环预防）                        | `/diagram/functional-module` |

全部图种共享统一编辑平台：避障正交路由、自动布局、三级校验（错误/警告/信息）、
撤销/重做、按图种隔离的本地草稿（IndexedDB）、登录后云端保存与重开
（经统一 API，见 digitalscopelab-api 仓）、SVG/PNG/JSON 导出（画布克隆 WYSIWYG）。
账号体系由统一 API 承载：手机验证码 + 密码 + 微信（Mock，仅开发），
生产禁用 Mock Provider（启动失败）。

## 仓库结构

```
digitalscopelab-diagram/
├── apps/
│   ├── main-web/        Diagram 产品 Landing（Vue 3 · dev 5173；部署于 diagram.* 根）
│   └── diagram-web/     Diagram 编辑器（Vue 3 · dev 5174 · base /editor/）
├── packages/
│   ├── diagram-core/    图表领域核心（所有者）：文档 Schema/迁移/命令/解析器/校验
│   ├── ui/              设计令牌与基础组件（所有者）
│   ├── analytics/       埋点客户端（白名单事件）
│   ├── api-client/      统一 API 客户端（†受控镜像，所有者=api 仓）
│   ├── types/           API 契约类型（†受控镜像，所有者=api 仓）
│   └── config/          共享 tsconfig + 版本号 + 运行时公共配置
├── docs/                ARCHITECTURE / DATABASE / SECURITY / DEPLOYMENT / 决策记录（ADR 正本）
└── scripts/             构建、校验、打包、版本同步
```

† 跨仓共享包按 ADR-027 治理：只在所有者仓修改，同变更集同步镜像，
工作区根 `scripts/check-contracts-sync.mjs` 校验。

## 快速开始

```bash
# 要求：Node ≥ 20，pnpm 11
pnpm install                      # 安装依赖
pnpm dev                          # 并行启动 Landing + 编辑器
```

| 服务           | 命令               | 地址                  |
| -------------- | ------------------ | --------------------- |
| Landing        | `pnpm dev:main`    | http://localhost:5173 |
| Diagram 编辑器 | `pnpm dev:diagram` | http://localhost:5174 |

云端保存 / 登录需要统一 API（digitalscopelab-api 仓，dev 端口 3000）；
编辑器对 API 地址的解析：dev 走 Vite 代理，生产走运行时 `config.js`（ADR-018）。

## 常用命令

```bash
pnpm lint                    # ESLint
pnpm format:check            # Prettier 校验
pnpm typecheck               # 全仓 TypeScript 严格检查
pnpm test                    # Vitest（diagram-core 领域核心 + 编辑器单测）
pnpm build                   # 双应用生产构建
pnpm verify                  # format:check → lint → typecheck → test → build
pnpm verify:production-build # 生产产物扫描（禁 localhost/mock/devCode，断言生产 API 地址）
pnpm version:sync            # 根版本号 -> packages/config
```

## 发布工件（ADR-026：每仓独立工件）

```bash
pnpm build
node scripts/package-source.mjs     # releases/digitalscopelab-source-v<ver>.tar.gz
node scripts/package-release.mjs    # releases/digitalscopelab-diagram-release-v<ver>.tar.gz
```

Diagram 发布工件包含双前端静态产物（含运行时 config.js，staging 模板防串环境校验）

- 硬审计（DB/env/私钥/node_modules/coverage/git 零容忍）。Nginx / PM2 / 备份等
  基础设施样例的锚点在 digitalscopelab-api 仓 `deploy/`。

## 测试与质量

- 领域核心（Schema/迁移/命令/解析器/避障几何）、编辑器单测、布局规模夹具
  （50-911 节点零重叠）——本仓 221 用例
- 每阶段门禁：format → lint → typecheck → tests → build 全过才提交

## 更多文档

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) / [DATABASE.md](docs/DATABASE.md) /
  [SECURITY.md](docs/SECURITY.md) / [DEPLOYMENT.md](docs/DEPLOYMENT.md)
- [docs/decisions/](docs/decisions/) —— 架构决策记录（ADR 001–027 正本；
  001–025 撰写于拆分前的 platform 时期，026/027 记录仓拆分与共享包契约）
- [CHANGELOG.md](CHANGELOG.md)
- 生态级文档：工作区根 `ECOSYSTEM_ARCHITECTURE.md`、`DEPLOYMENT_TOPOLOGY.md`
