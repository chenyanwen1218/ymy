/* 浏览器端的博客数据接口：配置、文章列表、标签/分类/归档统计、链接生成。 */
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import { data as allPosts } from '../posts.data'
import { termSlug, type PostData, type ThemeConfig } from '../types'

export function useBlogConfig() {
  return useData<ThemeConfig>().theme
}

/** 所有文章，按发布时间从新到旧 */
export const posts: PostData[] = allPosts

/** 首页顺序：置顶的在前（sticky 越大越靠前），其余按时间 */
export const homePosts: PostData[] = [...allPosts].sort(
  (a, b) => b.sticky - a.sticky || b.timestamp - a.timestamp
)

export interface TermCount {
  name: string
  count: number
}

function countTerms(pick: (p: PostData) => string[]): TermCount[] {
  const map = new Map<string, number>()
  for (const p of allPosts) for (const t of pick(p)) map.set(t, (map.get(t) ?? 0) + 1)
  return [...map]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'))
}

/** 标签及文章数，按数量从多到少 */
export const tags: TermCount[] = countTerms((p) => p.tags)
/** 分类及文章数，按数量从多到少 */
export const categories: TermCount[] = countTerms((p) => p.categories)

export function postsByTag(tag: string) {
  return allPosts.filter((p) => p.tags.includes(tag))
}
export function postsByCategory(category: string) {
  return allPosts.filter((p) => p.categories.includes(category))
}

/** 按年分组，年份从新到旧 */
export const yearGroups: { year: string; posts: PostData[] }[] = (() => {
  const groups: { year: string; posts: PostData[] }[] = []
  for (const p of allPosts) {
    const year = p.date.slice(0, 4)
    const last = groups[groups.length - 1]
    if (last?.year === year) last.posts.push(p)
    else groups.push({ year, posts: [p] })
  }
  return groups
})()

/** 按月统计，YYYY-MM，从新到旧 */
export const monthGroups: TermCount[] = (() => {
  const map = new Map<string, number>()
  for (const p of allPosts) {
    const m = p.date.slice(0, 7)
    map.set(m, (map.get(m) ?? 0) + 1)
  }
  return [...map].map(([name, count]) => ({ name, count }))
})()

export const siteStats = {
  posts: allPosts.length,
  tags: tags.length,
  categories: categories.length,
  words: allPosts.reduce((sum, p) => sum + p.words, 0),
  /** 最近一次发布或更新的日期 YYYY-MM-DD */
  lastUpdated: allPosts
    .map((p) => (p.updated && p.updated > p.date ? p.updated : p.date))
    .sort()
    .at(-1)
    ?.slice(0, 10) ?? ''
}

export function findPost(url: string) {
  return allPosts.find((p) => p.url === url)
}

/** 当前页面对应的文章（不是文章页时为 undefined） */
export function useCurrentPost() {
  const { page } = useData()
  return computed(() =>
    findPost('/' + page.value.relativePath.replace(/\.md$/, '').replace(/(^|\/)index$/, '$1'))
  )
}

/** 上一篇（更新的一篇）和下一篇（更早的一篇） */
export function getNeighbors(post: PostData) {
  const i = allPosts.findIndex((p) => p.url === post.url)
  return {
    newer: i > 0 ? allPosts[i - 1] : undefined,
    older: i > -1 && i < allPosts.length - 1 ? allPosts[i + 1] : undefined
  }
}

/** 和某篇文章标签重合最多的几篇 */
export function getRelated(post: PostData, limit = 3) {
  return allPosts
    .filter((p) => p.url !== post.url)
    .map((p) => ({ p, score: p.tags.filter((t) => post.tags.includes(t)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.timestamp - a.p.timestamp)
    .slice(0, limit)
    .map((x) => x.p)
}

/** 站内链接都要经过 withBase，部署在子路径（/仓库名/）时才不会坏 */
export const link = {
  post: (p: PostData) => withBase(p.url),
  /** 某个标签的文章列表页 /tags/<名字> */
  tag: (tag: string) => withBase(`/tags/${encodeURIComponent(termSlug(tag))}`),
  /** 某个分类的文章列表页 /categories/<名字> */
  category: (c: string) => withBase(`/categories/${encodeURIComponent(termSlug(c))}`),
  /** month: YYYY-MM */
  archive: (month: string) => withBase(`/archives#archive-${month}`),
  page: (n: number) => withBase(n <= 1 ? '/' : `/page/${n}`),
  /** public 目录里的图片等资源，外链原样返回 */
  asset: (path: string) => withBase(path),
  /** 配置里写的链接（导航、社交）：以 / 开头的加上 base，外链和 mailto: 原样返回 */
  url: (href: string) => withBase(href)
}

/** 首页分页：第几页、共几页、这一页的文章。第 1 页是 /，第 n 页是 /page/n */
export function useHomePagination() {
  const { params, theme } = useData<ThemeConfig>()
  const perPage = computed(() => Math.max(1, theme.value.postsPerPage || 10))
  const total = computed(() => Math.max(1, Math.ceil(homePosts.length / perPage.value)))
  const current = computed(() => Math.min(total.value, Math.max(1, Number(params.value?.num) || 1)))
  const list = computed(() =>
    homePosts.slice((current.value - 1) * perPage.value, current.value * perPage.value)
  )
  return { current, total, perPage, list }
}

/**
 * 给页面挑一张顶图：从默认封面里按 key（页面路径）固定挑一张，同一个页面每次都是同一张。
 * 归档、标签、分类、友链、关于、AI 手册这些页面用它，一路点下去看到的顶图不一样。
 */
export function coverFor(key: string, covers: string[], fallback: string) {
  if (!covers.length) return fallback
  let h = 0x811c9dc5
  for (const ch of key) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return covers[h % covers.length]
}

/** 856 -> 856，1234 -> 1.2k，12345 -> 12.3k，2000 -> 2k */
export function formatCount(n: number) {
  return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n)
}

export { termSlug }

/** 单个标签页 /tags/<slug> 用：按网址里的名字找文章 */
export function postsByTagSlug(slug: string) {
  return allPosts.filter((p) => p.tags.some((t) => termSlug(t) === slug))
}
/** 单个分类页 /categories/<slug> 用 */
export function postsByCategorySlug(slug: string) {
  return allPosts.filter((p) => p.categories.some((c) => termSlug(c) === slug))
}
