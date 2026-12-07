/*
 * 页的显示顺序：网站上的页 + 这台设备上还没发布的页（草稿）。
 * 不引入 Vue 和 VitePress，Node 里的测试也能用。
 */
import type { NotebookPage } from './notebook'

/** 这台设备上还没发布的一页（只有博主的浏览器里有） */
export interface DraftInfo {
  slug: string
  pageId: string
  /** 新加的一页，网站上还没有 */
  isNew: boolean
  /** 新的一页排在哪一页后面（页 id；'' 是最前面），seq 小的先排 */
  after: string
  seq: number
  width: number
  height: number
  /** 草稿画成的图（blob:），还没画好时是 '' */
  preview: string
  /** 一笔都没有 */
  empty: boolean
  /** 背景图 'local:<名字>'（导入 PDF 的页） */
  background?: string
  updatedAt: number
}

/** 页面列表里的一页：网站上的、或者只在这台设备上的新页，可能带着没发布的修改 */
export interface PageView {
  id: string
  /** 第几页（从 1 开始） */
  n: number
  width: number
  height: number
  /** 网站上的版本；新加还没发布的页是 null */
  page: NotebookPage | null
  /** 这台设备上没发布的修改 */
  draft: DraftInfo | null
}

/**
 * 网站上的页 + 草稿 → 显示顺序。新的页按 seq 依次插到它的 after 后面（after 是 '' 时放在最前面，
 * 找不到 after 时放在最后面）；改过的网站上的页原地标出来。草稿对应的页在别处删掉了时，当作新页放在最后。
 */
export function mergePages(published: NotebookPage[], drafts: DraftInfo[]): PageView[] {
  const byDraft = new Map(drafts.map((d) => [d.pageId, d]))
  const list: { id: string; page: NotebookPage | null }[] = published.map((p) => ({ id: p.id, page: p }))
  const ids = new Set(published.map((p) => p.id))
  const extra = drafts.filter((d) => !ids.has(d.pageId)).sort((a, b) => a.seq - b.seq || a.updatedAt - b.updatedAt)
  for (const d of extra) {
    const item = { id: d.pageId, page: null }
    if (!d.isNew) {
      list.push(item)
      continue
    }
    if (d.after === '') {
      list.unshift(item)
      continue
    }
    const at = list.findIndex((x) => x.id === d.after)
    if (at < 0) list.push(item)
    else list.splice(at + 1, 0, item)
  }
  return list.map((x, i) => {
    const draft = byDraft.get(x.id) ?? null
    return {
      id: x.id,
      n: i + 1,
      width: x.page?.width ?? draft?.width ?? 1000,
      height: x.page?.height ?? draft?.height ?? 1414,
      page: x.page,
      draft
    }
  })
}

/**
 * 一次提交最多带这么多字节（一页手写导出来一般几百 KB）。GitHub 的提交接口用 base64 传，会多三分之一；
 * 一次提交最多等两分钟，8 MB 在上行只有 1 Mbps 的慢网络下也传得完。页多时分成几次提交。
 */
export const BATCH_BYTES = 8 * 1024 * 1024

/** 按顺序分批，每批加起来不超过 limit（一页就超过的单独一批） */
export function planBatches<T extends { bytes: number }>(items: T[], limit = BATCH_BYTES): T[][] {
  const batches: T[][] = []
  let cur: T[] = []
  let bytes = 0
  for (const it of items) {
    if (cur.length && bytes + it.bytes > limit) {
      batches.push(cur)
      cur = []
      bytes = 0
    }
    cur.push(it)
    bytes += it.bytes
  }
  if (cur.length) batches.push(cur)
  return batches
}
