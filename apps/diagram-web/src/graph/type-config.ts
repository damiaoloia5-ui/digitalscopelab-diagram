import type { GraphDiagramType } from '@digitalscopelab/diagram-core'

/**
 * 图种编辑配置（F2 / ADR-013）：调色板与属性检查器共用。
 * 检查器由字段规格驱动（schema-driven inspector），新图种只需声明规格。
 */

export interface PaletteItem {
  kind: string
  label: string
  /** 调色板速记符号（非 emoji，保持工程感） */
  glyph: string
}

export type InspectorFieldSpec =
  | { key: string; label: string; type: 'text'; placeholder?: string }
  | { key: string; label: string; type: 'boolean' }
  | { key: string; label: string; type: 'int'; min?: number }
  | {
      key: string
      label: string
      type: 'select'
      options: ReadonlyArray<{ value: string; label: string }>
    }
  | {
      key: string
      label: string
      type: 'list'
      addLabel: string
      columns: ReadonlyArray<InspectorFieldSpec>
      newRow: () => Record<string, unknown>
      /** 行内子字段省略展示时的行摘要 */
      summarize: (row: Record<string, unknown>) => string
    }

export interface ElementKindConfig {
  kind: string
  label: string
  /** 新建该种类元素的初始 data */
  initialData: () => Record<string, unknown>
  fields: ReadonlyArray<InspectorFieldSpec>
}

export interface ConnectionKindConfig {
  kind: string
  label: string
}

export interface GraphTypeConfig {
  type: GraphDiagramType
  title: string
  /** 源文本入口（任务名，与 HomePage 卡片一致） */
  sourceLabel: string
  sourcePlaceholder: string
  sampleSource: string
  palette: ReadonlyArray<PaletteItem>
  elementKinds: ReadonlyArray<ElementKindConfig>
  connectionKinds: ReadonlyArray<ConnectionKindConfig>
  connectionFields: ReadonlyArray<InspectorFieldSpec>
}

/* ---------------- 类图 ---------------- */

const VISIBILITY_OPTIONS = [
  { value: 'public', label: 'public +' },
  { value: 'private', label: 'private −' },
  { value: 'protected', label: 'protected #' },
  { value: 'package', label: 'package ~' },
] as const

const classFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
  {
    key: 'attributes',
    label: '属性',
    type: 'list',
    addLabel: '添加属性',
    columns: [
      { key: 'name', label: '名称', type: 'text' },
      { key: 'type', label: '类型', type: 'text' },
      { key: 'visibility', label: '可见性', type: 'select', options: VISIBILITY_OPTIONS },
      { key: 'isStatic', label: 'static', type: 'boolean' },
    ],
    newRow: () => ({
      id: `attr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: 'field',
      type: 'String',
      visibility: 'private',
      isStatic: false,
    }),
    summarize: (row) => `${row.visibility as string} ${row.name as string}: ${row.type as string}`,
  },
  {
    key: 'methods',
    label: '方法',
    type: 'list',
    addLabel: '添加方法',
    columns: [
      { key: 'name', label: '名称', type: 'text' },
      { key: 'returnType', label: '返回类型', type: 'text' },
      { key: 'visibility', label: '可见性', type: 'select', options: VISIBILITY_OPTIONS },
      { key: 'isStatic', label: 'static', type: 'boolean' },
      { key: 'isAbstract', label: 'abstract', type: 'boolean' },
      { key: 'parametersText', label: '参数（格式：Type 名称, …）', type: 'text' },
    ],
    newRow: () => ({
      id: `method-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: 'method',
      returnType: 'void',
      visibility: 'public',
      isStatic: false,
      isAbstract: false,
      parameters: [],
    }),
    summarize: (row) => `${row.visibility as string} ${row.name as string}()`,
  },
]

const sequenceFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
  { key: 'stereotype', label: '构造型（可选）', type: 'text', placeholder: 'control / service' },
]

const flowchartFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '文本', type: 'text' },
]

const classTypeConfig: GraphTypeConfig = {
  type: 'UML_CLASS',
  title: 'UML 类图',
  sourceLabel: 'Java 源码',
  sourcePlaceholder:
    '粘贴 Java 源码（支持 class / interface / enum / abstract class、字段与方法签名）…',
  sampleSource: `public abstract class Animal {
    protected String name;
    public abstract void speak();
}

public interface Flyable {
    void fly();
}

public class Bird extends Animal implements Flyable {
    private int wings;
    public void speak() {}
    public void fly() {}
}

public class Sparrow extends Bird {
    public void migrate(Sparrow companion) {}
}`,
  palette: [
    { kind: 'class', label: '类', glyph: '▭' },
    { kind: 'abstract-class', label: '抽象类', glyph: '▭*' },
    { kind: 'interface', label: '接口', glyph: '«i»' },
    { kind: 'enum', label: '枚举', glyph: '▤' },
  ],
  elementKinds: [
    {
      kind: 'class',
      label: '类',
      initialData: () => ({ name: '新类', attributes: [], methods: [] }),
      fields: classFields,
    },
    {
      kind: 'abstract-class',
      label: '抽象类',
      initialData: () => ({ name: '新抽象类', attributes: [], methods: [] }),
      fields: classFields,
    },
    {
      kind: 'interface',
      label: '接口',
      initialData: () => ({ name: '新接口', attributes: [], methods: [] }),
      fields: classFields,
    },
    {
      kind: 'enum',
      label: '枚举',
      initialData: () => ({ name: '新枚举', attributes: [], methods: [] }),
      fields: classFields,
    },
  ],
  connectionKinds: [
    { kind: 'inheritance', label: '继承（空心三角）' },
    { kind: 'realization', label: '实现（虚线三角）' },
    { kind: 'association', label: '关联（实线）' },
    { kind: 'directed-association', label: '定向关联（实线箭头）' },
    { kind: 'aggregation', label: '聚合（空心菱形）' },
    { kind: 'composition', label: '组合（实心菱形）' },
    { kind: 'dependency', label: '依赖（虚线箭头）' },
  ],
  connectionFields: [
    { key: 'label', label: '标签', type: 'text' },
    {
      key: 'sourceMultiplicity',
      label: '源端多重性',
      type: 'text',
      placeholder: '1 / 0..1 / * / 1..*',
    },
    {
      key: 'targetMultiplicity',
      label: '目标端多重性',
      type: 'text',
      placeholder: '1 / 0..1 / * / 1..*',
    },
  ],
}

/* ---------------- 时序图 ---------------- */

const sequenceTypeConfig: GraphTypeConfig = {
  type: 'UML_SEQUENCE',
  title: 'UML 时序图',
  sourceLabel: '交互脚本',
  sourcePlaceholder: '书写交互脚本（participant 用户 / 用户 -> 页面: 输入账号密码 …）…',
  sampleSource: `participant 用户
participant 登录页
participant 认证服务
participant 用户库

用户 -> 登录页: 输入账号密码
登录页 -> 认证服务: 校验凭据
认证服务 -> 用户库: 查询用户
认证服务 --> 登录页: 签发会话`,
  palette: [
    { kind: 'actor', label: '角色', glyph: '۩' },
    { kind: 'participant', label: '参与者', glyph: '▭' },
  ],
  elementKinds: [
    { kind: 'actor', label: '角色', initialData: () => ({ name: '角色' }), fields: sequenceFields },
    {
      kind: 'participant',
      label: '参与者',
      initialData: () => ({ name: '参与者' }),
      fields: sequenceFields,
    },
  ],
  connectionKinds: [
    { kind: 'message', label: '消息（实线箭头）' },
    { kind: 'return', label: '返回（虚线箭头）' },
    { kind: 'self-message', label: '自消息' },
  ],
  connectionFields: [
    { key: 'label', label: '消息文本', type: 'text' },
    { key: 'order', label: '顺序号', type: 'int', min: 0 },
  ],
}

/* ---------------- 流程图 ---------------- */

const flowchartTypeConfig: GraphTypeConfig = {
  type: 'FLOWCHART',
  title: '流程图',
  sourceLabel: '流程脚本',
  sourcePlaceholder: '书写流程脚本（start 撰写 / 撰写 --> 提交审核[是] …）…',
  sampleSource: `start 开始
input 撰写文章
process 提交审核
decision 审核通过？
process 修正后重新提交
output 发布上线
end 结束

开始 --> 撰写文章
撰写文章 --> 提交审核
提交审核 --> 审核通过？
审核通过？ --> 修正后重新提交 [否]
修正后重新提交 --> 提交审核
审核通过？ --> 发布上线 [是]
发布上线 --> 结束`,
  palette: [
    { kind: 'start', label: '开始', glyph: '（●' },
    { kind: 'end', label: '结束', glyph: '●）' },
    { kind: 'process', label: '过程', glyph: '▭' },
    { kind: 'decision', label: '决策', glyph: '◇' },
    { kind: 'input', label: '输入', glyph: '▱' },
    { kind: 'output', label: '输出', glyph: '▰' },
    { kind: 'document', label: '文档', glyph: '湾' },
    { kind: 'connector', label: '连接符', glyph: '◯' },
  ],
  elementKinds: [
    {
      kind: 'start',
      label: '开始',
      initialData: () => ({ name: '开始' }),
      fields: flowchartFields,
    },
    { kind: 'end', label: '结束', initialData: () => ({ name: '结束' }), fields: flowchartFields },
    {
      kind: 'process',
      label: '过程',
      initialData: () => ({ name: '过程' }),
      fields: flowchartFields,
    },
    {
      kind: 'decision',
      label: '决策',
      initialData: () => ({ name: '判断？' }),
      fields: flowchartFields,
    },
    {
      kind: 'input',
      label: '输入',
      initialData: () => ({ name: '输入' }),
      fields: flowchartFields,
    },
    {
      kind: 'output',
      label: '输出',
      initialData: () => ({ name: '输出' }),
      fields: flowchartFields,
    },
    {
      kind: 'document',
      label: '文档',
      initialData: () => ({ name: '文档' }),
      fields: flowchartFields,
    },
    {
      kind: 'connector',
      label: '连接符',
      initialData: () => ({ name: 'A' }),
      fields: flowchartFields,
    },
  ],
  connectionKinds: [{ kind: 'flow', label: '流程（箭头）' }],
  connectionFields: [{ key: 'label', label: '分支标签', type: 'text', placeholder: '是 / 否' }],
}

/* ---------------- 注册表 ---------------- */

const REGISTRY: Record<GraphDiagramType, GraphTypeConfig> = {
  UML_CLASS: classTypeConfig,
  UML_SEQUENCE: sequenceTypeConfig,
  FLOWCHART: flowchartTypeConfig,
}

export function graphTypeConfig(type: GraphDiagramType): GraphTypeConfig {
  return REGISTRY[type]
}

export function elementKindConfig(
  type: GraphDiagramType,
  kind: string,
): ElementKindConfig | undefined {
  return REGISTRY[type].elementKinds.find((config) => config.kind === kind)
}

export function connectionKindLabel(type: GraphDiagramType, kind: string): string {
  return REGISTRY[type].connectionKinds.find((config) => config.kind === kind)?.label ?? kind
}
