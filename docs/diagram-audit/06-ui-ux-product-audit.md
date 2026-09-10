# 06 首页与工作台产品审计

## 当前用户看到什么

真实截图：[中文首页](screenshots/landing-zh-CN.png)、[英文首页](screenshots/landing-en-US.png)、[移动首页](screenshots/landing-mobile.png)。当前hero已经展示真实ER输出截取和“9类10图”的大致能力，不是空壳；但版本号、RC、api /health、monorepo/vue/express/prisma、工程原则、统一API/Admin占用大量空间。它们回答工程交付状态，没有帮助用户选择图种并完成任务。

代码：`apps/main-web/src/pages/HomePage.vue`、`components/HeroDemoWindow.vue`、`layouts/PublicLayout.vue`、`locales/zh-CN.ts`与`en-US.ts`。这些文件已在用户暂存区，本轮没有修改。

## 首页目标与信息架构

建议中文定位：“从 SQL、Java 和脚本，生成清晰的软件工程图。”英文：“Turn SQL, Java and scripts into clear software diagrams.” 副文明确还支持手绘五类图；不写“任意描述/十种图都能自动生成”，不承诺未通过验收的无碰撞/完整Chen。

目标顺序：

1. 导航：产品标识、图种、模板、使用指南、中文/English、打开编辑器；DigitalScopeLab品牌链接保持明确。
2. Hero：具体价值、真实输入→输出示例、主CTA“试用SQL示例”，次CTA“选择图种”。不要求先登录。
3. 图种选择：九类型十表示卡片，每项标注“SQL/Java/脚本生成”或“手绘编辑”，直接进对应工具。
4. 三步上手：生成型=粘贴/生成/调整导出；手绘型=选模板/添加连接/导出，按能力显示。
5. 场景：数据库设计、系统结构说明、交互流程、课程/项目报告；用真实示例，不虚构客户数或评分。
6. 功能说明：编辑、自动布局、PNG/SVG/JSON、本地草稿；云保存必须说明需登录和可用状态。
7. 模板与学习入口：可复制输入、语法限制、符号解释、常见错误；文档路径实际存在才公开链接。
8. FAQ：支持的SQL/Java子集、Chen区别、本地处理边界、导出格式、草稿与云保存、移动端能力。
9. 页脚：帮助、隐私、条款、更新日志、DigitalScopeLab、Blog相关教程；工程细节放开发日志。

RC状态在未过Gate前可保留克制说明，不能为了“正式产品文案”隐瞒未完成。完成Gate后移出hero，版本放更新日志。API/Admin应为内部系统入口，不在公开产品卡片与画图能力混列。

## 类型入口与工具页

| 类型              | 正确CTA / 编辑页                                    | 页面说明要点                                   |
| ----------------- | --------------------------------------------------- | ---------------------------------------------- |
| ER                | `/editor/sql-to-er-diagram`，默认relational         | SQL方言、PK/FK、双表示法；Chen未过Gate前标限制 |
| Chen ER           | 同工作台显式选择notation=chen（需实现安全入口参数） | 概念ER与表图区别、扩展符号、不从SQL臆造语义    |
| UML Class         | `/editor/diagram/uml-class`                         | Java子集和六种关系                             |
| Sequence          | `/editor/diagram/uml-sequence`                      | DSL语法、消息/片段示例、当前不支持的语法       |
| Use Case          | `/editor/diagram/uml-use-case`                      | 手绘、actor/系统边界/include/extend            |
| Activity          | `/editor/diagram/uml-activity`                      | 手绘、泳道/分支/并行                           |
| Flowchart         | `/editor/diagram/flowchart`                         | 自有DSL，不冒充Mermaid                         |
| DFD               | `/editor/diagram/dfd`                               | 手绘、数据流语义、层级限制                     |
| Architecture      | `/editor/diagram/architecture`                      | 手绘、分组/服务/存储                           |
| Functional Module | `/editor/diagram/functional-module`                 | 手绘、树形分解/层级                            |

“工具内容页”与“沉浸编辑页”可以分离：前者可索引且包含介绍/示例/FAQ，CTA打开后者。编辑器不应为SEO而塞长文挤占画布，也不要把一份图种说明复制成十份仅换标题的薄内容。

## 工作台问题与具体改法

| 当前问题                                  | 证据位置                                                             | 下一轮改法 / 验收                                                                              |
| ----------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 手绘页仍有大source textarea与禁用生成按钮 | GraphEditorShell MANUAL_TYPES、五个manual配置，截图功能结构/Activity | capability驱动壳：默认palette+模板+canvas+inspector；生成型保留source。手绘页无误导生成入口    |
| 状态分散在上下工具栏，多种导出平铺        | GraphEditorShell、SequenceEditorShell、SqlToErPage                   | 主操作生成/布局/导出/保存分组，导出菜单一次选择格式/透明/倍数；布局期间有明确忙碌状态          |
| 图种发现弱，顶导航固定“SQL→ER工作台”      | layouts/DiagramLayout.vue                                            | 当前类型标题+图种切换器；切换前确认未保存语义，保留各类型草稿                                  |
| 空白与示例文档入口关系不清                | source/sample按钮                                                    | 空态提供“使用示例/开始空白”，生成型提供可执行样例，手绘型有palette引导                         |
| 校验通过与视觉错误同时出现                | 默认Sequence/Activity仍显示通过                                      | 分semantic diagnostics与layout diagnostics；不能用semantic通过文案暗示图形交付正确             |
| 移动Sequence溢出106px                     | R07；390截图                                                         | ≤768px source/inspector改抽屉或标签页，toolbar不竖排挤画布；390px无横向页面溢出，触控目标≥44px |
| 画布fit不能覆盖Chen全部内容               | D09                                                                  | 全scene bounds+当前可视尺寸；折叠侧栏后重新fit时不丢用户zoom意图                               |
| direction更改后要再点layout               | 实际交互记录                                                         | 文案说明“布局方向”，或变更后显式触发布局；作为一次可撤销命令，测试旧图保持                     |
| 错误无法指导下一步                        | Parser和layout诊断分散                                               | Source行列定位、未知语法解释、保留上次成功图；导出失败可重试，不伪装成功toast                  |
| English中新节点仍用中文默认名             | DFD新增“过程”，core defaults/type-config                             | locale-aware默认标签，id/kind保持稳定；用户已有中文内容不得自动翻译                            |

浅色画布/grid、主按钮蓝色、警告/错误状态已有基础。先修尺寸/布局/交互，再统一tokens；本轮没有重新设计或覆盖生产页面。下一轮先做隔离可点击preview并用真实图例验证信息层级，然后小范围接入。

## 可访问性与信任

现有skip link、button、SVG role/aria-label有基础，但不能据此宣布全站可访问性通过。下一轮测键盘工具栏、焦点可见、禁用状态原因、弹窗焦点返回、图元素可识别名称、缩放200%与对比度（正文≥4.5:1，控件边界≥3:1）；颜色不是唯一错误标识。

隐私文案区分“解析与画图在浏览器完成”和“登录/云保存/分析请求可能联网”。本轮发现本地runtime会尝试生产API，不能写成全站完全离线；游客本地可用应由禁网E2E证明。上传内容/日志不得携带SQL或图文正文作分析事件。

模板必须是仓内真实可运行的SQL/Java/DSL或JSON；点击后成功生成且导出验收通过。社区、AI生成、团队协作、实时协同、丰富主题库、付费方案若无实现，不添加营销按钮。图表错误修复前不要将“语义正确、无重叠”作为首页保证。
