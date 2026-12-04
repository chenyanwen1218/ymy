/*
 * 构建时读 docs/data/albums 里的相册文件（只在 Node 里用）。
 * 写错的文件跳过并打印说明，不让整个网站构建失败；文件名不合格（只能用小写字母、数字和 -）的也跳过。
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseAlbumYaml } from './albumYaml'
import { SLUG_MAX, SLUG_RE, sortAlbums, type Album } from './album'

export function readAlbumFiles(files: string[]): Album[] {
  const albums: Album[] = []
  for (const file of files) {
    const name = path.basename(file)
    const slug = name.replace(/\.yml$/i, '')
    if (!SLUG_RE.test(slug) || slug.length > SLUG_MAX) {
      console.warn(`[相册] 跳过 ${name}：文件名只能用小写字母、数字和 -，例如 kyoto-2026.yml`)
      continue
    }
    try {
      albums.push(parseAlbumYaml(fs.readFileSync(file, 'utf8'), slug, (msg) => console.warn(`[相册] ${name}：${msg}`)))
    } catch (e) {
      console.warn(`[相册] 跳过 ${name}：文件格式不对（${(e as Error).message.split('\n')[0]}）`)
    }
  }
  return sortAlbums(albums)
}

/** 读一个文件夹里所有的 .yml */
export function readAlbumsDir(dir: string): Album[] {
  if (!fs.existsSync(dir)) return []
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.yml'))
    .sort()
    .map((f) => path.join(dir, f))
  return readAlbumFiles(files)
}
