import { fileURLToPath } from 'node:url'
import { defineConfig, type HeadConfig } from 'vitepress'
import blog from '../../blog.config'
import type { ThemeConfig } from './theme/types'
import { findDraftFiles, isProduction } from './utils/posts'
import { searchOptions } from './utils/search'
import { genFeed } from './utils/rss'

const srcDir = fileURLToPath(new URL('..', import.meta.url))

/**
 * GitHub Actions 部署时由 actions/configure-pages 传入：
 * SITE_ORIGIN 例如 https://name.github.io，BASE_PATH 例如 /blog（用户主页仓库时为空）
 */
const BASE = (process.env.BASE_PATH ?? '').replace(/\/+$/, '') + '/'
const SITE_URL = process.env.SITE_ORIGIN
  ? process.env.SITE_ORIGIN.replace(/\/+$/, '') + BASE
  : blog.url
    ? blog.url.replace(/\/*$/, '/')
    : ''

const head: HeadConfig[] = [
  ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}favicon.svg` }],
  ['meta', { name: 'theme-color', content: blog.themeColor }],
  ['style', {}, `:root{--blog-accent-base:${blog.themeColor}}`]
]
if (SITE_URL) {
  head.push(['link', { rel: 'alternate', type: 'application/rss+xml', title: blog.title, href: `${SITE_URL}feed.xml` }])
}

export default defineConfig<ThemeConfig>({
  lang: 'zh-CN',
  title: blog.title,
  description: blog.description,
  base: BASE,
  cleanUrls: true,
  /** 站内锚点跳转时离顶部的距离，和 base.css 的 scroll-padding-top（导航高度 + 16px）一致 */
  scrollOffset: 76,
  srcExclude: ['**/README.md', ...(isProduction() ? findDraftFiles(srcDir) : [])],
  head,
  markdown: {
    math: true,
    image: { lazyLoading: true },
    theme: { light: 'github-light', dark: 'github-dark' }
  },
  sitemap: SITE_URL ? { hostname: SITE_URL } : undefined,
  /** 动态生成的页面（分页、单个标签/分类）设置各自的标题 */
  transformPageData(pageData) {
    const p = pageData.params
    if (p?.num) pageData.title = `第 ${p.num} 页`
    else if (p?.name && pageData.relativePath.startsWith('tags/')) pageData.title = `标签：${p.name}`
    else if (p?.name && pageData.relativePath.startsWith('categories/')) pageData.title = `分类：${p.name}`
  },
  themeConfig: {
    ...blog,
    siteUrl: SITE_URL,
    search: { provider: 'local', options: searchOptions }
  },
  buildEnd: genFeed
})
