/**
 * zh-CN 词典（schema 定义方；en-US 以 satisfies 对齐）。
 * 品牌名（DigitalScopeLab / DigitalScope Diagram）与行业术语刻意不翻译。
 */
const zhCN = {
  notice: {
    close: '关闭公告',
  },
  nav: {
    modules: '图表类型',
    faq: '常见问题',
    enterDiagram: '进入 Diagram',
    loginOrRegister: '登录 / 注册',
    loginOrRegisterTitle: '登录或注册 DigitalScopeLab 账号（在编辑器中打开）',
    accountEntryTitle: '查看账号中心（在编辑器中打开）',
    home: '首页',
    primaryNav: '主导航',
    skipToContent: '跳到主要内容',
    menu: '菜单',
    close: '关闭',
  },
  toggle: {
    label: 'English',
    title: 'Switch to English',
  },
  home: {
    title: 'DigitalScope Diagram · 在线专业制图与软件工程图表平台',
    description:
      'DigitalScope Diagram 产品页：面向软件工程的在线图表工作台，覆盖 9 类 10 种图——SQL→ER、Java→UML 类图、脚本生成时序/流程图，以及用例/活动/DFD/架构/功能结构编辑器，粘贴源码一键生成或调色板手绘，游客免费。',
    heroTitleA: '为软件工程而生的',
    heroTitleB: '在线图表工作台',
    heroSubtitle:
      'DigitalScope Diagram 覆盖 9 类 10 种专业图：SQL→ER（双表示法）、Java→UML 类图、脚本→时序/流程图，以及用例/活动/DFD/架构/功能结构手绘编辑器——确定性解析生成与专业手工编辑，游客免费。',
    ctaPrimary: '进入 Diagram 工作台',
    ctaSecondary: '查看支持的图表',
    heroMetaTypes: '{types} 类图种',
    heroMetaRepresentations: '{count} 种表示法',
    heroMetaExport: 'PNG / SVG / JSON 导出',
    demoSqlLabel: 'SQL 输入',
    demoErLabel: 'ER 输出',
    demoAlt: 'DigitalScope Diagram 生成的 ER 图：teachers 与 courses 实体及 1:N 关系',
    demoCaption: '以上为编辑器真实输出截取',
    sectionModules: '支持的图表类型',
    sectionModulesSub: '每个入口都是可用的编辑器：粘贴源码生成，或从调色板手绘。',
    capabilityGenerate: '生成',
    capabilityManual: '手绘',
    capabilityOpen: '打开编辑器',
    sectionFaq: '常见问题',
    sectionFaqSub: '使用边界与数据说明。',
    sectionQuickstart: '三步上手',
    sectionQuickstartSub: '从 SQL 或脚本到专业图表，全程无需登录。',
    quickstart: [
      {
        index: '01',
        title: '粘贴你的源',
        description: '把建表 SQL、Java 源码或流程脚本贴进左侧编辑器——示例库可直接载入真实样例。',
      },
      {
        index: '02',
        title: '一键生成',
        description: '确定性解析器即刻产出布局规整的图：主外键、基数标注、继承关系全部就位。',
      },
      {
        index: '03',
        title: '精修与导出',
        description: '拖拽调整、自动布局、三级校验；导出 PNG（透明/3x）、SVG 或 JSON 文档。',
      },
    ],
    quickstartCta: '打开 Diagram 工作台 →',
    capabilities: {
      er: {
        kind: 'ER 图',
        name: 'SQL → ER 实体关系图',
        description:
          '粘贴 MySQL 建表语句一键生成；支持关系型与 Chen 双表示法，基数/参与约束完整标注。',
      },
      umlClass: {
        kind: 'UML',
        name: 'Java → UML 类图',
        description: '解析类源码生成三段式类盒；继承/实现/聚合/组合/依赖六种关系规范渲染。',
      },
      umlSequence: {
        kind: 'UML',
        name: 'UML 时序图',
        description: '脚本驱动的交互时序：参与者、消息、激活条与 alt/opt/loop 组合片段。',
      },
      flowchart: {
        kind: '流程',
        name: '流程图',
        description: '脚本生成标准流程图：起止/判定/输入输出专业符号与正交连线。',
      },
      umlUseCase: {
        kind: 'UML',
        name: '用例图',
        description: '系统边界、参与者与用例的手绘编辑器；include/extend/generalization 关系齐全。',
      },
      umlActivity: {
        kind: 'UML',
        name: '活动图',
        description: '泳道分区活动流：分叉/汇合、判定与守卫条件。',
      },
      dfd: {
        kind: '数据',
        name: '数据流图',
        description: '过程圆、外部实体与数据存储；Context 与分层 Level 语义校验。',
      },
      architecture: {
        kind: '架构',
        name: '架构图',
        description: '分层分组架构：客户端/应用/数据层容器化布局，服务/数据库/队列专业形状。',
      },
      functionalModule: {
        kind: '结构',
        name: '功能结构图',
        description: '层级分解树：父模块对子树居中、同层对齐的母线式结构图。',
      },
    },
    faq: [
      {
        index: '01',
        title: '需要注册吗？',
        description: '不需要。全部 9 类图种游客即可使用；登录仅在需要云端保存项目时使用。',
      },
      {
        index: '02',
        title: '我的数据去哪里？',
        description: '解析、布局、渲染与导出全部在你的浏览器本地完成；未登录时不产生服务器存储。',
      },
      {
        index: '03',
        title: '能导出什么格式？',
        description: 'SVG（矢量）、PNG（含透明与 3x 高清）与 JSON 文档（可再次导入继续编辑）。',
      },
    ],
  },
  footer: {
    ecosystem: '生态',
    platformVersion: '平台版本',
    currentVersion: '当前版本',
    note: '本站不展示任何虚构的用户、订单或运营数据；所有产品状态以实际交付进度为准。',
  },
  notFound: {
    title: '404 · 页面未找到 · DigitalScope Diagram',
    heading: '页面未找到',
    description: '你访问的页面不存在，或者它已经在某个迭代中被移动了。',
    link: '回到首页',
  },
}

export type LocaleSchema = typeof zhCN
export default zhCN
