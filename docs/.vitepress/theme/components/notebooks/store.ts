/*
 * 博主在这个标签页里刚改过的笔记本，和这台设备上还没发布的页（草稿）。
 * 网站要等重新部署（约一分钟）才会更新，这之前页面先按这里的数据显示，站内换页也还在；刷新页面就回到网站上的版本
 * （草稿存在浏览器的 IndexedDB 里，刷新后博主工具会重新读出来）。访客用不到，一直是空的。
 */
import { reactive } from 'vue'
import { withBase } from 'vitepress'
import { versioned, type Notebook, type NotebookPage } from './notebook'

/** 刚新建或改过的笔记本：网址名 → 改完后的数据 */
export const sessionNotebooks = reactive(new Map<string, Notebook>())
/** 刚删掉的笔记本的网址名 */
export const deletedNotebooks = reactive(new Set<string>())
/** 刚发布、网站上还没有的文件：网站上的路径 → 浏览器里的临时地址（blob:） */
export const localFiles = reactive(new Map<string, string>())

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
  updatedAt: number
}

/** `${网址名}/${页 id}` → 草稿 */
export const draftPages = reactive(new Map<string, DraftInfo>())

export const draftKey = (slug: string, pageId: string) => `${slug}/${pageId}`

/** 某本笔记本的草稿 */
export function draftsOf(slug: string): DraftInfo[] {
  return [...draftPages.values()].filter((d) => d.slug === slug)
}

/** 给 InkViewer 的地址（不带网站前缀）：刚发布的用浏览器里的临时地址，其余的带上版本号 */
export function viewerPath(path: string, updated: string): string {
  return localFiles.get(path) ?? versioned(path, updated)
}

/** 给 <img> 的地址 */
export function fileUrl(path: string, updated: string): string {
  return withBase(viewerPath(path, updated))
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
