/**
 * zh-CN 词典（schema 定义方；en-US 以 satisfies 对齐）。
 * 品牌名（DigitalScopeLab / DigitalScope Diagram）与行业术语刻意不翻译。
 */
const zhCN = {
  nav: {
    modules: '产品能力',
    principles: '工程原则',
    enterDiagram: '进入 Diagram',
    home: '首页',
    primaryNav: '主导航',
  },
  toggle: {
    label: 'English',
    title: 'Switch to English',
  },
  home: {
    title: 'DigitalScope Diagram · 在线专业制图与软件工程图表平台',
    description:
      'DigitalScope Diagram 产品页：在线 SQL 转 ER 图（MySQL 建表语句一键生成实体关系图）、Java 转 UML 类图、脚本生成时序/流程图，以及用例/活动/DFD/架构/功能结构编辑器，游客免费。',
    eyebrow: 'Release Candidate · 即将公开测试',
    heroTitleA: '为软件工程而生的',
    heroTitleB: '在线图表工作台',
    heroSubtitle:
      'DigitalScope Diagram 覆盖 9 类 10 种专业图：SQL→ER（双表示法）、Java→UML 类图、脚本→时序/流程图，以及用例/活动/DFD/架构/功能结构手绘编辑器——确定性解析生成与专业手工编辑，游客免费。',
    ctaModules: '了解产品能力',
    ctaDiagram: '进入 DigitalScope Diagram',
    metaTech: 'monorepo · vue · express · prisma',
    sectionModules: '产品能力',
    sectionModulesSub: '以下为本产品当前的真实交付状态，未交付的能力不会伪装成可用。',
    sectionPrinciples: '工程原则',
    sectionPrinciplesSub: '这个平台如何被构建，决定了它能走多远。',
    modules: {
      editor: {
        kind: '核心产品',
        name: '图表编辑器',
        description:
          '在线专业制图（Release Candidate）：9 类 10 图——SQL→ER、Java→UML 类图、脚本→时序/流程图与用例/活动/DFD/架构/功能结构编辑器，游客免费。',
        link: '查看产品',
      },
      cloud: {
        kind: '产品能力',
        name: '云端项目',
        description:
          '登录后可将图表保存为云端项目，跨设备继续编辑；游客模式无需注册即可使用全部图种。',
        link: '查看产品',
      },
      infra: {
        kind: '基础设施',
        name: '统一 API 与管理后台',
        description:
          'Diagram 背后的统一后端服务与管理后台，提供账户、云端存储与运营能力（内部系统）。',
      },
    },
    principles: [
      {
        index: '01',
        title: '工程优先',
        description: '以可长期演进的架构为先：严格类型、统一规范、可测试、可观测，再叠加产品能力。',
      },
      {
        index: '02',
        title: '数据可信',
        description: '不展示伪造的指标与示例数据。界面上出现的每一个数字，都必须来自真实系统。',
      },
      {
        index: '03',
        title: '渐进交付',
        description:
          '按阶段交付可用能力：本地开发、Staging 验证、生产发布，每一步都可回退、可审计。',
      },
    ],
  },
  footer: {
    platformVersion: '平台版本',
    currentVersion: '当前版本',
    note: '本站不展示任何虚构的用户、订单或运营数据；所有产品状态以实际交付进度为准。',
  },
  notFound: {
    title: '页面未找到 · DigitalScope Diagram',
    heading: '页面未找到',
    description: '你访问的页面不存在，或者它已经在某个迭代中被移动了。',
    link: '回到首页',
  },
}

export type LocaleSchema = typeof zhCN
export default zhCN
