import { createContentLoader } from 'vitepress'
import matter from 'gray-matter'
import type { HandbookItem } from './types'
import { countWords, toPlainText } from '../utils/posts'

declare const data: HandbookItem[]
export { data }

/** 「AI 手册」栏目的文章元数据（不含正文），按原仓库目录的顺序排列 */
export default createContentLoader('handbook/**/*.md', {
  includeSrc: true,
  transform(raw): HandbookItem[] {
    return raw
      .filter((item) => item.frontmatter?.handbook && item.frontmatter?.source)
      .map((item) => {
        const fm = item.frontmatter
        const words = countWords(toPlainText(matter(item.src ?? '').content, true))
        return {
          title: String(fm.title ?? ''),
          url: item.url,
          part: String(fm.handbook.part ?? ''),
          chapter: String(fm.handbook.chapter ?? ''),
          order: Number(fm.handbook.order) || 0,
          words,
          readingTime: Math.max(1, Math.round(words / 300)),
          source: {
            name: String(fm.source.name ?? ''),
            url: String(fm.source.url ?? ''),
            license: String(fm.source.license ?? ''),
            changes: Array.isArray(fm.source.changes) ? fm.source.changes.map(String) : []
          }
        }
      })
      .sort((a, b) => a.order - b.order)
  }
})
