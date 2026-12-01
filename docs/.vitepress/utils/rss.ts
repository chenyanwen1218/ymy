/*
 * RSS 订阅：构建结束后（buildEnd）在输出目录写 feed.xml，包含最近 20 篇文章的全文。
 * 只在 npm run build 时运行，本地 npm run dev 不会生成。
 */
import fs from 'node:fs'
import path from 'node:path'
import { Feed } from 'feed'
import matter from 'gray-matter'
import { createMarkdownRenderer, type ContentData, type SiteConfig } from 'vitepress'
import type { ThemeConfig } from '../theme/types'
import { listPostFiles, transformPosts } from './posts'

const MAX_ITEMS = 20
/** 文章里写的时间没有时区，按北京时间（UTC+8）理解 */
const TZ_OFFSET_MS = 8 * 60 * 60 * 1000

export async function genFeed(config: SiteConfig<ThemeConfig>): Promise<void> {
  const theme = config.site.themeConfig
  const siteUrl = theme.siteUrl
  if (!siteUrl) {
    console.log(
      '没有设置站点地址，跳过生成 RSS。部署到 GitHub Pages 时会自动设置；本地需要的话在 blog.config.ts 填 url'
    )
    return
  }

  const { srcDir, outDir } = config
  const base = config.site.base

  // 只取真正构建出来的文章页（草稿、被排除的文件不算）
  const pages = new Set(config.pages)
  const files = listPostFiles(srcDir).filter((file) => pages.has(file))
  const sources = new Map<string, { file: string; src: string }>()
  const raw: ContentData[] = files.map((file) => {
    const src = fs.readFileSync(path.join(srcDir, file), 'utf-8')
    const url =
      '/' + file.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, config.cleanUrls ? '' : '.html')
    sources.set(url, { file, src })
    return { url, src, frontmatter: matter(src).data, html: undefined, excerpt: undefined }
  })
  // transformPosts 会去掉草稿，并按发布时间从新到旧排好
  const posts = transformPosts(raw).slice(0, MAX_ITEMS)

  const md = await createMarkdownRenderer(srcDir, config.markdown, base, config.logger)

  const items = posts.map((post) => {
    const { file, src } = sources.get(post.url)!
    const absFile = path.join(srcDir, file)
    const link = new URL(post.url.replace(/^\//, ''), siteUrl).href
    // 和页面构建时一样传入 env，链接才会按 cleanUrls 生成
    const env = { path: absFile, relativePath: file, cleanUrls: config.cleanUrls }
    const html = md.render(src, env)
    const published = post.timestamp
      ? new Date(post.timestamp - TZ_OFFSET_MS)
      : fs.statSync(absFile).mtime
    return {
      post,
      published,
      item: {
        title: post.title,
        id: link,
        link,
        date: published,
        description: post.excerpt,
        content: absolutize(cleanHtml(html), { siteUrl, pageUrl: link, base, srcDir, outDir, absFile }),
        category: post.tags.map((name) => ({ name })),
        extensions: [{ name: 'dc:creator', objects: { _text: theme.author } }]
      }
    }
  })

  const startYear = String(theme.since ?? '').slice(0, 4)
  const thisYear = String(new Date().getFullYear())
  const years = startYear && startYear !== thisYear ? `${startYear}-${thisYear}` : thisYear
  const license = theme.copyright?.license
  // 频道的更新时间取最近一次发布或更新，内容不变时多次构建结果相同
  const newest = items.reduce(
    (max, { published, post }) => Math.max(max, +published, post.updated ? updatedTime(post.updated) : 0),
    0
  )

  const feed = new Feed({
    title: theme.title,
    description: theme.description,
    id: siteUrl,
    link: siteUrl,
    language: 'zh-CN',
    image: siteUrl + 'favicon.svg',
    favicon: siteUrl + 'favicon.svg',
    copyright: `© ${years} ${theme.author}${license ? `，采用 ${license} 许可协议` : ''}`,
    updated: newest ? new Date(newest) : undefined,
    feedLinks: { rss: siteUrl + 'feed.xml' },
    author: { name: theme.author, link: siteUrl }
  })
  for (const { item } of items) feed.addItem(item)

  fs.writeFileSync(path.join(outDir, 'feed.xml'), feed.rss2())
  console.log(`已生成 RSS：${siteUrl}feed.xml（${items.length} 篇文章）`)
}

/** updated 是 “YYYY-MM-DD HH:mm” 形式的北京时间 */
function updatedTime(value: string): number {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/)
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - TZ_OFFSET_MS : 0
}

/** 去掉只在网页上有用的部分：标题旁的 # 链接、代码块的复制按钮和语言标签 */
function cleanHtml(html: string): string {
  return html
    .replace(/\s*<a class="header-anchor"[^>]*>[\s\S]*?<\/a>/g, '')
    .replace(/<button title="Copy Code" class="copy"><\/button>/g, '')
    .replace(/<span class="lang">[^<]*<\/span>/g, '')
}

interface UrlContext {
  siteUrl: string
  pageUrl: string
  base: string
  srcDir: string
  outDir: string
  absFile: string
}

/**
 * 阅读器不知道文章在哪个网址下，所以正文里的链接和图片都改成完整地址：
 * - 以 / 开头的：图片指向 docs/public（不带 base），链接已经带了 base，两种都换成站点地址开头；
 * - 相对路径（./xx、../xx、#标题）：相对文章网址解析。
 * 文章旁边用相对路径引用的图片，在网站上会被打包成带哈希的文件名，或者直接内联进页面，
 * 没有固定地址；这里把原图复制到输出目录里和源文件相同的位置，让完整地址能打开。
 */
function absolutize(html: string, ctx: UrlContext): string {
  return html.replace(/(\s(src|href|poster)\s*=\s*)(["'])(.*?)\3/gi, (whole, pre, attr, quote, value) => {
    const url = toAbsolute(value.trim(), attr.toLowerCase() !== 'href', ctx)
    return url === null ? whole : `${pre}${quote}${url}${quote}`
  })
}

function toAbsolute(value: string, isMedia: boolean, ctx: UrlContext): string | null {
  if (!value || /^[a-z][a-z\d+.-]*:/i.test(value)) return null // 已经是完整地址，或 mailto:、data: 等
  try {
    if (value.startsWith('//')) return new URL(value, ctx.siteUrl).href
    if (value.startsWith('/')) {
      const rest = value.startsWith(ctx.base) ? value.slice(ctx.base.length) : value.slice(1)
      return new URL(rest, ctx.siteUrl).href
    }
    if (isMedia) copyLocalAsset(value, ctx)
    return new URL(value, ctx.pageUrl).href
  } catch {
    return null
  }
}

function copyLocalAsset(value: string, ctx: UrlContext) {
  const clean = decodeURI(value.replace(/[?#].*$/, ''))
  const from = path.resolve(path.dirname(ctx.absFile), clean)
  const rel = path.relative(ctx.srcDir, from)
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(from)) return
  const to = path.join(ctx.outDir, rel)
  if (fs.existsSync(to)) return // 不覆盖已有文件
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
}
