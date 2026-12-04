/*
 * 心愿清单共用的类型和小工具。网页和读数据的 wishes.data.ts（Node 端）都用它，
 * 所以这里不引入 Vue、VitePress 和 yaml：访客打开页面时只下载这一小部分。
 */

/** 分类：想去的地方、想做的事、想要的东西 */
export type WishCategory = 'place' | 'do' | 'buy'

/** 一个心愿，字段的意思见 docs/data/wishes.yml 开头的说明 */
export interface Wish {
  id: string
  title: string
  category: WishCategory
  note?: string
  /** 许下心愿的日期 YYYY-MM-DD */
  createdAt: string
  done: boolean
  /** 做到的日期 YYYY-MM-DD */
  doneAt?: string
  /** 做到之后想说的一句话 */
  doneNote?: string
  /** 站内地址（/posts/xxx）或者完整网址 */
  link?: string
}

/** 数据文件在仓库里的路径 */
export const WISHES_PATH = 'docs/data/wishes.yml'

export const CATEGORIES: { key: WishCategory; label: string; icon: string }[] = [
  { key: 'place', label: '想去的地方', icon: 'plane' },
  { key: 'do', label: '想做的事', icon: 'sparkles' },
  { key: 'buy', label: '想要的东西', icon: 'shopping-bag' }
]

export function categoryOf(key: string) {
  return CATEGORIES.find((c) => c.key === key) ?? CATEGORIES[1]
}

export function isCategory(value: unknown): value is WishCategory {
  return CATEGORIES.some((c) => c.key === value)
}

/** 显示的顺序：新许下的在前；同一天许下的，文件里靠后的（后加的）在前 */
export function sortWishes(list: Wish[]): Wish[] {
  return list
    .map((wish, index) => ({ wish, index }))
    .sort((a, b) => (a.wish.createdAt < b.wish.createdAt ? 1 : a.wish.createdAt > b.wish.createdAt ? -1 : b.index - a.index))
    .map((x) => x.wish)
}

export function progressOf(list: Wish[]) {
  const done = list.filter((w) => w.done).length
  return { done, total: list.length, percent: list.length ? Math.round((done / list.length) * 100) : 0 }
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 今天的日期（这台设备上的时间）YYYY-MM-DD */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** 链接只认站内地址（以 / 开头）和 http(s) 网址，其他写法（例如 javascript:）不显示成链接 */
export function linkKind(link?: string): 'site' | 'web' | null {
  if (!link) return null
  if (/^\/(?!\/)/.test(link)) return 'site'
  if (/^https?:\/\/[^\s]+$/i.test(link)) return 'web'
  return null
}

/** 两个心愿的内容是否一样（只比较认识的字段） */
export function sameWish(a: Wish, b: Wish) {
  const keys: (keyof Wish)[] = ['id', 'title', 'category', 'note', 'createdAt', 'done', 'doneAt', 'doneNote', 'link']
  return keys.every((k) => (a[k] ?? '') === (b[k] ?? ''))
}
