/* Node 端：读取文章、整理成 PostData。被 posts.data.ts、config.mts、分页路由和 RSS 共用。 */
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import type { ContentData } from 'vitepress'
import type { PostData } from '../theme/types'
import blog from '../../../blog.config'

const CJK =
  /[⺀-⿟぀-ヿ㄀-ㄯ㐀-䶿一-鿿가-힯豈-﫿]/g

const pad = (n: number) => String(n).padStart(2, '0')

export function isProduction() {
  return process.env.NODE_ENV === 'production'
}

/**
 * 从原文的 front matter 里取某个字段写的原样文字。
 * YAML 会把带时区的时间（2026-11-30 10:00:00+08:00）换算成 UTC，原来写的 10:00 就丢了，这里拿回原样。
 */
function rawField(src: string | undefined, key: string): string | undefined {
  const block = src?.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]
  const m = block?.match(new RegExp(`^${key}:[ \\t]*['"]?([^'"#\\r\\n]+)`, 'm'))
  return m?.[1].trim() || undefined
}

/**
 * 统一日期格式。写在文章里的时间按“墙上时间”原样显示，不做时区换算：
 * YAML 会把 2026-11-30 10:00:00 解析成 UTC 的 Date，所以这里用 UTC 的年月日时分取回原值。
 * 写了时区的（+08:00、Z）忽略时区部分，同样按写的时间显示；RSS 统一按北京时间理解。
 */
export function normalizeDate(value: unknown): { date: string; timestamp: number } | null {
  if (value instanceof Date && !Number.isNaN(+value)) {
    const d = value
    return {
      date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(
        d.getUTCHours()
      )}:${pad(d.getUTCMinutes())}`,
      timestamp: +d
    }
  }
  if (typeof value === 'string') {
    const m = value
      .trim()
      .match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/)
    if (m) {
      const [y, mo, da, h = '0', mi = '0', s = '0'] = m.slice(1)
      return {
        date: `${y}-${pad(+mo)}-${pad(+da)} ${pad(+h)}:${pad(+mi)}`,
        timestamp: Date.UTC(+y, +mo - 1, +da, +h, +mi, +s)
      }
    }
  }
  return null
}

/** 把 Markdown 粗略转成纯文本，用于摘要和字数统计 */
export function toPlainText(markdown: string, keepCode = false): string {
  let s = markdown
  s = s.replace(/<!--[\s\S]*?-->/g, ' ')
  s = keepCode
    ? s.replace(/^\s*(```|~~~).*$/gm, ' ')
    : s.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1\s*$/gm, ' ')
  if (!keepCode) s = s.replace(/\$\$[\s\S]*?\$\$/g, ' ')
  s = s.replace(/^\s*:::.*$/gm, ' ')
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  s = s.replace(/<[^>]+>/g, ' ')
  s = s.replace(/^\s{0,3}#{1,6}\s+/gm, '')
  s = s.replace(/^\s*>\s?/gm, '')
  s = s.replace(/^\s*([-*+]|\d+\.)\s+/gm, '')
  s = s.replace(/\[\[toc\]\]/gi, ' ')
  s = s.replace(/[*_~`|#]/g, '')
  return s.replace(/\s+/g, ' ').trim()
}

/** 中日韩文字按字算，其他按单词算 */
export function countWords(text: string): number {
  const cjk = text.match(CJK)?.length ?? 0
  const words = text.replace(CJK, ' ').match(/[A-Za-z0-9_À-ɏ'’-]+/g)?.length ?? 0
  return cjk + words
}

function truncate(text: string, max: number) {
  const chars = Array.from(text)
  return chars.length > max ? chars.slice(0, max).join('') + '…' : text
}

/** FNV-1a：同一篇文章总是拿到同一张默认封面，不同文章分布得比较散 */
function hash(s: string) {
  let h = 0x811c9dc5
  for (const ch of s) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h
}

function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean)
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

/**
 * 默认封面列表。优先读 VitePress 当前的配置：开发时改了 blog.config.ts，服务器会重启，
 * 但文章数据的加载代码会被缓存，直接 import 进来的 blog 还是改之前的值。
 */
function defaultCovers(): string[] {
  const live = (globalThis as { VITEPRESS_CONFIG?: { site?: { themeConfig?: { defaultCovers?: unknown } } } })
    .VITEPRESS_CONFIG?.site?.themeConfig?.defaultCovers
  return Array.isArray(live) ? live.map(String) : blog.defaultCovers
}

export function pickDefaultCover(url: string): string {
  const covers = defaultCovers()
  return covers.length ? covers[hash(url) % covers.length] : ''
}

export function transformPosts(raw: ContentData[]): PostData[] {
  const prod = isProduction()
  const posts: PostData[] = []

  for (const item of raw) {
    const fm = item.frontmatter ?? {}
    if (prod && fm.draft === true) continue

    const body = matter(item.src ?? '').content
    const date = normalizeDate(rawField(item.src, 'date')) ?? normalizeDate(fm.date)
    const updated = normalizeDate(rawField(item.src, 'updated')) ?? normalizeDate(fm.updated)
    if (!date) {
      console.warn(`[blog] ${item.url} 没有写 date，暂时排在最后。请在文章开头加上 date: 2026-11-30 10:00:00`)
    }
    const full = toPlainText(body, true)
    const words = countWords(full)
    const more = body.indexOf('<!-- more -->')
    const plain = toPlainText(more > -1 ? body.slice(0, more) : body)
    const excerpt = fm.description
      ? String(fm.description)
      : more > -1
        ? plain
        : truncate(plain, 140)

    posts.push({
      title: String(fm.title ?? item.url.split('/').pop() ?? '未命名'),
      url: item.url,
      date: date?.date ?? '1970-01-01 00:00',
      timestamp: date?.timestamp ?? 0,
      updated: updated?.date,
      tags: toList(fm.tags),
      categories: toList(fm.categories ?? fm.category),
      cover: fm.cover ? String(fm.cover) : pickDefaultCover(item.url),
      hasCover: Boolean(fm.cover),
      excerpt,
      sticky: Number(fm.sticky) || 0,
      words,
      readingTime: Math.max(1, Math.round(words / 300)),
      comments: fm.comments !== false,
      draft: fm.draft === true
    })
  }

  return posts.sort((a, b) => b.timestamp - a.timestamp)
}

/** 列出 posts 目录下所有 .md（相对 docs 目录，用 / 分隔） */
export function listPostFiles(srcDir: string): string[] {
  const dir = path.join(srcDir, 'posts')
  if (!fs.existsSync(dir)) return []
  return (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.md'))
    .map((f) => 'posts/' + f.split(path.sep).join('/'))
}

/** 构建时排除的草稿文件（draft: true） */
export function findDraftFiles(srcDir: string): string[] {
  return listPostFiles(srcDir).filter((file) => {
    const { data } = matter(fs.readFileSync(path.join(srcDir, file), 'utf-8'))
    return data.draft === true
  })
}

/** 会出现在列表里的文章的 front matter（构建时不含草稿） */
export function readPublishedFrontmatter(srcDir: string): Record<string, any>[] {
  const prod = isProduction()
  return listPostFiles(srcDir)
    .map((file) => matter(fs.readFileSync(path.join(srcDir, file), 'utf-8')).data)
    .filter((fm) => !(prod && fm.draft === true))
}

/** 所有用到的标签或分类名，生成 /tags/xxx、/categories/xxx 页面用 */
export function collectTerms(srcDir: string, key: 'tags' | 'categories'): string[] {
  const set = new Set<string>()
  for (const fm of readPublishedFrontmatter(srcDir)) {
    for (const t of toList(key === 'categories' ? (fm.categories ?? fm.category) : fm.tags)) set.add(t)
  }
  return [...set]
}

/** 会出现在列表里的文章数量（构建时不含草稿），分页路由用 */
export function countPublishedPosts(srcDir: string): number {
  const drafts = isProduction() ? new Set(findDraftFiles(srcDir)) : new Set<string>()
  return listPostFiles(srcDir).filter((f) => !drafts.has(f)).length
}
