/*
 * 博主在这个标签页里刚改过的笔记本，和这台设备上还没发布的页（草稿）。
 * 网站要等重新部署（约一分钟）才会更新，这之前页面先按这里的数据显示，站内换页也还在；刷新页面就回到网站上的版本
 * （草稿存在浏览器的 IndexedDB 里，刷新后博主工具会重新读出来）。访客用不到，一直是空的。
 * 页的显示顺序怎么排在 pages.ts 里。
 */
import { reactive } from 'vue'
import { withBase } from 'vitepress'
import { versioned, type Notebook } from './notebook'
import type { DraftInfo } from './pages'

export { mergePages, type DraftInfo, type PageView } from './pages'

/** 刚新建或改过的笔记本：网址名 → 改完后的数据 */
export const sessionNotebooks = reactive(new Map<string, Notebook>())
/** 刚删掉的笔记本的网址名 */
export const deletedNotebooks = reactive(new Set<string>())
/** 刚发布、网站上还没有的文件：网站上的路径 → 浏览器里的临时地址（blob:）或仓库里的地址 */
export const localFiles = reactive(new Map<string, string>())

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
