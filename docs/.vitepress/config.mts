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
  // 手机浏览器地址栏的颜色，和浅色模式的底色一致
  ['meta', { name: 'theme-color', content: '#fdf3f6' }],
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
  /**
   * 默认浅色；访客切换到深色后会记住，下次打开还是深色。
   * VitePress 的类型定义里 initialValue 只写了 'dark'，但运行时也支持 'light'（这个项目构建时不检查类型）
   */
  appearance: { initialValue: 'light' as 'dark' },
  /** 站内锚点跳转时离顶部的距离，和 base.css 的 scroll-padding-top（导航高度 + 16px）一致 */
  scrollOffset: 76,
  /** docs/data 里是即刻、相册、心愿清单的数据文件，由各自的 *.data.ts 读取，不单独生成页面 */
  srcExclude: ['**/README.md', 'data/**', ...(isProduction() ? findDraftFiles(srcDir) : [])],
  head,
  markdown: {
    math: true,
    image: { lazyLoading: true },
    theme: { light: 'github-light', dark: 'github-dark' }
  },
  sitemap: SITE_URL
    ? {
        hostname: SITE_URL,
        // 写作台不需要被搜索引擎收录
        transformItems: (items) => items.filter((item) => !/^write(\.html)?$/.test(item.url))
      }
    : undefined,
  vite: {
    plugins: [
      {
        // 手写文字框用的几套字体（@fontsource）：每个字体块都附带一份 .woff 备用格式，现在的浏览器都认 woff2，
        // 把备用的去掉，构建出来的文件少一半（见 theme/ink/fonts.ts）
        name: 'blog:fontsource-woff2-only',
        enforce: 'pre',
        transform(code, id) {
          const file = id.split(String.fromCharCode(92)).join('/').split('?')[0]
          if (file.includes('/@fontsource/') && file.endsWith('/400.css')) {
            return code.replace(/,\s*url\([^)]+\.woff\)\s*format\('woff'\)/g, '')
          }
        }
      },
      {
        // 霞鹜文楷的字体文件按字拆成了很多小块，样式里没写 font-display。
        // 加上 swap：字体还没下载完时先用系统字体显示标题，下载完再换，标题不会空白一下
        name: 'blog:font-display-swap',
        enforce: 'pre',
        transform(code, id) {
          if (/lxgw-wenkai-screen-webfont\/.+\.css$/.test(id.replace(/\\/g, '/'))) {
            return code.replace(/@font-face\s*\{/g, '@font-face{font-display:swap;')
          }
        }
      }
    ]
  },
  /** 动态生成的页面（分页、单个标签/分类）设置各自的标题 */
  transformPageData(pageData) {
    const p = pageData.params
    if (p?.num) pageData.title = `第 ${p.num} 页`
    else if (p?.name && pageData.relativePath.startsWith('tags/')) pageData.title = `标签：${p.name}`
    else if (p?.name && pageData.relativePath.startsWith('categories/')) pageData.title = `分类：${p.name}`
    // 单个相册页、单本笔记本：横幅和浏览器标签页上显示它的名字（[slug].paths.ts 在 params 里给 title）
    else if (p?.title && pageData.relativePath.startsWith('album/')) pageData.title = String(p.title)
    else if (p?.title && pageData.relativePath.startsWith('notebooks/')) pageData.title = String(p.title)
  },
  themeConfig: {
    ...blog,
    siteUrl: SITE_URL,
    search: { provider: 'local', options: searchOptions }
  },
  buildEnd: genFeed
})
