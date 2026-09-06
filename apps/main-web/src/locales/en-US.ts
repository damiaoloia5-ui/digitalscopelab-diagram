import type { LocaleSchema } from './zh-CN'

/**
 * en-US dictionary — structurally aligned with zh-CN via `satisfies`
 * (missing keys fail at compile time).
 */
export default {
  nav: {
    modules: 'Product',
    principles: 'Engineering Principles',
    enterDiagram: 'Open Diagram',
    home: 'Home',
    primaryNav: 'Primary navigation',
  },
  toggle: {
    label: '中文',
    title: '切换到中文',
  },
  home: {
    title: 'DigitalScope Diagram · Professional Online Diagramming for Software Engineering',
    description:
      'DigitalScope Diagram: convert MySQL DDL to ER diagrams instantly, Java source to UML class diagrams, scripts to sequence and flowcharts — plus use-case, activity, DFD, architecture and functional-structure editors. Free without sign-up.',
    eyebrow: 'Release Candidate · Public beta soon',
    heroTitleA: 'The online diagramming workbench',
    heroTitleB: 'built for software engineering',
    heroSubtitle:
      'DigitalScope Diagram covers 10 professional diagram types across 9 categories: SQL→ER (dual notations), Java→UML class diagrams, script→sequence/flowcharts, plus use-case, activity, DFD, architecture and functional-structure editors — deterministic parsing and professional manual editing, free for guests.',
    ctaModules: 'Explore the product',
    ctaDiagram: 'Open DigitalScope Diagram',
    metaTech: 'monorepo · vue · express · prisma',
    sectionModules: 'Product capabilities',
    sectionModulesSub: 'Real delivery status only — nothing unfinished is presented as available.',
    sectionPrinciples: 'Engineering principles',
    sectionPrinciplesSub: 'How this platform is built determines how far it goes.',
    modules: {
      editor: {
        kind: 'Core product',
        name: 'Diagram editor',
        description:
          'Professional online diagramming (Release Candidate): 10 diagram types across 9 categories — SQL→ER, Java→UML class diagrams, script→sequence/flowcharts, and use-case, activity, DFD, architecture and functional-structure editors. Free for guests.',
        link: 'Open product',
      },
      cloud: {
        kind: 'Capability',
        name: 'Cloud projects',
        description:
          'Sign in to save diagrams as cloud projects and continue across devices; guest mode unlocks every diagram type without registration.',
        link: 'Open product',
      },
      infra: {
        kind: 'Infrastructure',
        name: 'Unified API & Admin',
        description:
          'The unified backend and admin console behind Diagram: accounts, cloud storage and operations (internal system).',
      },
    },
    principles: [
      {
        index: '01',
        title: 'Engineering first',
        description:
          'Architecture that can evolve: strict typing, unified conventions, testability and observability — before product features.',
      },
      {
        index: '02',
        title: 'Trustworthy data',
        description:
          'No fabricated metrics or sample data. Every number on screen comes from a real system.',
      },
      {
        index: '03',
        title: 'Incremental delivery',
        description:
          'Local development, staging verification, production release — every step revertible and auditable.',
      },
    ],
  },
  footer: {
    platformVersion: 'Platform version',
    currentVersion: 'Current version',
    note: 'This site never displays fabricated users, orders or operational data; product status reflects actual delivery.',
  },
  notFound: {
    title: 'Page not found · DigitalScope Diagram',
    heading: 'Page not found',
    description: 'The page you are looking for does not exist, or was moved in a recent iteration.',
    link: 'Back to home',
  },
} satisfies LocaleSchema
