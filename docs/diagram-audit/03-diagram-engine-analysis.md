# 03 引擎、正式语义与渐进重构设计

本页为下一阶段方案，不是已经落地的能力。缺陷编号见04，任务编号见09。

## 能力真实边界

| 图种              | 当前输入 → 模型                                   | 渲染 / 布局                        | 处理策略                                           |
| ----------------- | ------------------------------------------------- | ---------------------------------- | -------------------------------------------------- |
| ER relational     | SQL tokenizer/AST → ER semantic                   | ErCanvas + 表字段端口              | 保留，补交互、字体、几何一致性                     |
| ER Chen           | 同一ER semantic + Chen settings → ChenGraph       | ChenCanvas + 独立混合布局          | 保留投影入口；完善概念语义，重写布局适配与符号几何 |
| UML Class         | Java子集Parser → graph classes/connections        | ClassNodeView + layered + 四侧路由 | 保留Parser/ELK，完善ports/markers/member测量       |
| UML Sequence      | 自有DSL → participant/message/activation/fragment | 独立SequenceCanvas / timeline      | 保留专用模型，修store，再重构尺寸和事件约束        |
| Flowchart         | 自有Flow DSL → graph节点/边                       | FlowchartNodeView + layered        | 保留，正交路由、决策分支/回边策略                  |
| Use Case          | palette/sample/JSON → graph                       | actor/ellipse/boundary             | 手绘；独立关系与系统边界配置                       |
| Activity          | palette/sample/JSON → graph                       | actions/decisions/fork/join/lane   | 手绘；泳道必须进入布局层                           |
| DFD               | palette/sample/JSON → graph                       | entity/process/store/flow          | 手绘；角色层级、编号/标签和shape ports             |
| Architecture      | palette/sample/JSON → graph                       | group+各类component                | 手绘；compound hierarchy取代坐标取模               |
| Functional Module | palette/sample/JSON → graph contains              | 矩形+通用有向边                    | 手绘；树布局+分解母线                              |

“9类10表示”中，支持源生成的类型只有SQL ER、Java Class、Sequence DSL、Flow DSL四类。不能把手绘配置说明当Parser，也没有实现Mermaid导入/导出。Java不是编译器，不能宣传支持全部Java语法；SQL是确定性子集，复杂方言必须清晰报不支持。

## 当前布局调用的关键断点

1. measureGraphElement大多按字符近似宽度；renderer font不生效使模型尺寸与实际字宽偏离。
2. layoutLayered给ELK扁平children和边，不传文字label size、shape ports、compound成员结构。
3. 只接回node x/y，丢弃ELK edge sections/bendPoints。
4. 自有router重新选四侧端口，fallback只求能画；lane offset之后不复验端点/障碍。
5. Activity/Architecture随后生成包围框或取模坐标，改变了ELK已求好的布局约束。
6. fit、SVG export分别再算一次部分bounds；Sequence完全漏水平参与者，Chen走错表示法。

修复优先级应是状态正确性 → 测量一致性 → 几何契约 → 图种策略 → 产品壳。单改CSS、把所有节点统一固定宽、把layer spacing整体调大都无法修正这条链。

## 目标流水线与边界

```mermaid
flowchart LR
  S[Source or manual commands] --> V[Parse / semantic validation]
  V --> P[Type projection]
  P --> M[Shared text and shape measurement]
  M --> L[Diagram-specific LayoutStrategy]
  L --> R[Ports / routes / labels]
  R --> G[Immutable RenderScene]
  G --> C[SVG screen renderer]
  G --> F[Fit / hit testing]
  G --> E[SVG / PNG export]
  V --> J[Versioned JSON / persistence]
```

建议新增位置（未创建产品文件）：`apps/diagram-web/src/geometry/`，`layout/strategies/`，`render/scene.ts`，`services/export-scene.ts`。纯语义继续在diagram-core；DOM字体测量留在browser应用层，不把document/window引入core。GraphCanvas/ErCanvas/SequenceCanvas渐进消费scene，不一次替换全renderer。

```ts
// 设计草案，不是现有API
type NodeGeometry = {
  id: string
  bounds: Rect
  shape: ShapeGeometry
  textRuns: TextRunGeometry[]
  ports: PortGeometry[]
}
type EdgeGeometry = {
  id: string
  sourcePortId: string
  targetPortId: string
  points: Point[]
  markers: MarkerGeometry[]
  labels: TextRunGeometry[]
}
type RenderScene = {
  documentId: string
  revision: number
  type: DiagramType
  notation: string
  nodes: NodeGeometry[]
  edges: EdgeGeometry[]
  containers: ContainerGeometry[]
  contentBounds: Rect
  diagnostics: GeometryDiagnostic[]
}
// Strategy内部选择ELK或专用算法；输出以world coordinates为准。
interface LayoutStrategy {
  layout(input: MeasuredProjection, context: LayoutContext): Promise<RenderScene>
}
```

commands只提交semantic/用户位置改变。scene是可重算派生数据，第一阶段不把全部SVG几何写进JSON。异步布局带documentId/revision/requestId，丢弃过时结果；layout期间导出等待当前scene或明确disabled。一次布局为一次undo事务；失败保留旧图并显示可操作错误，不替用户清空文档。

## Diagram Visual Grammar

| 规则 | 全图共享                                                                                         | 图种例外                                                                             |
| ---- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 字体 | CJK可用字体fallback、明确font-family/size/weight；标题14/600、正文13/400为初始方案；同测量同渲染 | UML stereotype/成员行、自定义字号均进入measurement key                               |
| 文本 | 水平padding16、垂直12、line-height约1.4；中文按grapheme、英文优先词边界；长无空格词可断行        | 类成员签名允许成员区宽度增长/横向滚动编辑，导出不得截断真实内容                      |
| 线条 | 普通1.5、选中2；hit area与可见stroke分离且导出移除                                               | UML虚线/菱形/三角、Chen双线、DFD数据流各保留语义                                     |
| 色彩 | 深色文字、浅中性底；选中蓝、警告琥珀、错误红；颜色不是唯一说明                                   | Activity lane/Architecture group通过标题和边界表达归属，不靠随意上色                 |
| 间距 | 测量后约束间距；建议节点≥24、标签净距≥8、容器内边距24/header32                                   | 时间轴、树母线、Chen属性orbit单独策略，不能共用一个gap                               |
| 连线 | 明确source/target port，world坐标正交段，marker占界                                              | Sequence水平消息+正交自调用；关联线/contains可无箭头；Chen可采用直线关系但要边界裁剪 |
| 导出 | scene一致、白底/透明显式、字体可复现、padding≥24                                                 | 不能用relational视图替代Chen；本地JSON始终保留原semantic                             |

数字为建议起始tokens，须以长文字夹具校准后冻结。缩放只作用viewport，不反向改变排版尺寸；浏览器devicePixelRatio影响栅格像素，不改变world layout。

## 字体测量模型

等待`document.fonts.ready`；Canvas2D.measureText配置与SVG完全相同font，采用actualBoundingBoxAscent/Descent或经验证的字体fallback度量。每行独立测量，宽=max(line widths)+2padding，高=sum(line heights)+padding；不能将多行字数累加成一行宽。缓存key包含font family/size/weight、locale、text、wrapWidth、font readiness revision。

参与者头盒建议min110/max320（可配置），超长中英文换行扩高，名字位于盒内，actor的图形与文字区域分别计界。无指定字体时fallback仍须可测量；字体加载后只对受影响scene重测。核心unit使用确定性FakeTextMeasurer测公式，浏览器用项目真实字体测最终bbox。删除当前ASCII双宽错误而不再换成另一套散落的字符常数。

## Ports / Boundary / Routing

矩形：射线与四边求最近正向交点；菱形可用`|dx|/rx+|dy|/ry=1`边界；椭圆交点比例`1/sqrt(dx²/rx²+dy²/ry²)`；圆为同半径特例。UML类图矩形port要考虑header/member compartment，ER可锚到字段行。

路线先布局约束再route，ports保持在shape边界；末段切向确定marker旋转，marker tip而不是marker bbox边缘对齐边界。平行边先分配不同port/lane再求路径，不在最终点集上整体平移。非容器障碍膨胀clearance后禁止穿越；自环从两个不同port逃逸；route后断言orthogonal/endpoint/obstacle/label conditions。

ELK适配先试`edgeRouting=ORTHOGONAL`+ports+label尺寸+compound children，并保留sections；拖动采用局部重新路由，质量不合格时回退到旧有效路径并提示。四侧启发式可在小图作受约束fallback，不能绕过验收。标签放在可容纳的长段，含实际文字bbox，必要时分配额外通道；避免与节点、其他标签、箭头相交。

## 各图独立策略

### ER relational

SQL解析成功后FK方向、字段id/primary/unique/nullability与table title必须保持；多字段FK作为一个关系的字段映射，不强行拆成无关边。布局用测量后的表宽/行高；字段port避免与PK/FK标记、字段名冲突。拖动仅影响view，不能重解析并丢手动改名。未支持语法返回位置/原因；空/错误SQL保留最后可用图并标记错误状态。

### Chen ER

明确产品方言：“Chen + 常见扩展属性/弱实体记法”。实体=矩形、弱实体=两个可见嵌套矩形；关系=菱形、识别关系=双菱形；属性=椭圆、key下划线、多值=同心双椭圆、派生=虚线椭圆、复合=父属性连子属性；全参与=两条平行线，部分参与=单线；min/max cardinality标注与实体端归属明确。

不能从SQL自动推出业务意义上的弱实体、多值、派生或全参与。将明确用户设置与推断结果分开；无证据时普通实体/属性，保留诊断。建议在ER semantic已有可扩展字段上做最小兼容扩展；确需schema变化时先version/migration fixture，不随意重建UUID。

关联表折叠AUTO需谨慎：两个外键、组合键覆盖、payload和第三外键的处理均有夹具；KEEP_ENTITY/CONVERT_RELATION为可撤销选择。不要因≥2FK就丢掉第三参与者；当前二元relationship模型对n元关系能力需明确限制并保持表实体。M:N与关系属性不等同于在图上复制外键列。

实体与关系真正形成incidence图，关系是参与布局的节点；投影各shape按实际size输入。属性按owner/复合父树分配扇区并全局避免穿盒，属性多时增加组尺寸而非无上限外推。输出统一world top-left（或中心，但adapter唯一），fit/export依据全体shape和text。

### Sequence

保留participants、messages有序关系、activations、fragments的专用模型，不能转成任意graph后调用layered。参与者顺序尊重显式order，自动推导仅用于缺省；x中心差至少`widthA/2+gap+widthB/2`，再满足跨泳道消息标签最小宽度。事件y按消息文字、self-call高度和fragment边界约束递增。

每条生命线起于头盒下边中点，终点由最后事件/activation/fragment决定；同步实线实心箭头、异步开放箭头、返回虚线等遵从明确类型；自调用有可容纳文本的返回折线。activation起止按事件锚定，嵌套需要offset和合法区间；拖参与者只能横向且不得重排时间。

alt/opt/loop以operand/guard组织，嵌套框由子内容bounds向外扩展，不靠固定header与横向length*12。当前DSL没有else/note/alias完整支持：第一阶段显示能力边界；扩展Parser必须配语义schema、迁移、roundtrip和错误恢复，不只加正则。详见[OMG UML 2.5.1规范入口](https://www.omg.org/spec/UML/2.5.1)。

### UML Class

保留三段类盒（name/stereotype、attributes、operations）、visibility、static、abstract语义；按完整最长行测量，不用截断破坏签名。inheritance/realization三角在父类端，aggregation/composition菱形在整体端；association不默认加箭头，dependency方向明确。marker使用唯一id、refX/refY/markerUnits与stroke保持稳定，测marker tip到真实边界误差≤1world px。粉色原案例UNKNOWN，需六关系夹具替代猜测。

### Flowchart

默认TB分层；decision菱形保留yes/no labels，回边沿外侧通道，输入输出平行四边形/起止胶囊需要shape-specific ports。所有声称正交的边每段dx≈0或dy≈0；长label占间距，不能弯曲边来掩盖节点太窄。校验start/end、不可达/孤立节点、缺分支标签、非法循环由语义决定；合法循环不能按DAG一律拒绝。

### DFD

明确选用一种图形方言（当前圆过程接近Yourdon/DeMarco）并在帮助显示，不混用UML控制流。external entity、process、data store、data flow均有正式类型；禁止entity→entity、store→store及绕过process的非法流。Context与Level1/2分别建约束，编号与跨层输入输出平衡可校验；未建父子层模型前只称level标记，不能假称分解。

布局按角色/流向、反馈通道、数据流label宽度处理，非容器不重叠；反向平行边采用分离通道与标签槽。process编号和名称分行测量，store双线/开口矩形按选定方言统一，边终止于真实shape边界。

### Activity / Use Case

Activity泳道是容器，不是背景色：所有成员有唯一分区归属，布局先分区再控制流，cross-lane流保留。decision/merge菱形、initial圆、activity final同心圆、fork/join条、guard条件各有语义校验。TB流中的fork/join优先水平条；必须有合理的多出/多入语义。

Use Case actor在系统边界外，use-case ellipse在所属边界内，多个system boundary不重复包围全体节点；association普通线，include/extend带关键字虚线有向，generalization空心三角。通过边界与shape ports策略共享基础设施，不共享所有默认边样式。

### Functional Module

默认TB，root居中，父节点对其子树跨度中点，兄弟间距随子树宽；统一水平母线+垂直支线，contains不用箭头。保存原节点id/order；多root排森林，多parent拒绝或显式DAG模式。LR为横向树的旋转策略，不能只调通用ELK方向；交叉/回路由semantic validation阻止。

### Architecture

以group parentId构建compound graph，自底向上测容器尺寸，跨层边用明确port；按应用/服务/数据层角色形成软rank约束，用户自定义分组优先。数据库圆柱、队列明确图标/标签、外部系统边界与普通服务区分；不能所有类型只改文字。

移除坐标取模与固定band高，容器拖动应整体平移子图；成员移动跨边界是显式重归属操作。layout稳定性检查已有手动位置是否被无端重排；避免换方向后旧groups/edges残留。

## 是否替换引擎

保留ELK，先做小适配试点：Flowchart与Architecture各20/50节点，用当前已存夹具对照端点/穿盒/标签/overlap以及cold/warm耗时。若ELK不能满足某一类专有语法，用独立strategy；不等于换Vue、Pinia或文档模型。

仅当适配试点仍无法过几何Gate，且替代方案在相同夹具、字体、硬件、输出功能上有证据优势，再提交ADR列许可、包体、迁移成本、旧JSON兼容、可访问性和导出收益。当前没有进行替代库benchmark，不能宣称某新库更好。[ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html)支持端口/正交/复合图等能力；当前问题首先在本项目适配与几何一致性。
