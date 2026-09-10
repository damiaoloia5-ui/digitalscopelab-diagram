# DigitalScope Diagram 深度审计与实施决策

审计日期：2026-09-10（Asia/Shanghai）。范围：本地当前工作树；报告完成不代表产品通过发布验收。

**AUDIT COMPLETE · PLANNING COMPLETE · ZCODE HANDOFF READY**

建议：进入分阶段本地修复，暂不进入腾讯云 Staging。本轮没有正式修复、部署、数据库操作、生产配置修改或 Git push。

## 阅读顺序

1. [缺陷与证据](04-diagram-defects.md)：先了解已确认的失败。
2. [实施路线](08-implementation-roadmap.md) → [ZCode 任务](09-zcode-handoff.md) → [验收矩阵](10-acceptance-matrix.md)：下一轮执行正本。
3. [架构](01-repository-architecture.md)、[基线](02-current-baseline.md)、[引擎设计](03-diagram-engine-analysis.md)、[测试策略](05-test-strategy.md)、[产品审计](06-ui-ux-product-audit.md)、[生态与 SEO](07-ecosystem-seo-plan.md)。

## 决策所依据的事实

- Diagram `main`，HEAD `c456403373edc4ec01db1721adf3e08d89b9cfcb`；开始已有 **35 个暂存文件**。基线针对 HEAD 加这些改动的工作树，不能只用 HEAD 复现。初始 index tree 为 `308b3d6a0be320268277a52bb9ab5477cc253c1f`。
- 安装、lint、typecheck、228 项现有测试、两应用生产 build、构建配置验证均通过；没有可用的仓内正式浏览器 E2E /视觉回归流水线。
- 新增的独立调查回归断言运行 **9 项：7 失败、2 通过**。失败是真实行为断言，不是人为把失败标为成功。测试环境的一处选择器错误已纠正后重跑。
- 九种图都进行了真实 Chromium 页面和 SVG 检查，完成 27 次 SVG/PNG/JSON 下载和九次 JSON 再导入冒烟。下载成功不代表图正确：Sequence SVG 宽度仅 **96**，PNG **192×1124**；Chen 预览导出的却是表格式 ER。
- 20/50/100/200 规模，七类 graph + ER 共 32 组记录；另有四组 Sequence 消息规模记录。架构图非容器重叠对数为 **15/66/145/308**。这组结果说明“快”与“布局正确”必须分开验收。
- 原产品跟踪文件未被本轮修改；前后 SHA-256 和原暂存区保护见 [快照](evidence/final-snapshot.json)。审计代码全部标注 `INVESTIGATION ONLY`。

## 十大问题的直接答案

| 问题                    | 结论                                                                                                                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1 真实架构             | 独立 Diagram pnpm monorepo：Landing + Editor 两个 Vue/Vite SPA、六个包。自有文档语义/Parser + ELK 节点布局 + 自有路由 + SVG。ER、Sequence、通用 graph 三条编辑链；API/Admin/apex Main/Blog 在其他仓。                  |
| Q2 测试通过为何仍有 Bug | 纯函数输入往往已带 positions；测试没有经过“示例 → store 命令 → Vue DOM → 点击/导出”整条链。时序导出测试只断言高度，没有断言宽度。happy-dom 不能代替浏览器字体、指针捕获和 SVG 几何。                                   |
| Q3 核心技术债           | 第一层是 State 和交互阻塞；系统性债务是 Geometry、尺寸测量、图种专用 Layout 与 Export 不共享最终几何。Parser 有方言边界，但无法解释按钮失效、空坐标、导出裁切。                                                        |
| Q4 可以共享什么         | 字体测量、坐标变换、形状边界求交、端口、边路径/标签几何、bounds、导出、命令/草稿生命周期和测试工具。共享基础能力，不抹掉不同图种语义。                                                                                 |
| Q5 必须独立的布局       | Sequence 时间轴、Chen 实体—关系—属性、Functional Module 树、Activity 泳道、Architecture 分组；ER 表字段端口、UML 类关系、Flowchart 决策与回边、DFD 数据流层级、Use Case 边界也要各自策略配置。                         |
| Q6 Chen 是否实现        | 存在真实投影、独立 Canvas、布局和设置，属于半实现。鼠标入口被父画布截获；键盘可进入。弱实体双框被覆盖、识别关系投影恒 false、全参与画成粗线、复合属性父子关系未渲染，导出仍走 relational。不能宣称完整正式 Chen 支持。 |
| Q7 是否换库             | **当前没有证据支持更换整套库。** ELK 已提供端口、正交边、标签和复合图能力，现适配器主要只取 x/y，随后重新路由。优先用好现有库；只有同一夹具的质量/耗时对照证明确实不足才做局部替换 ADR。                               |
| Q8 首页缺什么           | 图种入口、真实输入输出示例、清晰生成/手绘能力区分、模板/语法帮助、用途说明、导出与本地隐私边界、产品 FAQ；目前工程原则、RC、API/Admin、仓库技术栈占据产品内容。                                                        |
| Q9 ZCode 顺序           | 测试与本地隔离 → ER 点击/撤销及 Sequence 写回 → 字体/几何/导出 → 各图种布局与正式语义 → 产品壳与双语 → SEO/生态契约 → 完整 Local Gate。                                                                                |
| Q10 何时进 Staging      | [10](10-acceptance-matrix.md) 所有强制项通过：无 P0/P1、基础检查、集成/E2E、九类十表示图回归、视觉、导出、i18n、首页措辞和 SEO；每项绑定当前 commit、环境、输入和证据。未执行不等于通过。服务器仍需下一阶段明确授权。  |

## 证据等级与边界

`CONFIRMED` = 本地运行/DOM/几何实验直接确认；`HIGH CONFIDENCE` = 可定位的代码路径，尚未覆盖完整 UI 夹具；`UNKNOWN` = 缺少原输入或本地依赖服务。详见缺陷表。

用户所述“粉色 UML 类框箭头脱离”没有原始文档，本轮默认白色样例未复现同一外观；已复现通用路由的高并行端点越界，不把两者未经验证地等同。Flowchart 默认例没有斜线，但同一路由的近对齐夹具与 Activity/DFD/功能结构实例有斜线。没有发现本轮范围内 P0，不等于完成全生态安全扫描。

早期页面探测发现本地页面加载 public-config 后自动尝试读取生产 API；已记录的读取请求失败；没有执行账户登录、云端图文保存或数据库操作。遥测也使用同一生产API基址，初期记录不足以证明所有自动遥测的接收状态。后续脚本统一在导航前阻断非 localhost 请求。云端 CRUD、生产可达性和数据库集成未验收。

保留 Vue、Pinia、ELK、v2 文档模型及 v1/旧 Sequence 迁移；按任务小范围调整，禁止为了审计中的建议直接同时重写全仓。ELK 能力依据：[官方 Layered 文档](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)。
