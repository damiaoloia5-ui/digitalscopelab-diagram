# 04 缺陷、根因与证据登记

判级：P0=数据/安全灾难或全产品不可用；P1=核心编辑、正式语义或交付输出阻塞；P2=可绕行的质量/产品问题。未验证线上安全，不据本表宣称全生态无P0。`CONFIRMED` 包含真实页面或隔离几何运行；隔离实验均明确说明，不伪装用户操作。

## 索引

| ID  | 优先级 | 结论                                         | 证据级别                           | ZCode       |
| --- | ------ | -------------------------------------------- | ---------------------------------- | ----------- |
| D01 | P1     | ER工具栏鼠标点击被画布指针捕获               | CONFIRMED                          | T02         |
| D02 | P1     | ER undo/redo未写回document                   | CONFIRMED                          | T02         |
| D03 | P1     | Sequence首次布局无坐标，参与者全部重叠       | CONFIRMED                          | T03         |
| D04 | P1     | Sequence导出宽度固定退化为96                 | CONFIRMED                          | T05         |
| D05 | P1     | SVG字体声明无效，导出字体与页面不同          | CONFIRMED                          | T04/T05     |
| D06 | P1     | 时序固定中心间距与长文字宽度冲突             | CONFIRMED，隔离注入布局            | T09         |
| D07 | P1     | Chen预览导出成表式ER                         | CONFIRMED                          | T08         |
| D08 | P1     | Chen正式符号及识别关系不完整                 | HIGH CONFIDENCE                    | T07/T08     |
| D09 | P1     | Chen布局图断开、方向参数错误，交互/fit不完整 | CONFIRMED + 源码证据               | T08         |
| D10 | P1     | 正交路由出现斜线、高并行边端点离开节点       | CONFIRMED，含最小夹具              | T06/T10/T11 |
| D11 | P1     | DFD边标签重叠；圆边界与端口不一致            | 标签CONFIRMED，边界HIGH CONFIDENCE | T12         |
| D12 | P1     | Architecture固定坐标折叠导致大量重叠         | CONFIRMED                          | T15         |
| D13 | P2     | Functional Module方向/树语法错误             | CONFIRMED                          | T14         |
| D14 | P1     | Activity泳道互相覆盖，分叉条与方向脱节       | CONFIRMED + 源码证据               | T13         |
| D15 | P2     | Use Case共用箭头默认/容器归属过粗            | HIGH CONFIDENCE                    | T13         |
| D16 | P1     | 本地runtime配置使页面尝试生产API             | CONFIRMED                          | T01         |
| D17 | P2     | 手绘页仍占用源编辑区；Sequence移动端溢出     | CONFIRMED                          | T16         |
| D18 | P2     | Landing工程措辞、canonical/404/i18n缺口      | CONFIRMED                          | T16/T17     |

## D01 ER 点击没有触发按钮

复现：新context打开 `/editor/sql-to-er-diagram`，真实鼠标点击工具栏第3个按钮（Chen切换）。notation仍为relational；聚焦同按钮按Enter后出现ChenCanvas。没有 feature flag 禁用证据。

根因：`apps/diagram-web/src/components/er/ErCanvas.vue:125` onPointerDown挂在外层root；按钮不属于 `.er-node/.er-edge`，落入空白平移分支，root执行setPointerCapture及preventDefault。toolbar在这个root内部，没有交互元素过滤或事件边界。

证据：[browser-results.json](evidence/browser-results.json) interactions.chenMouse：`pointerdown BUTTON → gotpointercapture DIV → pointerup DIV → click DIV`；[R01](evidence/regressions.spec.mjs)失败；[Chen键盘截图](screenshots/chen-keyboard.png)。这是事件作用域问题，不是简单z-index。

修复位置：限定pan只从SVG背景发起，统一interactive-target guard，toolbar阻止pointerdown冒泡；保留按钮原生键盘行为。对所有工具栏按钮逐一测试鼠标/Enter/Space，拖画布仍可pan；不做全局preventDefault补丁。

## D02 ER 撤销栈变化但文档不变

`stores/editor.ts:122` undo、`:131` redo从stack取得next并做类型判断，但没有 `document.value = next`。其他graph/sequence store有写回，可作局部参照。键盘进入Chen后撤销，canRedo变true而文档完全不变；R02直接调用公开store也失败。

补全应用返回文档，保持selection存在性与stack flags一致；测试move、notation、layout、delete的undo/redo对semantic及views深比较，不只看按钮disabled。包含异步layout完成前后的命令顺序，避免旧布局写入新文档。

## D03 Sequence 空坐标写回缺失

`stores/sequence-editor.ts:510` applyAutoLayout先计算next四个参与者坐标，随后command.apply却遍历旧的 `doc.views.relational.positions`。新示例旧positions={}，因此map没有写入任何新key。`SequenceCanvas.vue:31` centerXOf缺省0，参与者统一translate(0 40)。

证据：[benchmarks/results.json](benchmarks/results.json) SEQ-STATE：pureLayoutPositions4、storePositions0、四个相同transform；[截图](screenshots/diagram-uml-sequence.png)；R03失败。

修复：以next的完整键集构建新positions（含y）；revert恢复原map，包括原来不存在的key；sample/source/import-empty先布局再fit，不用CSS transform硬拉开。回归空文档、追加参与者、删除、重复布局、undo、旧草稿导入。

## D04 Sequence SVG / PNG 被裁切

`components/sequence/SequenceEditorShell.vue:121` currentSvgText传 `computeGraphBounds('UML_SEQUENCE', [], positions, {maxY})`；`services/graph-export.ts:36`只从elements累积水平bounds，空数组退到 `PADDING*2`。注释声称positions提供参与者，但实现不读取它们。

真实下载 [sequence SVG](evidence/exports/uml-sequence.svg) viewBox `0 0 96 562`，[PNG](evidence/exports/uml-sequence.png)192×1124；R04失败。现有graph-export.test.ts时序测试只断言height>300，正好漏掉问题。

新增sequenceContentBounds，包含头盒、生命线、消息/自调用、activation、fragment和全部文字；fit/画面/导出复用同一geometry。禁止用一个更大的魔法width常数替换96。

## D05 字体与导出不一致

`components/sequence/SequenceCanvas.vue`、`components/graph/ClassNodeView.vue`、`FlowchartNodeView.vue`、`node-views.ts:20` label、`OrthogonalEdgeLayer.vue`使用SVG `<text font="...">` / h props.font。该写法没有应用期望的CSS font shorthand。

页面声明600 13px却computed为15px全局Inter；导出的standalone SVG没有应用CSS，变成16px Times New Roman。[final-probes.json](evidence/final-probes.json) classStable.font/exportFont；R05失败。

文本测量目前多处字符数×固定系数；即使改对font，宽高也要跟随同一字体token计算。修复为有效font-family/font-size/font-weight和明确line-height，导出内联同样值；等待document.fonts.ready，固定测试字体。避免只把页面字号改小。

## D06 Sequence 长名称/片段/消息没有约束布局

先隔离修复D03的positions写回（仅浏览器临时赋值），输入 [sequence-long.txt](evidence/sequence-long.txt)，仍出现两个头盒重叠：[截图](screenshots/sequence-long-isolated.png)。

`graph-layout.ts:199`参与者中心间距恒190；`:258`测量把stereotype与name各行长度相加而非最大行宽，没有换行/上限；正则字符区间包含从空格到U+303F，ASCII也被算双宽。name置于头盒底部，实际显示/测量不一致。MESSAGE_ROW_HEIGHT64和固定fragment header44未用消息或条件文字高度。

改为尺寸→中心间距约束、事件行高→fragment包围→边/标签，独立Sequence策略；详见03。不能把190整体改为400；长消息与自调用要求相邻通道空间，嵌套fragment需自底向上扩展。当前DSL的alias/note/else等未支持应明确提示，不能宣传完整UML交互语法。

## D07 Chen 导出错误表示法

键盘切换到Chen并等待布局后点SVG；[实际文件](evidence/chen-visible-export.svg)仍包含字段表格。`services/export.ts:76` buildSvg接RelationalProjection；SqlToErPage导出路径未按notation选择Chen。

这是内容错误，不能接受“文件下载成功”。同一semantic两表示法分别生成RenderScene并导出；验收Chen实体/关系/属性数量、样式、bounds与预览一致，JSON仍保留两套view，不转换/丢弃原semantic。

## D08 Chen 语义与正式符号缺口

源码：`packages/diagram-core/src/document/chen.ts:84` projectChen；`components/er/ChenCanvas.vue:204`关系、`:231`实体、`:253`属性绘制。

- weak内框先画，随后不透明外框覆盖；不能显示可辨双矩形。
- identifying在投影构建中恒false；双菱形分支即使触发也是同尺寸偏移，不是内外边界。
- multivalued先画cx=4同半径椭圆，再被cx=0白底覆盖，不是同心双椭圆。
- total participation CSS为stroke-width3.4，是一条粗线，不是两条平行连线。
- compositeParentId存在于投影，但attributeLinks使用ownerElementId，无法形成属性父子树。
- key下划线与derived虚线已有实现；不能说Chen“完全没做”。

这些为源码高置信度：本轮未逐一创建所有扩展符号的UI文档。ZCode必须先建立弱实体/识别关系/多值/派生/复合属性夹具，再按03所定义的Chen扩展方言验收。SQL外键本身不能推导全部概念建模语义；自动推断与用户显式设置必须区分。

## D09 Chen 布局 / 拖拽 / fit

`chen-layout.ts:30`注释称二部图，实际children含实体+关系，但edges直接entity→entity，关系节点孤立；ELK已给这些孤立节点位置，后续“缺省中点”分支通常不运行。ELK的top-left被Chen中心坐标直接消费；layout尺寸与固定SVG尺寸也不一致。

`elk.direction`传LR/TB而非RIGHT/DOWN；本轮同一document两设置输出完全相同，见final-probes.chenDirection。支持值见[官方方向枚举](https://eclipse.dev/elk/reference/options/org-eclipse-elk-direction.html)。

ChenCanvas entity/relationship的pointerdown.stop仅selectNode，使root的beginDrag无法执行；attribute组缺data-chen-id。`stores/editor.ts:205` fitView仍按relational节点计界，漏关系和属性。工具栏自动布局还需按notation分派，不能让relational算法覆盖Chen实体位置。

方案：显式entity→relationship→entity incidence edges；统一中心/top-left适配、包围盒；属性局部树/扇区布局再全局碰撞修整；所有可编辑元素具有稳定id并走同一拖动命令。拖拽实验的原始坐标/命中范围见final-probes，不以单次没有视觉位移代替事件路径证据。

## D10 路由不是严格正交，部分端点越界

`graph-edge-routing.ts:263` routeOrthogonal近对齐阈值8直接返回两点；反例源盒(0,0,150,56)，目标横移5，产生(75,56)→(80,200)，dx/dy同时非0。`applyLane:305`对2点直线整体偏移，第10条并行边可变为x255，超过源宽150。

证据benchmarks.regressions.ORTHOGONAL；默认功能结构2段斜线、Activity2、DFD1。Flowchart默认样例0，不捏造它当前样例失败。当前是polyline，不是Bezier；源码四侧端口基本设计成立，不是统一从中心连线。

重新校验lane后端口/障碍/正交性；矩形、圆、椭圆、菱形使用各自边界求交。fallback不能无声穿过障碍；无路可寻应产生diagnostic并保持旧有效路径。边label现在单段中点-8，无标签碰撞约束。

UML inheritance/realization/aggregation/composition/dependency/association的style映射已有基础正确实现。用户“粉色框”原图未提供，默认白框未重现同一问题，记UNKNOWN；下一轮以六种关系+拖拽/缩放/长成员/多边建立复现，不能凭外观修改marker方向。

## D11 DFD 标签与圆端口

默认例6节点/7边，没有节点盒重叠，但下单请求/发货回执等反向平行流标签落在相同通道区域；[截图](screenshots/diagram-dfd.png)，browser-results含每个label getBBox，可重算交叠。

`node-views.ts:188` DfdNodeView过程圆按min(width,height)/2-2画；router却用外接矩形左右中点，在非正方形size下端点可离开圆。过程编号与名称固定偏移，长字符串没有独立行盒。

`GraphEditorShell.vue:291` level设置只是doc配置；示例在“Context / Level0”下含多个process/store。需定义Context与Level1/2的语义校验和跨层平衡规则，不靠换下拉文字宣称层级DFD支持。

## D12 Architecture 折叠坐标

`graph-layout.ts:104` applyArchitectureBands按角色分层后，用`x % 900`、`y % (260-60)`折叠原坐标，层高固定260。ELK并未接收真正的group children。20/50/100/200业务节点出现15/66/145/308对非容器重叠。

[压力截图](screenshots/architecture-stress.png)与[数值](benchmarks/results.json)一致；绘制后再框起来不能提供拓扑/容器约束。用compound hierarchy和测量后动态层高替换取模；service/database/queue/external分别保留语义和形状。不把容器包住子节点计为碰撞错误，禁止固定调大260“修复”。

## D13 Functional Module 不呈现树形分解语法

`graph-document.ts:14` TYPE_DEFAULTS将FUNCTIONAL_MODULE设LR；通用layered不按树根/子树跨度居中。方向按钮先改配置，需再点自动布局才生效；本轮确认该行为，不将它当按钮失灵。

[默认图](screenshots/diagram-functional-module.png)根在左侧、每条contains有箭头；共享短路产生斜段。正式产品默认TB、父节点对子树居中、共用水平母线、contains不画方向箭头；保留手动LR选项但也使用正交树。已有contains cycle校验应保留，多父节点必须显式拒绝或定义DAG模式。

## D14 Activity 泳道重叠

[实际截图](screenshots/diagram-uml-activity.png)“用户”“系统”泳道几乎互相覆盖。所谓浅蓝矩形对应lane/ActivityPartition，本轮当前颜色是中性灰蓝，不是未知特殊节点。`applyContainerEnvelopes:151`对已平铺的成员算包围盒，无法保证泳道分隔；`node-views.ts:106`叉/汇条固定几何未随主流向调整。

泳道参与布局约束；TB按纵向流、并排泳道，header独立空间；分叉/汇合条与连入方向垂直，guard文字归属边。语义是动作分区与控制流，不靠颜色推测。相关circle/diamond端口纳入T06。

## D15 Use Case 基础正确但关系/边界需独立策略

actor、ellipse、system-boundary已有实现；include/extend为虚线，generalization三角映射存在。但defaultEdgeStyle给普通association箭头，系统边界包围所有use-case的简单策略缺明确归属；多边界、外部actor和椭圆边界需专用测试。当前截图还直接显示“学生”actor落入系统边界内部，说明后置包围盒会包入无归属角色。多边界/椭圆完整矩阵仍未运行，不能因包含在通用graph中而漏验第九种图。

## D16 本地配置越界

两app index.html载入public/config.js，其当前值environment=production及生产API；`packages/config/src/public-env.ts` resolvePublicConfig以runtime覆盖Vite env。本地开发并不保证走.env的localhost值。浏览器初期看到生产auth/me、capabilities失败读取。

本轮后续脚本已阻断所有非localhost请求；没有改生产配置。下一轮在开发服务/本地fixture明确隔离runtime，不在共享resolver中临时硬编码localhost；必要的共享契约改动必须在api所有者仓与镜像同步，另行限定范围。

## D17–D18 产品、双语与SEO

手绘五图无source parser，但仍占据大块source面板、禁用的Generate按钮。Sequence在390px时document.scrollWidth496，工具栏折成窄竖列、画布在右下不可用（R07）。

Landing含RC、API健康端点、monorepo/express/prisma、工程原则。canonical实际指向apex，而该页面属于diagram子域。两个Diagram应用为SPA，源HTML无正文；语言只用storage切换，无语言URL/hreflang；英文DFD新建默认名称“过程”来自产品默认值而非用户输入。Editor从类图转不存在路由后遗留类图canonical与WebApplication JSON-LD。

英文Landing真实按钮工作，模板示例中的中文内容不自动算UI翻译缺陷。详见06/07，SEO和品牌修复必须在当前产品边界内进行，不能顺带重做Admin或apex。
