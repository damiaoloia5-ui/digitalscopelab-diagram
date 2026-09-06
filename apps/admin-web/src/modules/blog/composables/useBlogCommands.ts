import { useRouter } from 'vue-router'

import type { BlogPostKind } from '@digitalscopelab/types'

import { createBlogPost } from '@/api/blog'
import { registerCommands } from '@/composables/command-palette'

/**
 * Blog 模块静态命令集（Command Palette 注册用）：
 * 每个 Blog 页面调用一次；编辑器页额外注册编辑命令（PostEditor 内）。
 */

export function useBlogCommands(): void {
  const router = useRouter()

  async function quickCreate(kind: BlogPostKind): Promise<void> {
    try {
      const created = await createBlogPost({ title: '无标题草稿', kind })
      void router.push(`/blog/posts/${created.id}`)
    } catch {
      // 静默失败：命令面板无错误挂载点，创建失败时列表页仍可手动创建
    }
  }

  registerCommands('blog-nav', [
    {
      id: 'blog-new-article',
      label: '新建 Article',
      group: '新建',
      keywords: 'new create article 文章',
      run: () => void quickCreate('ARTICLE'),
    },
    {
      id: 'blog-new-note',
      label: '新建 Note',
      group: '新建',
      keywords: 'new create note 短记',
      run: () => void quickCreate('NOTE'),
    },
    {
      id: 'blog-new-devlog',
      label: '新建 Devlog',
      group: '新建',
      keywords: 'new create devlog 日志',
      run: () => void quickCreate('DEVLOG'),
    },
    {
      id: 'blog-go-overview',
      label: '打开 Blog 总览',
      group: '导航',
      keywords: 'overview dashboard 总览',
      run: () => void router.push('/blog'),
    },
    {
      id: 'blog-go-posts',
      label: '打开文章列表',
      group: '导航',
      keywords: 'posts list 文章',
      run: () => void router.push('/blog/posts'),
    },
    {
      id: 'blog-go-series',
      label: '打开系列工作台',
      group: '导航',
      keywords: 'series 系列',
      run: () => void router.push('/blog/series'),
    },
    {
      id: 'blog-go-media',
      label: '打开媒体库',
      group: '导航',
      keywords: 'media library 媒体',
      run: () => void router.push('/blog/media'),
    },
    {
      id: 'blog-go-taxonomy',
      label: '打开分类与标签',
      group: '导航',
      keywords: 'taxonomy tags categories 分类 标签',
      run: () => void router.push('/blog/taxonomy'),
    },
    {
      id: 'blog-go-import',
      label: '打开导入中心',
      group: '导航',
      keywords: 'import center 导入 docx pdf xlsx',
      run: () => void router.push('/blog/import'),
    },
  ])
}
