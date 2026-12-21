# DigitalScopeLab Diagram

> **在线软件工程图表平台**
> 从源码与脚本一键生成专业图表，让架构表达更清晰、更高效。

[![Vue](https://img.shields.io/badge/Vue-3.5-42b883)](https://vuejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff)](https://vite.dev/)
[![Playwright](https://img.shields.io/badge/E2E-Playwright-2ead33)](https://playwright.dev/)
[![pnpm](https://img.shields.io/badge/pnpm-11-f69220)](https://pnpm.io/)

## 项目简介

**DigitalScopeLab Diagram** 是一站式在线软件工程图表平台，线上地址 `diagram.digitalscopelab.com`。它面向开发者、架构师与学生，提供从**源码/脚本输入**到**规范化图表输出**的完整工作流，覆盖需求分析、数据库设计、系统架构与详细设计阶段的常用图型。

平台采用 Vue 3 + TypeScript pnpm monorepo 组织：`apps/main-web` 负责产品落地页，`apps/diagram-web` 承担在线编辑器（路由基路径 `/editor/`），`packages/diagram-core` 沉淀图表领域模型、解析器、布局与校验等核心能力，并由统一的 API 提供账号与云同步能力。

## 核心特性

### 10 种图表 · 9 大分类

| 分类 | 图型 | 输入方式 | 亮点 |
|---|---|---|---|
| 数据库设计 | ER 图（Crow's Foot 与 Chen 两种记法） | SQL 脚本 | 自动解析表 / 字段 / 主外键 / 关系 |
| 面向对象设计 | UML 类图 | Java 源码 | 自动识别类、接口、继承、实现、关联、聚合、组合、依赖 |
| 需求分析 | UML 用例图 | 结构化文本 | 参与者、用例、包含 / 扩展关系 |
| 交互设计 | 时序图 | 文本脚本 | 生命线、激活条、`alt` / `opt` / `loop` 片段 |
| 流程建模 | 活动图 | 文本脚本 | 泳道、判断守卫条件 |
| 流程建模 | 流程图 | 脚本 | 节点 / 连线 / 分支结构 |
| 结构化分析 | 数据流图（DFD） | 文本脚本 | Yourdon / DeMarco 记法 |
| 系统架构 | 架构图 | 可视化 + 文本 | 20 个预设组件、分组 / 分层、协议标注 |
| 系统设计 | 功能模块图 | 文本 / 树形编辑 | 层级树结构、循环依赖检测 |

### 统一的编辑器体验

- **智能布线**：正交路由、自动避障，减少连线交叉与重叠
- **自动布局**：分层布局，节点规模从几十到上千均可稳定排布
- **三级校验**：语法、语义与结构三层校验，错误信息定位到具体元素
- **撤销 / 重做**：完整历史栈，编辑操作可回退
- **本地草稿**：基于 IndexedDB 自动保存，断网也不丢稿
- **云端保存**：接入统一 API，登录后可跨设备同步项目
- **多格式导出**：SVG（矢量清晰）、PNG（位图分享）、JSON（结构化存档）

### 账号与安全

- 接入 DigitalScopeLab 统一认证（手机验证码、密码登录、微信登录）
- 开发环境支持微信 Mock 登录；**生产环境强制禁用 Mock 登录**

## 技术栈

| 领域 | 选型 |
|---|---|
| 前端框架 | Vue 3（Composition API） |
| 语言 | TypeScript 5.9 |
| 构建 | Vite 8 |
| 路由 | Vue Router 4 |
| 图表核心 | 自研 `diagram-core`（解析器、布局、路由、校验） |
| 渲染 | SVG 渲染器 |
| 本地存储 | IndexedDB |
| 测试 | Vitest（221 条用例）+ Playwright E2E |
| 规范 | ESLint 10、Prettier、vue-tsc |
| 包管理 | pnpm 11（Node.js ≥ 20） |

## 仓库结构

```text
.
├── apps/
│   ├── main-web/              # 产品落地页（端口 5173）
│   └── diagram-web/           # 在线编辑器（端口 5174，基路径 /editor/）
├── packages/
│   ├── diagram-core/          # 图表领域模型、解析器、布局、路由、校验
│   ├── ui/                    # 共享 UI 组件
│   ├── analytics/             # 埋点
│   ├── api-client/            # 统一 API 客户端
│   ├── types/                 # 类型契约
│   └── config/                # 共享配置
├── docs/                      # 架构、数据库、部署、开发与 ADR
└── playwright.config.*        # E2E 配置
```

## 快速开始

> 环境要求：Node.js ≥ 20、pnpm ≥ 11。云端保存需要先启动 [`digitalscopelab-api`](https://github.com/damiaoloia5-ui/digitalscopelab-api)。

```bash
# 安装依赖
pnpm install

# 准备环境变量（按需）
cp .env.example .env
cp apps/diagram-web/.env.example apps/diagram-web/.env
cp apps/main-web/.env.example apps/main-web/.env

# 开发：并行启动全部应用
pnpm dev

# 仅启动落地页（5173）
pnpm dev:main

# 仅启动编辑器（5174，/editor/）
pnpm dev:diagram

# 类型检查
pnpm typecheck

# 单元测试
pnpm test

# 端到端测试
pnpm test:e2e

# 完整验证
pnpm verify

# 生产构建
pnpm build
```

### 常用脚本一览

| 脚本 | 作用 |
|---|---|
| `pnpm dev` / `dev:main` / `dev:diagram` | 开发服务器 |
| `pnpm build` / `build:staging` | 生产 / 预发构建 |
| `pnpm lint` / `format` / `format:check` | 代码规范与格式化 |
| `pnpm typecheck` | 全量类型检查 |
| `pnpm test` / `test:watch` | 单元测试 |
| `pnpm test:e2e` | Playwright 端到端测试 |
| `pnpm verify` | 完整验证链（格式 + Lint + 类型 + 测试 + 构建） |
| `pnpm verify:production-build` / `verify:release-config` | 校验生产构建与发布配置 |
| `pnpm package:source` / `package:release` | 源码包 / 发布包打包 |

## 质量与可靠性

- 单元测试 **221 条**，覆盖解析器、校验规则、布局与路由
- 布局回归夹具覆盖 **50 ~ 911 节点**规模的图，断言「零重叠」
- E2E 覆盖登录、编辑、保存与导出等关键用户路径
- `verify` 一键串联格式、Lint、类型检查、单元测试与构建

## 文档导航

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — 系统架构
- [`docs/DATABASE.md`](docs/DATABASE.md) — 数据模型
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) — 开发指南
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — 部署说明
- [`docs/SECURITY.md`](docs/SECURITY.md) — 安全说明
- [`docs/PROJECT_PLAN.md`](docs/PROJECT_PLAN.md) — 项目规划
- [`docs/DEVLOG.md`](docs/DEVLOG.md) — 开发日志
- [`docs/decisions/`](docs/decisions/) — 架构决策记录（ADR）

## DigitalScopeLab 生态

| 仓库 | 角色 |
|---|---|
| [digitalscopelab-main](https://github.com/damiaoloia5-ui/digitalscopelab-main) | 品牌官网 |
| [digitalscopelab-admin](https://github.com/damiaoloia5-ui/digitalscopelab-admin) | 管理后台 |
| [digitalscopelab-api](https://github.com/damiaoloia5-ui/digitalscopelab-api) | 统一后端 |
| [digitalscopelab-diagram](https://github.com/damiaoloia5-ui/digitalscopelab-diagram) | 在线绘图（本仓库） |
| [digitalscopelab-blog](https://github.com/damiaoloia5-ui/digitalscopelab-blog) | 博客系统 |
| [digitalscopelab-intelligence](https://github.com/damiaoloia5-ui/digitalscopelab-intelligence) | 情报平台 |
| [digitalscopelab-open](https://github.com/damiaoloia5-ui/digitalscopelab-open) | 开源中心 |
| [digitalscopelab-tools](https://github.com/damiaoloia5-ui/digitalscopelab-tools) | 开发者工具箱 |
| [digitalscopelab-yanxi](https://github.com/damiaoloia5-ui/digitalscopelab-yanxi) | 研析考研平台 |
| [ambient-translate](https://github.com/damiaoloia5-ui/ambient-translate) | 语境翻译 |
| [InkRealm](https://github.com/damiaoloia5-ui/InkRealm) | 墨境小说创作台 |

## 项目状态

- 当前版本：`v0.13.0`
- 维护状态：持续迭代中
- 许可证：未提供开源许可证文件，保留所有权利。

## 贡献与反馈

欢迎通过 Issue 提交问题或功能建议；PR 请确保类型检查、单元测试与 E2E 通过。

---

© DigitalScopeLab. All rights reserved.
