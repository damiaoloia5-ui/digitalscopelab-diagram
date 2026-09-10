# 05 测试体系与可执行覆盖计划

## 当前测试为什么漏错

现有228 tests覆盖core parsing/schema/commands/projection、layout/routing纯函数、部分导出字符串、API-client mock、示例配置等；它们提供真实价值，但未证明最终SVG正确。

具体漏检：graph-layout.test.ts构造positions直接测纯函数，绕开Sequence store空map；graph-export.test.ts用happy-dom人造rect，不计算真实字体bbox；时序test只断言maxY增加高度。命令栈单测检查纯函数返回值，不验证ER store把返回值赋给document。没有浏览器pointercapture/toolbar测试、approved截图、真实PNG解码后边界与字体对照。不能用测试总数替代覆盖链说明。

调查新增R01–R07表达期望行为且当前失败；R08 JSON类型、R09 fit行为通过。正式集成时先迁入仓内test:e2e/CI并保留这些断言，禁止test.fail或截图更新掩盖未修复缺陷。

## 分层职责

| 层                          | 运行器 / 输入                                  | 必须检查                                                                                        | 明确不代替           |
| --------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------- |
| Unit                        | Vitest、纯semantic/geometry fixtures           | Parser AST、IDs、FK/cardinality、命令apply/revert、测量公式、shape intersection、routes、bounds | 字体实际渲染         |
| Component/Store integration | Vitest+Vue mounted或真实浏览器fixture          | sample/generate/import→store→scene；错误保持旧文档；async layout完成/取消；selection、draft     | 云API真实集成        |
| Local API integration       | 本地API+隔离SQLite/测试MySQL（下一轮独立启动） | account/project/document JSON读写、版本冲突、权限失败、离线恢复                                 | 生产数据库/线上环境  |
| E2E                         | Playwright Chromium；后加Firefox/WebKit兼容    | 用户点击/键盘/拖动/导出/再导入/刷新恢复/路由                                                    | 独立几何性质         |
| Geometry regression         | 确定性fixtures+最终RenderScene+真实SVG bbox    | 无非容器重叠、端点/marker、正交、label、bounds                                                  | 人眼语义可读性       |
| Visual regression           | 固定font/viewport/seed、approved golden        | 节点符号、文字、线、状态、移动响应                                                              | 图片可更新就代表修好 |
| Export                      | 真浏览器下载SVG/PNG/JSON并重新打开             | 字体、content/shape/marker完整、透明度、尺寸、roundtrip                                         | 下载事件成功         |
| Performance                 | 同机cold/warm、40次测量、trace                 | parse/layout/route/render/export/interaction/p95/heap                                           | 小样本平均冒充p95    |

## 夹具目录设计（下一轮创建）

`tests/fixtures/diagrams/<type>/<id>.input.*` + `.expected.json` + semantic说明。JSON包含fixtureId、locale、diagramType、sourceDialect、fontPreset、expectedNodes/Relations、allowedOverlaps（仅包含关系）、geometryConstraints。固定id/日期/随机种子，导出比较可剔除明确的metadata.updatedAt，不能剔除semantic/positions。

| 组                | 最少夹具                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 通用输入          | empty；单节点；非法语法/未知kind；缺失ref；重复id；中文/English/混排；emoji/全角标点；短/20字/50字/多行；零边/自环/双向/10并行；20/50/100/200节点                                     |
| SQL ER            | 单表；PK/FK/unique/null；复合PK/FK；多schema/quoted identifiers；注释/字符串转义；1:1/1:N/M:N关联表；第三FK/额外payload；循环FK；方言不支持；导入旧v1                                 |
| Chen              | 普通/弱实体；普通/识别关系；key/multivalued/derived/composite；total/partial；关系属性；KEEP/AUTO/CONVERT；多属性长标签；同semantic双notation roundtrip                               |
| UML Class         | 六种关系各四方向；三段类盒；interface/abstract/static/visibility；泛型/数组/长方法；重复名称跨package；不支持nested/record等明确诊断；drag后markers                                   |
| Sequence          | 新示例空positions；2/10/20参与者；20/50/100/200消息；长头盒/长消息；actor；self-call；sync/async/return；activation嵌套/缺终点；alt/opt/loop嵌套；非法引用；当前不支持note/else的诊断 |
| Flowchart         | start/end/process/decision/io；yes/no；循环反馈；扇入/出；不可达/孤立；近对齐5px反例；中英文长分支label                                                                               |
| Activity          | 两/三泳道；跨泳道流；fork/join与decision/merge分辨；guard；initial/final；非法多重归属；TB/LR方向                                                                                     |
| DFD               | Context一过程；Level1/2；外部实体/存储/过程；双向flow同端点；编号/名称多行；非法entity-store/直接外部流；跨层平衡                                                                     |
| Architecture      | 3层；2层嵌套group；cross-group；service/database/queue/external；容器拖动；取模反例20/50/100/200；离散组件                                                                            |
| Functional Module | 单根/森林；2/4/6层；宽树/深树；长根名；contains无箭头；多parent与cycle；TB/LR；同层对齐                                                                                               |
| Use Case          | 外部actor；两system边界；include/extend/generalization/association；ellipse ports；长用例名；多actor                                                                                  |

## 几何断言

以world坐标做数学断言，ε=0.01；视觉边界误差通常≤1world px。不要对viewport screen rect直接套world阈值。

```ts
// 设计示意；每条性质应用于所有相关fixture，不复制实现内部常数。
for (const edge of scene.edges) {
  for (const [a, b] of consecutivePairs(edge.points)) {
    expect(Math.abs(a.x - b.x) <= 0.01 || Math.abs(a.y - b.y) <= 0.01).toBe(true)
  }
  expect(distanceToShape(edge.markerTip, target.shape)).toBeLessThanOrEqual(1)
  expect(intersectsUnrelatedNode(edge, scene)).toBe(false)
}
expect(nonContainerOverlapPairs(scene)).toEqual([])
expect(textOutsideAssignedRegion(scene)).toEqual([])
expect(labelCollisionPairs(scene)).toEqual([])
expect(outsideBounds(scene, scene.contentBounds)).toEqual([])
```

例外必须夹具声明：容器包含子节点、合法边交叉、activation贴生命线、允许共用母线不算错误；箭头不能穿过无关节点。两个相近中心不是垂直线；曲线类如明确允许也不能标为orthogonal。记录冲突对象id及bbox/segments用于复现。

单元随机性质：seed固定，随机矩形/圆/菱形、合法shape ports、0–10并行/自环/重合起终点；断言finite坐标、正交、正确边界、无无声穿盒。每次失败存最小缩减fixture。无解时合法diagnostic也是可测预期，不能无限重试。

## 浏览器交互矩阵

每类型：入口→空状态→示例→有效/无效生成（手绘型替换为palette添加）→选择→改名→拖动→连接/删除→undo/redo→direction/layout→fit/reset/pan/wheel→导出→JSON重导→刷新draft恢复。ER多走notation切换及Chen各元素拖拽；Sequence多走消息顺序、activation/fragment和横向拖动。

鼠标/Tab/Enter/Space都要测toolbar；Ctrl/Cmd+Z/Y及textarea焦点时不误删画布。Pointer capture只在canvas drag session存在，pointercancel/blur解除。复制若产品没有按钮/API，标NOT PRESENT并明确需求；不要添加假测试按钮。主题当前没有正式切换控制，本轮未验收theme，若下轮新增才进入矩阵。

异步：慢ELK/失败layout、连续Generate、layout时切图/undo/import、rapid rename、export while layout pending。等待可观察的ready/revision，而非正式测试sleep600ms。当前调查脚本为短期定位使用等待与store introspection，正式E2E应优先UI可见状态。

## 截图与响应式

每九类十表示：1366×768、1920×1080；390×844至少关键工作流，768×1024补平板。zh-CN/en-US各含短/长/多行；四种状态empty/result/error/selected。固定项目字体、DPR1、UTC日期、reduced-motion、禁网、固定fixtures；screen capture后HTML附件保留bbox/布局seed。

人审首批golden：语义符号正确且几何断言已通过才批准；像素差超过0.5%需人工判断，文字关键区域任何裁切都失败（不能只靠整屏比例放过小错误）。不得自动批量更新golden来消除失败。审计截图是当前缺陷证据，不是期望golden。

## 导出完整性

PNG默认/透明/3×、SVG、JSON全部十表示覆盖。重新以独立文档打开SVG验证字体、stroke、marker、标题；PNG解码验证尺寸、alpha、内容非空、外边距以及与SVG栅格结果对照。剪贴板/下载拒绝、超大图、特殊文件名、XML注入字符、dataURI长度限制均有错误反馈；禁止仅断言download存在。

JSON导出→重新import→normalized semantic和双view/declarations全等；删除的对象不能重现；旧v1和graph-Sequence→v2 migration→export→import稳定。仅比较type/version属于冒烟，本轮九次再导入就是这个范围，未声称全内容roundtrip通过。

尺寸矩阵含0/1/20/200节点、长片段、负坐标、viewport缩放0.2/1/2、选中/拖拽预览；导出排除选择框、网格、hit区域但不误删正式activation/容器。preview revision与export revision一致。

## 性能计划与临时预算

现有样本只定位，不设p95结论。正式同一硬件记录CPU/内存/OS/browser/fonts，cold context与warm至少各5次预热+40次采样；分parse、layout、route、Vue commit+paint、SVG serialize、PNG raster+encode、下载；worker主线程阻塞另记Long Tasks。

拟定初始Gate：200业务节点完整生成p95≤2s、layout+route≤1s、SVG≤1s、PNG≤3s，交互响应p95≤100ms；50节点相应主要生成≤500ms。与修复后无重叠的基准比较，不得用错误布局换速度。固定夹具相对基准回退>20%须分析；预算需在记录硬件后确认，非当前已达成指标。

内存：fresh context前后GC可控时记录heap快照；连续30次生成/导入/导出/切图后对象数与保留大小应趋稳，检查Blob URL、事件监听、watcher、ELK实例；performance.memory同context累计不是泄漏证明。只有trace证实瓶颈才增加worker、缓存或虚拟化；先把scene正确性做实。

## 交付原则

每个T任务同时交测试和golden候选；修复后先跑该图/共享层受影响矩阵，再跑完整Gate。共享geometry影响所有图，不允许只回归当前单图。失败先检查git status/diff，做小范围定位；不重置用户工作树。结果绑定commit+dirty diff摘要+输入hash+浏览器版本；未启动服务、未运行浏览器、缺工具一律明确NOT RUN并修复环境。
