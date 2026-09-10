# 09 ZCode 实施交接正本

状态：**ZCODE HANDOFF READY**。只定义下一轮本地开发，不继续部署。先读00、02、04、08、10；当前HEAD加35项用户暂存才是审计版本，不能checkout纯HEAD后假定结果一致。

通用限制：不覆盖/提交用户预先暂存，不push、不tag、不改生产配置/DB、不跨仓import、不新建Admin、不重写文档格式；每任务同时提交测试。路径规则：apps/、packages/、docs/、tests/开头相对Diagram仓根；stores/、services/、components/、graph/、pages/、locales/开头统一相对apps/diagram-web/src/；core/表示packages/diagram-core/src/。标“新增”为建议文件，当前不存在。每项完成绑定实际commit与验收证据。

## T01 本地隔离与正式回归入口

- **TASK ID**: T01
- **Objective**: 建立可复现的本地测试入口，阻断开发/测试误访问生产API。
- **Why**: 当前全绿单元测试漏掉真实交互；本地runtime会覆盖.env。
- **Current behavior**: 仓无正式Playwright套件，审计runner在隔离工具目录；config.js production值被dev页面读取。
- **Expected behavior**: 固定Node/pnpm/browser/fonts，test:e2e读取本地fixture；任何非本地API请求使测试失败；生产config保持正确独立。
- **Root cause**: `packages/config/src/public-env.ts` runtime优先；两app index.html直接载入public/config.js；测试仅Vitest。
- **Files**: package.json、独立新增playwright.config.ts/tests/e2e；两app vite.config.ts及public/config.js读取策略（只改本地dev注入）；迁移docs/diagram-audit/evidence/regressions.spec.mjs；共享契约确需改动时到api所有者仓另列范围。
- **Symbols**: resolvePublicConfig、Vite defineConfig、R01–R09。
- **Implementation approach**: 正式安装受控测试依赖；固定浏览器；dev服务提供独立local runtime或测试route fulfillment；测试使用WebServer启动两个app；以pageerror/request和observable ready为信号。保存原红基线。
- **Do NOT change**: 生产API域名、线上config、用户.env、数据库、原始审计证据；不把全部请求静默mock成成功。
- **Tests**: 原228tests；R01–R07红、R08/R09绿；dev config优先级unit；阻断外网断言；断网游客画图。
- **Acceptance criteria**: A01/A02/A03；新机器按README命令可运行，缺工具有修复说明，失败报告指向fixture。
- **Dependencies**: 无；先保护当前Git状态。
- **Risk**: dev/prod配置优先级改动可能影响发布；优先只在dev server注入。
- **Rollback**: 回退本任务测试/config-dev提交，保留生产config与审计快照；不删除用户依赖目录。

## T02 ER 点击、撤销与事件边界

- **TASK ID**: T02
- **Objective**: 所有ER工具栏按钮鼠标/键盘可用，undo/redo实际恢复文档。
- **Why**: D01/D02阻断基本编辑，不能等引擎重构才修。
- **Current behavior**: root捕获button指针，Chen鼠标无效；undo只改stack flags。
- **Expected behavior**: 点击执行一次；背景拖动仍pan；undo/redo恢复semantic/views。
- **Root cause**: ErCanvas.onPointerDown泛化背景判定；editor.undo/redo未赋值next。
- **Files**: apps/diagram-web/src/components/er/ErCanvas.vue:125；stores/editor.ts:122、131；新增ER store/interaction测试。
- **Symbols**: onPointerDown、onPointerUp、undo、redo、syncStackFlags。
- **Implementation approach**: interactive-target guard与toolbar事件边界；限定capture生命周期；将stack返回值写回document并校正selection；保持一操作一命令。
- **Do NOT change**: SQL Parser、ER semantic、原快捷键约定、云保存逻辑。
- **Tests**: R01/R02转绿；所有toolbar鼠标/Enter/Space；move/layout/notation/delete undo/redo；textarea焦点及pointercancel。
- **Acceptance criteria**: A04/A05；无误pan、双执行、按键吞噬；原文档内容可完全恢复。
- **Dependencies**: T01。
- **Risk**: 事件stop范围过大可能破坏节点拖动或滚轮；逐输入方式验证。
- **Rollback**: 只回退ER事件/store小提交，不回滚文档或用户历史。

## T03 Sequence 空布局写回与异步状态

- **TASK ID**: T03
- **Objective**: fresh sample/generate/import均得到完整参与者坐标。
- **Why**: D03使所有参与者叠在同一点。
- **Current behavior**: 纯layout输出4坐标，store仍0。
- **Expected behavior**: 每个semantic participant有finite x/y；一次layout可undo/redo；旧布局不覆盖新文档。
- **Root cause**: sequence-editor.applyAutoLayout的command只遍历旧positions。
- **Files**: stores/sequence-editor.ts:203、211、510、714；新增sequence-editor.integration.test.ts（建议）；tests/e2e/sequence.spec.ts。
- **Symbols**: applyAutoLayout、loadSample、generateFromSource、importDocument、applyCommand。
- **Implementation approach**: next map完整写入，revert恢复原map包括缺失key；layout request绑定document revision；先完成再fit。不要在renderer补默认x分散。
- **Do NOT change**: Sequence时间顺序、JSON type/version、旧草稿key、Parser语法。
- **Tests**: R03转绿；empty/partial positions；重复布局幂等；追加/删参与者；layout中import/undo；保存再导入。
- **Acceptance criteria**: A06；四个参与者四个有效位置；坐标恢复和dirty状态正确。
- **Dependencies**: T01。
- **Risk**: revert仅还原x会残留新key；验证整个map。
- **Rollback**: 回退store提交；仍保留用户原始JSON和草稿，不清IndexedDB。

## T04 字体测量与图形尺寸契约

- **TASK ID**: T04
- **Objective**: 统一实际文字测量、shape size和SVG字体。
- **Why**: D05/D06影响所有图种和导出。
- **Current behavior**: font属性无效；多处按字符常数计算；时序ASCII也被双计宽。
- **Expected behavior**: 同font token测量和绘制，多行按最长行，长文字有明确换行规则。
- **Root cause**: graph-measure、sequence测量与node views分散，renderer继承全局字体。
- **Files**: services/graph-measure.ts；services/graph-layout.ts:258；components/graph/ClassNodeView.vue、FlowchartNodeView.vue、node-views.ts:20、OrthogonalEdgeLayer.vue；components/sequence/SequenceCanvas.vue；新增geometry/text-measure.ts、render/font-tokens.ts。
- **Symbols**: measureGraphElement、measureSequenceParticipantBox、textWidth/textWidthOf、label。
- **Implementation approach**: TextMeasurer接口+browser Canvas实现+deterministic fake；font-ready缓存失效；有效font-family/size/weight；统一TextRunGeometry和padding。先类图/时序试点再所有图。
- **Do NOT change**: 用户文字、ID、正式符号含义；不得截断导出来掩盖溢出。
- **Tests**: R05；CJK/English/混排/emoji/多行/无空格长词；浏览器getBBox在分配区域内；standalone SVG字体一致。
- **Acceptance criteria**: A07；文字无盒外溢出，测量与实际关键bbox误差≤1px或记录字体舍入容差。
- **Dependencies**: T02/T03，避免把状态Bug误当measurement。
- **Risk**: 新尺寸改变现有布局与golden；先几何审查再批准新截图。
- **Rollback**: 按类型撤回adapter；semantic不变，旧positions可继续读。

## T05 共享场景 bounds 与一致导出

- **TASK ID**: T05
- **Objective**: screen/fit/SVG/PNG使用同revision的完整场景几何。
- **Why**: D04/D05及生成中导出竞争导致裁切与字体变化。
- **Current behavior**: Sequence空elements导出96宽；generic clone无字体样式；nodes/routes/text bounds不完整。
- **Expected behavior**: 全部shape/text/markers/containers纳入bounds，导出与预览内容相同。
- **Root cause**: graph-export.computeGraphBounds按generic elements循环；export独立再估算；shell允许布局未稳定导出。
- **Files**: services/graph-export.ts:36、96、131；services/export.ts:44、76；components/sequence/SequenceEditorShell.vue:121；components/graph/GraphEditorShell.vue:218；stores/* fitView；新增render/scene.ts、services/export-scene.ts。
- **Symbols**: computeGraphBounds、buildExportSvg、currentSvgText、fitView、downloadPng。
- **Implementation approach**: sequence bounds先明确实现；逐类构建immutable scene；reset viewport仅在export视图；inline font/样式；layout忙时等待/禁用，PNG上限和错误反馈；JSON保留semantic。
- **Do NOT change**: SVG/PNG/JSON文件兼容、透明与倍率选项、用户当前zoom、源文本。
- **Tests**: R04；九类十表示完整导出；长名称/负坐标/self-loop/fragment；独立SVG重开；PNG alpha/尺寸；JSON全内容roundtrip；slow-layout即时点击导出。
- **Acceptance criteria**: A08/A09/A10；Sequence宽度包住最右参与者；无裁切、无字体变化、无选择框混入。
- **Dependencies**: T04；Chen adapter在T08接入，T05定义契约。
- **Risk**: 克隆CSS丢失、marker/id冲突、超大PNG；逐图输出对照。
- **Rollback**: 每类导出adapter独立回退，保留原JSON导出；不用重新保存所有用户文档。

## T06 Ports、正交路由与ELK适配

- **TASK ID**: T06
- **Objective**: 路径端点、正交段、障碍和标签约束可验证。
- **Why**: D10共用路由影响多种图；后置lane偏移会破坏端点。
- **Current behavior**: 近对齐两点连斜线；高并行边整体偏移离开盒；ELK边路径丢弃。
- **Expected behavior**: 正确shape ports；所有orthogonal段满足dx≈0或dy≈0；无无声穿盒。
- **Root cause**: routeOrthogonal阈值捷径、applyLane后置偏移、flat无ports/label布局输入。
- **Files**: services/graph-edge-routing.ts:67、146、263、305、388；services/graph-layout.ts:35；components/graph/OrthogonalEdgeLayer.vue；新增geometry/ports.ts、layout/elk-adapter.ts。
- **Symbols**: routeGraphEdge、anchorOf、routeOrthogonal、applyLane、edgeLabelPoint、layoutLayered。
- **Implementation approach**: shape boundary intersection；先分lane/port再route；接收ELKsections，复验geometry；保留受约束fallback和失败diagnostic。ER字段路由保持专用adapter。
- **Do NOT change**: UML/DFD/contains语义，不把所有边统一箭头；不更换整个图库。
- **Tests**: R06；5px近对齐反例；10并行；四形状/四方向；自环/逆向/障碍；label冲突；seeded性质测试。
- **Acceptance criteria**: A11/A12；端点/marker-tip距边界≤1px，正交ε0.01，未声明碰撞0。
- **Dependencies**: T04；scene接口与T05保持一致。
- **Risk**: 路由质量和耗时回退；同fixtures记录before/after，不以速度牺牲正确性。
- **Rollback**: adapter可逐类型切回旧实现用于诊断，但未过Gate的类型不能标发布就绪。

## T07 Chen 语义与投影完整性

- **TASK ID**: T07
- **Objective**: 明确Chen扩展方言并让正式语义可表达、可保存、可投影。
- **Why**: D08不是调色问题，SQL无法推导所有概念语义。
- **Current behavior**: identifying恒false；compositeParentId不形成显示层级；AUTO折叠需进一步约束。
- **Expected behavior**: weak/identifying/key/multivalue/derived/composite/participation/cardinality有明确来源与限制。
- **Root cause**: document/chen.ts投影只覆盖部分语义，二元关系与关联表启发式混合。
- **Files**: packages/diagram-core/src/document/chen.ts:59、84、238；semantics.ts；对应schema/validation/migrate；chen.test.ts；ER属性检查器（定位实际承载组件后小改）。
- **Symbols**: projectChen、isPureJunction、fieldToChenAttribute、junctionDecisions、ChenRelationship/ChenAttribute。
- **Implementation approach**: 先写扩展方言ADR和fixtures；最小兼容字段扩展，未知不猜；AUTO保守处理第三FK/多payload；用户override可undo；必要版本迁移保留id。
- **Do NOT change**: relational图含义、SQL AST、旧文档可读性；不把三元关系偷偷折成二元。
- **Tests**: 所有正式符号semantic/project单测；1:1/1:N/M:N；AUTO/KEEP/CONVERT；3FK；v1/v2 roundtrip。
- **Acceptance criteria**: A13；无丢失字段/关系，推断与显式设置可区分；unsupported明确诊断。
- **Dependencies**: T06接口；可在其后独立纯core实施。
- **Risk**: 概念模型扩展破坏序列化；schema变更先提供迁移夹具。
- **Rollback**: 回退投影/UI能力但保留可读扩展字段；不得批量降级改写用户文件。

## T08 Chen 形状、布局、交互、导出

- **TASK ID**: T08
- **Objective**: Chen在独立表示法中可操作且正式输出正确。
- **Why**: D07/D08/D09使当前“Chen支持”不完整。
- **Current behavior**: layout关系节点孤立，LR/TB参数相同输出；双框被覆盖；attributes缺拖动id；导出表式ER。
- **Expected behavior**: incidence图布局，正确双线/双框，完整fit和所有元素拖动，Chen SVG/PNG与预览一致。
- **Root cause**: computeChenLayout输入/坐标契约错误；ChenCanvas绘制顺序和事件stop；导出未按notation分派。
- **Files**: services/chen-layout.ts:30；components/er/ChenCanvas.vue:101、204、231、253；stores/editor.ts:205、315、352；pages/SqlToErPage.vue；services/export.ts。
- **Symbols**: computeChenLayout、chenBounds、previewTransform、onPointerDown、applyChenLayout、fitView、projectChen。
- **Implementation approach**: entity→relationship→entity边；方向映射RIGHT/DOWN；尺寸适配；属性局部布局+碰撞修整；真正嵌套双框/同心椭圆/双平行参与线；统一id事件和scene export。
- **Do NOT change**: 表示法切换时原semantic及两套view；不能将Chen永久转relational保存。
- **Tests**: 点击/拖所有shape；LR/TB确实改变主轴；正式符号DOM/视觉；fit全内容；Chen三格式导出重开；undo/redo。
- **Acceptance criteria**: A14/A15；D07–D09关闭，Chen不再列半实现；十表示导出Gate通过。
- **Dependencies**: T02/T05/T07。
- **Risk**: 旧Chen位置与新shape尺寸不一致；保留旧view，显式自动布局再升级视觉。
- **Rollback**: 回退Chen专属提交；原relational和JSON完全保留，不删除Chen view数据。

## T09 Sequence 测量驱动时间轴

- **TASK ID**: T09
- **Objective**: 长名称/消息/片段不相互遮挡，时间语义保持正确。
- **Why**: 修复D03只恢复基本坐标，D06仍存在。
- **Current behavior**: 中心间距190、消息行64、fragment固定header，长文字越界。
- **Expected behavior**: 头盒与消息约束共同决定x，事件行高/嵌套片段决定y。
- **Root cause**: graph-layout.ts固定常数，SequenceCanvas重复估算文字/框。
- **Files**: services/graph-layout.ts:198–275；components/sequence/SequenceCanvas.vue:31；stores/sequence-editor.ts；新增layout/strategies/sequence.ts；必要时core sequence.ts/sequence-parser.ts。
- **Symbols**: layoutSequenceDocument、measureSequenceParticipantBox、sequenceMessageY、centerXOf、renderedFragments。
- **Implementation approach**: 03的尺寸约束与事件布局；activation按消息锚定；self-call/fragment bounds统一；当前不支持语法先明确报错，增加else/note必须独立语义+迁移。
- **Do NOT change**: 消息order含义、participant id、水平拖动约定；不得用任意graph layout代替时间轴。
- **Tests**: 长名称夹具；2/10/20参与者；200消息；self-call/sync/async/return；嵌套activation/alt/opt/loop；非法引用；fit/export。
- **Acceptance criteria**: A16；头盒/消息/guard无裁切，时间顺序严格，activation/fragment包含正确事件。
- **Dependencies**: T03/T04/T05。
- **Risk**: 升级DSL范围过大；先现有语义正确，再单独扩语法。
- **Rollback**: 策略独立回退；保留原source/semantic/positions，不强制重新解析用户图。

## T10 UML 类图边界与六关系

- **TASK ID**: T10
- **Objective**: 验证并修正类框尺寸、六关系端点与marker。
- **Why**: 用户原粉色案例UNKNOWN，但通用几何反例已确认；必须用证据推进。
- **Current behavior**: 基础style映射存在，默认白框未重现原案例；成员尺寸/字体和并行端点有风险。
- **Expected behavior**: 三段类盒读得全，六关系方向与marker准确贴边。
- **Root cause**: shared ports/字体和marker边界契约不完整；原案例确切根因仍需fixture。
- **Files**: components/graph/ClassNodeView.vue；OrthogonalEdgeLayer.vue；services/graph-measure.ts:24；graph-edge-routing.ts:113；core/uml/class-parser.ts（仅真实Parser缺陷才改）。
- **Symbols**: measureClassElement、classEdgeStyle、routeGraphEdge、marker definitions。
- **Implementation approach**: 建六关系四方向与长成员夹具，测marker tip；修共享adapter使用，保持整体端菱形/父端三角；为原截图提供可导入复现场景。
- **Do NOT change**: 因粉色外观猜测关系含义，不重写Java Parser或换全图颜色。
- **Tests**: association/dependency/inheritance/realization/aggregation/composition；drag/zoom/export；泛型/长方法/static/abstract。
- **Acceptance criteria**: A17；所有端点误差≤1px，语义标记方向正确；原案例有输入后再关闭其UNKNOWN。
- **Dependencies**: T04/T06。
- **Risk**: marker refX或diamond方向调整可能反转语义；对照显式source/target断言。
- **Rollback**: 单独回退marker/view提交，保留Parser和文档。

## T11 Flowchart 正交分支与回边

- **TASK ID**: T11
- **Objective**: 流程图决策/回边/文字在规范正交通道中布局。
- **Why**: 默认例未失败不代表共享近对齐/并行路由安全。
- **Current behavior**: layered+通用router；未强制分支标签避让和特殊shape端口。
- **Expected behavior**: 胶囊/矩形/菱形/平行四边形贴边连接，分支label不挡线，回边可追踪。
- **Root cause**: 通用layout无label尺寸与分支约束；near-aligned shortcut。
- **Files**: components/graph/FlowchartNodeView.vue；services/graph-layout.ts、graph-edge-routing.ts；新增layout/strategies/flowchart.ts；core/uml/flowchart-parser.ts及测试。
- **Symbols**: parseFlowchartScript、measureFlowchartElement、layoutLayered、routeGraphEdge。
- **Implementation approach**: TB默认rank/decision端口与外侧feedback通道；合法循环保持；补语法diagnostics，明确非Mermaid。
- **Do NOT change**: 用曲线掩盖错误、把合法循环禁掉、把现有DSL静默改语法。
- **Tests**: 5px反例、decision两分支长label、自环/反馈、4形状、无效/孤立/多终点；SVG/PNG。
- **Acceptance criteria**: A18；所有orthogonal段满足ε，无文字/无关节点穿越，起止/guard语义正确。
- **Dependencies**: T04/T06。
- **Risk**: 强制DAG破坏真实循环；保留feedback edges。
- **Rollback**: 回退专用策略，原DSL与JSON仍可读。

## T12 DFD 数据语义与标签布局

- **TASK ID**: T12
- **Objective**: 过程/存储/外部实体的数据流清楚且层级标识真实。
- **Why**: D11标签重叠，Context下样例语义混合。
- **Current behavior**: flow标签放同段中点，circle按矩形端口；level仅字段。
- **Expected behavior**: 双向流分通道，编号/名称分行；Context与分解层能力准确。
- **Root cause**: label不参与layout，DFD缺专有约束及边界求交。
- **Files**: graph/type-config-extra.ts:109；components/graph/node-views.ts:188；GraphEditorShell.vue:291；core DFD validation；新增layout/strategies/dfd.ts。
- **Symbols**: dfdTypeConfig、DfdNodeView、measureDfdElement、setDfdLevel、edgeLabelPoint。
- **Implementation approach**: 固定DFD方言；角色/流约束，分通道+label size；真实circle ports；Context一过程fixture，未实现跨层模型前标限制。
- **Do NOT change**: 将数据流改成UML控制流；仅改level标签冒充分解能力。
- **Tests**: 当前样例重叠反例；反向/并行flow；长编号/名称；entity/store非法直连；Context/Level1/2及平衡。
- **Acceptance criteria**: A19；标签重叠0、圆端点贴边、语义diagnostics准确。
- **Dependencies**: T04/T06。
- **Risk**: 方言混用/层级模型扩大schema；先ADR限定分解能力。
- **Rollback**: 只回退DFD策略/文案；保留原level字段与用户内容。

## T13 Activity 泳道与Use Case边界

- **TASK ID**: T13
- **Objective**: 两种UML手绘图具有正确分区和关系语法。
- **Why**: D14当前泳道覆盖；D15边界/association不应服从通用默认。
- **Current behavior**: 先布局再包围泳道；fork固定纵条；system boundary归属简单，association默认箭头。
- **Expected behavior**: 泳道独立、不交叠、成员明确；actor在外，用例在所属系统内，关系样式正确。
- **Root cause**: applyContainerEnvelopes对flat坐标补框，缺hierarchy/partition输入。
- **Files**: services/graph-layout.ts:151；components/graph/node-views.ts:41、106；graph/type-config-extra.ts:19、62；新增layout/strategies/activity.ts、use-case.ts；必要的core validation。
- **Symbols**: applyContainerEnvelopes、ActivityNodeView、UseCaseNodeView、defaultEdgeStyle。
- **Implementation approach**: 各自独立strategy，共用container geometry；泳道rank+membership；fork/join随流向；明确system owner；association普通线，include/extend关键字虚线。
- **Do NOT change**: 用色块替代正式符号；无声明把一个节点复制进多个lane/system。
- **Tests**: 默认活动重叠例；2/3泳道/跨lane；fork/join/guard；多system/actors/ellipse ports；两图分别golden/export。
- **Acceptance criteria**: A20/A21；非包含容器交叠0、成员在正确区域、正式关系正确。
- **Dependencies**: T04/T06。
- **Risk**: 旧文档无归属字段；兼容默认单容器并明确迁移，不丢成员。
- **Rollback**: Activity与Use Case分别提交和回退，不同时影响其他graph类型。

## T14 功能结构树与母线

- **TASK ID**: T14
- **Objective**: 功能模块按层级分解树表达。
- **Why**: D13通用有向图无法稳定给父节点/子树居中和共享母线。
- **Current behavior**: 默认LR，contains有箭头，分支有近对齐斜段。
- **Expected behavior**: 默认TB；父对子树居中；同层对齐；水平母线+垂直支线无箭头。
- **Root cause**: TYPE_DEFAULTS与通用layered/defaultEdgeStyle复用。
- **Files**: core/document/graph-document.ts:14；graph/type-config-extra.ts:146；node-views.ts:264；新增layout/strategies/functional-tree.ts；routing含contains分派。
- **Symbols**: TYPE_DEFAULTS、functionalModuleTypeConfig、FunctionalModuleNodeView、computeGraphLayout。
- **Implementation approach**: 检测root/forest/多parent，子树宽度自底向上、坐标自顶向下；母线去重；LR作为明确旋转策略，用户旧direction不强制重写。
- **Do NOT change**: contains含义、ID、旧用户手动view；不把cycle当正常树。
- **Tests**: 宽/深树、多root、长label、cycle/多parent、TB/LR、drag后layout、contains无marker。
- **Acceptance criteria**: A22；中心偏差≤1px、严格水平竖直、同层对齐、无非容器重叠。
- **Dependencies**: T04/T06。
- **Risk**: 树与DAG边界不明；默认拒多parent，扩DAG单独决策。
- **Rollback**: 回退新建默认与专用策略，不修改已保存direction/semantic。

## T15 Architecture 分组布局

- **TASK ID**: T15
- **Objective**: 消除坐标取模，提供可扩展的分层/分组布局。
- **Why**: D12在20节点就有15对重叠，200节点308对。
- **Current behavior**: 固定900宽/260高折叠位置，group只是后置包围。
- **Expected behavior**: compound topology、动态容器尺寸、service/database/queue/external区分。
- **Root cause**: applyArchitectureBands取模；ELK输入flat children。
- **Files**: services/graph-layout.ts:104、151；node-views.ts:305；graph/type-config-extra.ts:162、195；新增layout/strategies/architecture.ts。
- **Symbols**: applyArchitectureBands、applyContainerEnvelopes、ArchitectureNodeView、ARCHITECTURE_PALETTE。
- **Implementation approach**: 按group parentId建hierarchy、内容测量后设置padding/header；层作为rank软约束；跨group port；group拖动整体平移。删除固定取模路径。
- **Do NOT change**: 现有业务节点/连接语义，禁止把整个图拍平成图片或靠缩小字体消重叠。
- **Tests**: 审计20/50/100/200反例全部；嵌套groups、cross-layer、drag、LR/TB、数据库/队列shape；性能与export。
- **Acceptance criteria**: A23；非容器overlap=0；成员在group内；字/线清楚；200节点性能满足约定预算。
- **Dependencies**: T04/T06；可复用T13已冻结的container几何接口。
- **Risk**: compound边坐标系转换错误；记录局部/全局变换并单测。
- **Rollback**: 独立Architecture adapter提交回退；保留原用户layout view与所有semantic。

## T16 产品首页、工作台与响应式

- **TASK ID**: T16
- **Objective**: 用户按真实能力找到图种并完成编辑/导出。
- **Why**: D17/D18工程措辞与空source面板占用空间，移动Sequence不可用。
- **Current behavior**: RC/infra/技术栈占首页；手绘页禁用Generate；390px溢出。
- **Expected behavior**: 06的信息架构、九类十表示明确入口、生成/手绘壳分派、移动抽屉。
- **Root cause**: 首页沿用平台工程叙述；GraphEditorShell兼容多个输入模式但没有统一capability驱动。
- **Files**: apps/main-web/src/pages/HomePage.vue、HeroDemoWindow.vue、PublicLayout.vue、locales/_；diagram-web GraphEditorShell.vue、SequenceEditorShell.vue、SqlToErPage.vue、DiagramLayout.vue、graph/type-config_、locales/*；新增config/diagram-capabilities.ts。
- **Symbols**: MANUAL_TYPES、type config、generate、layoutRunning、locale dictionaries、hero/product sections。
- **Implementation approach**: 先隔离clickable preview，用真实fixture；能力registry驱动CTA/面板；主次toolbar分组；source/inspector抽屉；新建默认文案本地化。
- **Do NOT change**: 未交付能力伪装可用、用户源文字、云保存权限、独立Admin/apex页面。
- **Tests**: R07转绿；九图入口；zh/en全UI；390/768/1366/1920；keyboard/focus；empty/error/busy/result；模板实际可生成和导出。
- **Acceptance criteria**: A24/A25/A26；0假按钮/假产品，0横向页面溢出，手绘不冒充parser。
- **Dependencies**: P3核心能力通过后正式接入；preview可提前单独审阅。
- **Risk**: 大壳组件改动影响多图；按生成/手绘/时序分别提交，保留草稿提示。
- **Rollback**: UI提交可独立回退，不回退semantic修复或删除草稿。

## T17 双语URL、SEO与生态能力契约

- **TASK ID**: T17
- **Objective**: Diagram产品可索引、可分享，跨站能力描述不漂移。
- **Why**: Landing错canonical、404残留meta、语言只有storage、Main描述过度概括。
- **Current behavior**: 两Diagram应用SPA；meta客户端修改；Main/Admin已有不同registry。
- **Expected behavior**: Landing内容SSG/静态HTML、双语URL/hreflang、正确404；复用既有catalog/CMS契约且只公开真实能力。
- **Root cause**: router/client head与runtime siteUrl分散；不同仓分别维护产品陈述。
- **Files**: 两app router/index.ts、index.html、public/config.js（只在获准的后续本地配置修复范围）、sitemap.xml/robots.txt；main-web vite.config.ts/locales/pages；必要跨仓Main src/config/ecosystem.ts、product-urls.ts与既有CMS公开契约（先列diff，不改Admin业务）。
- **Symbols**: applyPageMeta、upsertJsonLd、router.afterEach、locale watch、publicConfig.siteUrl、ecosystem条目。
- **Implementation approach**: 07的RouteSeo单源；/en语言分树；内容页SSG；404清理与真实状态；明确公开catalog owner、schema/visibility/availability；Diagram能力导出JSON摘要。
- **Do NOT change**: apex域名归属、生产DNS/Nginx、私有文档索引权限、Blog伪翻译、Admin单语言政策；不跨仓import。
- **Tests**: JS关闭的HTML正文；canonical/hreflang双向；title/description独有；404无旧schema；sitemap公开200URL；en新节点；registry隐藏项无入口；contracts-sync。
- **Acceptance criteria**: A25/A27/A28；官方SEO基线满足，实际产物HTTP验收，不能仅看源码字符串。
- **Dependencies**: T16；跨仓范围须单列，仅内容/契约必要同步。
- **Risk**: 语言路径迁移/错误canonical影响索引；先本地产物爬链、保持旧editor URL，服务器仍冻结。
- **Rollback**: 静态内容/语言路由逐提交回退；catalog schema兼容老消费者；不改生产记录。

## T18 完整Local Gate与交付证据

- **TASK ID**: T18
- **Objective**: 对当前修复版本给出可审计的本地进入Staging资格判断。
- **Why**: 原始全绿基线不能证明实际产品可用。
- **Current behavior**: 7条调查回归失败、多个P1、正式integration/visual未存在。
- **Expected behavior**: 10中所有强制项通过，报告绑定commit/环境/fixture，剩余P2可评估。
- **Root cause**: 缺跨层和发布证据门，旧截图/文档状态曾被误当完成依据。
- **Files**: 正式tests/fixtures/e2e/geometry/visual/export；CI或本地verify入口；新增docs/verification/<revision>/；更新缺陷登记为修复证据链接，保留本审计原记录。
- **Symbols**: Gate runner、fixture manifest、各strategy contract tests；package scripts lint/typecheck/test/build。
- **Implementation approach**: 完整测试+27以上导出/十表示+旧文档迁移+性能40次采样；人工golden审查；本地API隔离测试，不用生产；核对scope/diff/secrets/artifacts。
- **Do NOT change**: 自动部署、push/tag、删除红基线、放宽断言或批量更新截图掩盖故障。
- **Tests**: A01–A30全项及07的HTML/HTTP爬链；shared geometry变动后九类型全回归。
- **Acceptance criteria**: Local Gate全PASS，无P0/P1；提供精确commit和回退方案才可申请Staging，未执行项不能折算通过。
- **Dependencies**: T01–T17。
- **Risk**: 把mock集成当真实服务通过或混用旧revision；证据manifest校验hash与HEAD。
- **Rollback**: 未过Gate则停在本地，定位单任务回退点；不对用户工作树reset/clean，不操作服务器。

## 执行停止点

本交接完成后由ZCode执行本地任务。发生重大schema/跨仓架构调整先补计划与ADR；现有小修不重复索取无必要确认。任何生产部署、push、tag依照用户明确授权，不由本文件自动触发。
