/*
 * 构建时读 docs/data/notebooks 里的笔记本文件（只在 Node 里用）。
 * 写错的文件跳过并打印说明，不让整个网站构建失败；文件名不合格（只能用小写字母、数字和 -）的也跳过。
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseNotebookYaml } from './notebookYaml'
import { SLUG_MAX, SLUG_RE, sortNotebooks, type Notebook } from './notebook'

export function readNotebookFiles(files: string[]): Notebook[] {
  const list: Notebook[] = []
  for (const file of files) {
    const name = path.basename(file)
    const slug = name.replace(/\.yml$/i, '')
    if (!SLUG_RE.test(slug) || slug.length > SLUG_MAX) {
      console.warn(`[手写笔记] 跳过 ${name}：文件名只能用小写字母、数字和 -，例如 js-notes.yml`)
      continue
    }
    try {
      list.push(parseNotebookYaml(fs.readFileSync(file, 'utf8'), slug, (msg) => console.warn(`[手写笔记] ${name}：${msg}`)))
    } catch (e) {
      console.warn(`[手写笔记] 跳过 ${name}：文件格式不对（${(e as Error).message.split('\n')[0]}）`)
    }
  }
  return sortNotebooks(list)
}

/** 读一个文件夹里所有的 .yml */
export function readNotebooksDir(dir: string): Notebook[] {
  if (!fs.existsSync(dir)) return []
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.yml'))
    .sort()
    .map((f) => path.join(dir, f))
  return readNotebookFiles(files)
}
