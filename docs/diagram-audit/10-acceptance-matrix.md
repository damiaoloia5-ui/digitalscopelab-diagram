# 10 验收矩阵与Local Gate

审计当前判断：**Local Gate FAIL；不进入腾讯云 Staging。** 现有基础检查通过与产品可交付是两件独立事实。本表是下一轮验收标准，`NOT RUN`/`NOT PRESENT`不能当PASS。

## 分项矩阵

| ID  | 验收项 / 必须达到的条件                                                         | 当前证据状态                                                                | 任务    |
| --- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------- |
| A01 | git状态、工作树hash、Node/pnpm/browser/fonts、fixture版本可复现；原改动保留     | PASS（本轮快照和环境），正式CI待建                                          | T01/T18 |
| A02 | frozen install、lint、typecheck、unit、build通过；无新增错误，warning逐条解释   | 基线PASS：228tests；审计format初次失败仅新增文件，最终检查见delivery-checks | T01/T18 |
| A03 | dev/test全部API指向local fixture；非localhost请求自动失败；禁网游客可编辑       | FAIL：产品config仍生产；调查脚本已阻断外网                                  | T01     |
| A04 | ER所有toolbar鼠标/键盘执行一次，pan/drag互不截获                                | FAIL：R01                                                                   | T02     |
| A05 | ER move/delete/notation/layout undo/redo还原semantic及views                     | FAIL：R02                                                                   | T02     |
| A06 | Sequence sample/generate/import空positions写满全部参与者，async结果不过期       | FAIL：R03，4参与者0位置                                                     | T03     |
| A07 | 字体测量、SVG页面、standalone字体一致；中英长文字在分配区域内                   | FAIL：R05及Inter→Times证据                                                  | T04     |
| A08 | 每表示SVG bounds覆盖所有shape/text/edge/marker/容器；fit使用同界                | FAIL：R04宽96、Chen fit漏元素                                               | T05/T08 |
| A09 | SVG/PNG独立打开与预览同内容/字体；无裁切，透明/3×正确                           | FAIL：Sequence裁切、Chen变表；27次下载只是冒烟                              | T05/T08 |
| A10 | JSON normalized semantic+双view全等；v1/旧Sequence迁移后稳定                    | 部分PASS：9次type/version再导入；完整deep roundtrip NOT RUN                 | T05/T18 |
| A11 | orthogonal每段dx或dy≤0.01；无未声明穿盒/斜段/非法fallback                       | FAIL：R06和近对齐夹具                                                       | T06/T11 |
| A12 | ports与marker tip到实际shape边界≤1world px；parallel≤10仍贴边                   | FAIL：高并行端点越界；圆/菱形完整矩阵NOT RUN                                | T06/T10 |
| A13 | Chen语义扩展可表达/投影/撤销/保存；AUTO不丢第三FK/payload                       | HIGH CONFIDENCE缺口，完整fixture NOT RUN                                    | T07     |
| A14 | Chen双框/菱形/同心椭圆/复合树/参与双线符合约定方言                              | FAIL（源码路径），全符号UI fixture待建                                      | T08     |
| A15 | Chen所有元素可选拖，LR/TB有效，fit及SVG/PNG保留notation                         | FAIL：方向同输出/导出表式                                                   | T08     |
| A16 | Sequence头盒/消息/fragment文字不重叠；order/activation/guard语义准确            | FAIL：长名称隔离夹具；完整片段矩阵NOT RUN                                   | T09     |
| A17 | Class三段完整、六关系标记方向正确，drag/zoom/export后仍贴边                     | 部分基础映射存在；全矩阵NOT RUN；原粉色例UNKNOWN                            | T10     |
| A18 | Flowchart决策/回边/起止可读，正交/label/shape boundary通过                      | 默认截图正常；共享路由反例FAIL，专用全矩阵NOT RUN                           | T11     |
| A19 | DFD无label/node/edge非声明冲突；编号/真实circle ports、层级语义校验             | FAIL：样例标签重叠、level仅标记                                             | T12     |
| A20 | Activity分区不互盖；成员归属、fork/join方向、guard及终点正确                    | FAIL：默认两泳道覆盖                                                        | T13     |
| A21 | Use Case外部actor/系统归属/ellipse端口及四关系语法正确                          | HIGH CONFIDENCE缺口；完整浏览器矩阵NOT RUN                                  | T13     |
| A22 | Functional TB树根/父节点对子树居中≤1px，同层对齐、母线无箭头                    | FAIL：通用LR有向图/斜段                                                     | T14     |
| A23 | Architecture20/50/100/200节点无非容器overlap；groups包含成员且无取模            | FAIL：15/66/145/308对重叠                                                   | T15     |
| A24 | 九类十表示真实入口/模板；生成与手绘模式准确；无假已上线能力                     | FAIL：手绘source/Generate及首页工程模式                                     | T16     |
| A25 | Landing/public editor zh-CN/en-US全UI；默认标签/错误/帮助完整；用户内容不翻译   | FAIL：English新过程中文；完整文案矩阵NOT RUN                                | T16/T17 |
| A26 | 390/768/1366/1920可操作；无页面横向溢出；Tab/焦点/200%缩放及对比度              | FAIL：R07 390→496；其余完整a11y NOT RUN                                     | T16     |
| A27 | 源HTML有独有正文/H1/meta；canonical/alternates/OG/schema/sitemap/robots/404正确 | FAIL：canonical跨域、SPA空正文、404残留meta                                 | T17     |
| A28 | 公开catalog ID/能力/visibility/availability与路由真实一致；跨仓镜像同步         | 镜像PASS；Main能力描述与Diagram实际有差异                                   | T17     |
| A29 | component/store集成+local API+完整E2E+approved视觉/图形回归全部通过             | NOT PRESENT正式套件；本轮调查7FAIL/2PASS，不可替代                          | T18     |
| A30 | 固定硬件cold/warm40样本达到05预算；memory长循环趋稳；零P0/P1                    | 性能仅探索样本，完整NOT RUN；已知多个P1，FAIL                               | T18     |

## 必须联合满足的发布条件

| Local Gate                       | 要求                                                                   |
| -------------------------------- | ---------------------------------------------------------------------- |
| Build PASS                       | 两app生产build、资源基路径、lazy chunks、静态内容入口本地HTTP验证      |
| Typecheck PASS                   | 根与各workspace均0错误                                                 |
| Lint acceptable                  | 0错误；所有warning有具体原因与不阻塞依据，不用忽略规则掩盖             |
| Unit PASS                        | 现有测试+新增语义/几何性质；不得删红用例                               |
| Integration PASS                 | store→scene、UI→state、draft和隔离本地API/DB实际契约；mock不能冒充服务 |
| E2E PASS                         | 九类型十表示、生成/手绘/拖/撤销/导出/再导入/恢复；zh/en                |
| Diagram regression PASS          | A04–A23的语义和几何；明确包含/共用母线例外                             |
| Visual regression PASS           | 人审批准当前revision golden，文字裁切零容忍，无盲更新                  |
| Export PASS                      | 十表示SVG/PNG/JSON及透明/倍率、旧文档roundtrip；preview/export相同     |
| No known P0/P1                   | 所有本表P1关闭并有修复测试；原案例UNKNOWN记录后续定位边界，不伪称关闭  |
| Homepage production wording PASS | 功能陈述与capability registry一致，未上线项HIDDEN/无假入口             |
| i18n PASS                        | 公开两语言完整；Admin中文例外、Blog内容独立例外均正确                  |
| SEO baseline PASS                | 原始HTML、URL/meta、语言、sitemap/robots、404和私有内容排除            |
| Evidence PASS                    | commit/hash/fixture/environment一致，无借用旧截图/其他仓测试结果       |

原“粉色类框”输入缺失本身不等于永远阻止交付：六关系/边界完整矩阵通过，原问题标注精确未验证范围，交付评审决定是否还有已知P1未闭环；不能凭默认截图正常就宣布用户案例修复。

## 单任务验收记录模板

```text
Task / Defect / Acceptance IDs:
Commit + branch + dirty status:
Environment (OS/CPU/Node/pnpm/browser/font/viewport):
Fixture IDs + SHA-256:
Failing baseline assertion:
Fix behavior + source symbols:
Unit / integration / E2E command + exit:
Geometry report + conflicting IDs (must be empty or explicit allowed case):
Before / after / approved golden:
SVG / PNG / JSON and roundtrip comparison:
Performance raw samples (if applicable):
Residual risk + accepted P2 reason:
Rollback commit / compatibility note:
Reviewer / decision / date:
```

当全部通过，输出“LOCAL GATE PASS / STAGING CANDIDATE”，只申请下一阶段。用户已明确本轮停在本地；不执行腾讯云/搬瓦工操作、不改生产数据库、不自动push或tag。
