/* 「AI 手册」栏目的数据：文章列表、按分组和章节整理好的目录、当前文章、上一篇下一篇 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import { data as items } from '../handbook.data'
import type { HandbookItem } from '../types'

export const handbookItems: HandbookItem[] = items

export interface HandbookChapter {
  name: string
  items: HandbookItem[]
}
export interface HandbookPart {
  name: string
  chapters: HandbookChapter[]
  count: number
}

/** 按分组 → 章节整理，顺序和原仓库目录一致 */
export const handbookParts: HandbookPart[] = (() => {
  const parts: HandbookPart[] = []
  for (const item of items) {
    let part = parts.at(-1)
    if (part?.name !== item.part) parts.push((part = { name: item.part, chapters: [], count: 0 }))
    let chapter = part.chapters.at(-1)
    if (chapter?.name !== item.chapter) part.chapters.push((chapter = { name: item.chapter, items: [] }))
    chapter.items.push(item)
    part.count++
  }
  return parts
})()

export const handbookStats = {
  count: items.length,
  words: items.reduce((sum, i) => sum + i.words, 0)
}

/** 当前页面对应的手册文章（不是手册文章时为 undefined） */
export function useCurrentHandbookItem() {
  const { page } = useData()
  return computed(() => {
    const url = '/' + page.value.relativePath.replace(/\.md$/, '').replace(/(^|\/)index$/, '$1')
    return items.find((i) => i.url === url)
  })
}

/** 手册里的上一篇和下一篇（按目录顺序） */
export function getHandbookNeighbors(item: HandbookItem) {
  const i = items.findIndex((x) => x.url === item.url)
  return { prev: i > 0 ? items[i - 1] : undefined, next: i > -1 ? items[i + 1] : undefined }
}

/** 和当前文章同一章节的文章 */
export function getHandbookChapter(item: HandbookItem): HandbookChapter | undefined {
  return handbookParts.find((p) => p.name === item.part)?.chapters.find((c) => c.items.includes(item))
}

/** 许可协议的说明页 */
export function licenseUrl(license: string) {
  return license === 'Apache-2.0' ? 'https://www.apache.org/licenses/LICENSE-2.0' : ''
}
