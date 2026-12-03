/* 占位：数据模块实现。文章全文 ↔ ParsedPost */
import type { ParsedPost, PostMeta } from '../types'

export function emptyMeta(now = new Date()): PostMeta {
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  return { title: '', date, tags: [], categories: [], draft: false, comments: true }
}

/** 拆开一篇文章：front matter → meta + extra，剩下的是正文 */
export function parsePost(text: string): ParsedPost {
  return { meta: emptyMeta(), extra: {}, body: text }
}

/** 拼回一篇文章。没改过的字段尽量保持原来的写法 */
export function serializePost(post: ParsedPost, original?: string): string {
  void original
  return post.body
}
