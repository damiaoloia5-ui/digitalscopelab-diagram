import type { GraphTypeConfig, InspectorFieldSpec, PaletteItem } from './type-config'

/**
 * 五新图种编辑配置（C4–C8 / ADR-017）：复用 type-config 的规格类型。
 * 手绘编辑器为主（无确定性生成器，不承诺自动生成——功能真实性）。
 */

const nameOnlyFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
]

/* ---------------- 用例图（C4） ---------------- */

const useCaseFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
  { key: 'description', label: '说明（可选）', type: 'text' },
]

export const useCaseTypeConfig: GraphTypeConfig = {
  type: 'UML_USE_CASE',
  title: 'UML 用例图',
  sourceLabel: '用例描述',
  sourcePlaceholder:
    '本图种为手绘编辑器：从调色板添加角色/用例/系统边界并连线，或直接打开示例文档。',
  sampleSource: '',
  palette: [
    { kind: 'actor', label: '角色', glyph: '۩' },
    { kind: 'use-case', label: '用例', glyph: '◯' },
    { kind: 'system-boundary', label: '系统边界', glyph: '▭┄' },
  ],
  elementKinds: [
    { kind: 'actor', label: '角色', initialData: () => ({ name: '角色' }), fields: useCaseFields },
    {
      kind: 'use-case',
      label: '用例',
      initialData: () => ({ name: '用例' }),
      fields: useCaseFields,
    },
    {
      kind: 'system-boundary',
      label: '系统边界',
      initialData: () => ({ name: '系统' }),
      fields: useCaseFields,
    },
  ],
  connectionKinds: [
    { kind: 'association', label: '关联（实线）' },
    { kind: 'include', label: '«include»（虚线箭头）' },
    { kind: 'extend', label: '«extend»（虚线箭头）' },
    { kind: 'generalization', label: '泛化（空心三角）' },
  ],
  connectionFields: [{ key: 'label', label: '标签', type: 'text' }],
}

/* ---------------- 活动图（C5） ---------------- */

const actionFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
  { key: 'laneId', label: '所属泳道', type: 'lane-select' },
]

export const activityTypeConfig: GraphTypeConfig = {
  type: 'UML_ACTIVITY',
  title: 'UML 活动图',
  sourceLabel: '活动描述',
  sourcePlaceholder: '本图种为手绘编辑器：初始/动作/决策/分叉/汇接/终点 + 泳道，或打开示例文档。',
  sampleSource: '',
  palette: [
    { kind: 'initial', label: '初始', glyph: '●' },
    { kind: 'action', label: '动作', glyph: '▢' },
    { kind: 'decision', label: '决策', glyph: '◇' },
    { kind: 'merge', label: '汇合', glyph: '◇+' },
    { kind: 'fork', label: '分叉', glyph: '▬' },
    { kind: 'join', label: '汇接', glyph: '▮' },
    { kind: 'final', label: '终点', glyph: '◉' },
    { kind: 'lane', label: '泳道', glyph: '▤' },
  ],
  elementKinds: [
    {
      kind: 'initial',
      label: '初始',
      initialData: () => ({ name: '初始' }),
      fields: nameOnlyFields,
    },
    { kind: 'action', label: '动作', initialData: () => ({ name: '动作' }), fields: actionFields },
    {
      kind: 'decision',
      label: '决策',
      initialData: () => ({ name: '判断？' }),
      fields: actionFields,
    },
    { kind: 'merge', label: '汇合', initialData: () => ({ name: '汇合' }), fields: actionFields },
    { kind: 'fork', label: '分叉', initialData: () => ({ name: '分叉' }), fields: nameOnlyFields },
    { kind: 'join', label: '汇接', initialData: () => ({ name: '汇接' }), fields: nameOnlyFields },
    { kind: 'final', label: '终点', initialData: () => ({ name: '终点' }), fields: nameOnlyFields },
    { kind: 'lane', label: '泳道', initialData: () => ({ name: '泳道' }), fields: nameOnlyFields },
  ],
  connectionKinds: [{ kind: 'control-flow', label: '控制流（箭头）' }],
  connectionFields: [{ key: 'guard', label: '守卫条件（如 [通过]）', type: 'text' }],
}

/* ---------------- DFD（C6，Yourdon/DeMarco，ADR-017） ---------------- */

const dfdFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
  { key: 'number', label: '编号（可选，如 1.2）', type: 'text' },
]

export const dfdTypeConfig: GraphTypeConfig = {
  type: 'DFD',
  title: '数据流图',
  sourceLabel: '数据流描述',
  sourcePlaceholder: '本图种为手绘编辑器：外部实体/过程/数据存储 + 数据流，或打开示例文档。',
  sampleSource: '',
  palette: [
    { kind: 'external-entity', label: '外部实体', glyph: '▭' },
    { kind: 'process', label: '过程', glyph: '◯' },
    { kind: 'data-store', label: '数据存储', glyph: '═' },
  ],
  elementKinds: [
    {
      kind: 'external-entity',
      label: '外部实体',
      initialData: () => ({ name: '外部方' }),
      fields: dfdFields,
    },
    { kind: 'process', label: '过程', initialData: () => ({ name: '过程' }), fields: dfdFields },
    {
      kind: 'data-store',
      label: '数据存储',
      initialData: () => ({ name: '数据存储' }),
      fields: dfdFields,
    },
  ],
  connectionKinds: [{ kind: 'data-flow', label: '数据流（箭头）' }],
  connectionFields: [{ key: 'label', label: '流动的数据（必填语义）', type: 'text' }],
}

/* ---------------- 功能结构图（C7） ---------------- */

const moduleFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
  { key: 'description', label: '说明（可选）', type: 'text' },
]

export const functionalModuleTypeConfig: GraphTypeConfig = {
  type: 'FUNCTIONAL_MODULE',
  title: '功能结构图',
  sourceLabel: '功能清单',
  sourcePlaceholder: '本图种为手绘编辑器：添加模块并用「包含」组织层级，或打开示例文档。',
  sampleSource: '',
  palette: [{ kind: 'module', label: '模块', glyph: '▢' }],
  elementKinds: [
    { kind: 'module', label: '模块', initialData: () => ({ name: '模块' }), fields: moduleFields },
  ],
  connectionKinds: [{ kind: 'contains', label: '包含（父 → 子）' }],
  connectionFields: [],
}

/* ---------------- 架构图（C8） ---------------- */

export const ARCHITECTURE_PALETTE: ReadonlyArray<PaletteItem> = [
  { kind: 'group', label: '分组/层', glyph: '▭┄' },
  { kind: 'browser', label: '浏览器', glyph: '▣' },
  { kind: 'mobile', label: '移动端', glyph: '▯' },
  { kind: 'frontend', label: '前端', glyph: '◧' },
  { kind: 'client', label: '客户端', glyph: '◨' },
  { kind: 'gateway', label: '网关', glyph: '⧢' },
  { kind: 'backend', label: '后端服务', glyph: '▣' },
  { kind: 'service', label: '服务', glyph: '▢' },
  { kind: 'database', label: '数据库', glyph: '▤' },
  { kind: 'cache', label: '缓存', glyph: '▦' },
  { kind: 'storage', label: '存储', glyph: '▥' },
  { kind: 'message-queue', label: '消息队列', glyph: '⧗' },
  { kind: 'external-service', label: '外部服务', glyph: '◌' },
  { kind: 'third-party-api', label: '三方 API', glyph: '◍' },
  { kind: 'cloud', label: '云', glyph: '☁' },
  { kind: 'server', label: '服务器', glyph: '▤' },
  { kind: 'container', label: '容器', glyph: '▢+' },
  { kind: 'runtime', label: '运行时', glyph: '◎' },
  { kind: 'custom-component', label: '自定义组件', glyph: '✚' },
]

const groupFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '分组名称', type: 'text' },
]

const componentFields: ReadonlyArray<InspectorFieldSpec> = [
  { key: 'name', label: '名称', type: 'text' },
  { key: 'technology', label: '技术栈（可选）', type: 'text' },
  { key: 'componentType', label: '自定义类型（仅自定义组件）', type: 'text' },
  { key: 'groupId', label: '所属分组', type: 'group-select' },
]

export const architectureTypeConfig: GraphTypeConfig = {
  type: 'ARCHITECTURE',
  title: '架构图',
  sourceLabel: '架构描述',
  sourcePlaceholder: '本图种为手绘编辑器：组件/分组 + 连接（协议标注），或打开示例文档。',
  sampleSource: '',
  palette: ARCHITECTURE_PALETTE,
  elementKinds: [
    { kind: 'group', label: '分组/层', initialData: () => ({ name: '分组' }), fields: groupFields },
    ...ARCHITECTURE_PALETTE.filter((item) => item.kind !== 'group').map((item) => ({
      kind: item.kind,
      label: item.label,
      initialData: () => ({ name: item.label }),
      fields: componentFields,
    })),
  ],
  connectionKinds: [{ kind: 'link', label: '连接（箭头）' }],
  connectionFields: [
    { key: 'label', label: '用途标签（可选）', type: 'text' },
    { key: 'protocol', label: '协议（HTTPS/REST/SQL…）', type: 'text' },
    { key: 'bidirectional', label: '双向连接', type: 'boolean' },
  ],
}
