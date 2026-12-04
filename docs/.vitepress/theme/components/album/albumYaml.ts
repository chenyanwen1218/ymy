/*
 * 相册数据文件（YAML）的读和写。构建时在 Node 里用；浏览器里只有博主改相册时才按需下载（yaml 这个库不小）。
 * 写回去时保留文件开头的注释，字段按固定顺序写，没有说明、日期的照片就不写这两项，方便手动改。
 */
import { parse, stringify } from 'yaml'
import { normalizeAlbum, type Album } from './album'

/** 新建相册时写在文件开头的说明 */
export const DEFAULT_HEADER = `# 一个相册一个文件，文件名就是网址名：这个文件对应网站上的 /album/文件名。
# 在网站上用博主模式新建相册、上传照片、改说明时会自动改写这个文件，也可以手动改。
# title 相册名；description 一句话介绍；date 相册日期（YYYY-MM-DD，相册首页按它从新到旧排）；
# cover 封面照片的 id（不写就用第一张）
# photos 照片，按显示顺序：
#   id 照片编号；src 大图、thumb 缩略图（docs/public 下面的路径）；
#   width、height 大图的宽高（像素，排版用，要和图片一致）；caption 说明、date 拍摄日期，这两项可以不写`

/** 解析一个相册文件。YAML 写错了会抛出错误（message 是 yaml 库的英文说明） */
export function parseAlbumYaml(text: string, slug: string, warn?: (msg: string) => void): Album {
  return normalizeAlbum(parse(text), slug, warn)
}

/** 文件开头连续的注释（含中间的空行），没有就是 '' */
export function leadingComment(text: string): string {
  const m = /^(?:[ \t]*(?:#[^\n]*)?\r?\n)*/.exec(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  return (m?.[0] ?? '').trim()
}

export function albumToYaml(album: Album, header: string = DEFAULT_HEADER): string {
  const data = {
    title: album.title,
    description: album.description,
    date: album.date,
    cover: album.cover,
    photos: album.photos.map((p) => ({
      id: p.id,
      src: p.src,
      thumb: p.thumb,
      width: p.width,
      height: p.height,
      ...(p.caption ? { caption: p.caption } : {}),
      ...(p.date ? { date: p.date } : {})
    }))
  }
  const body = stringify(data, { lineWidth: 0 })
  const head = header.trim()
  return head ? `${head}\n\n${body}` : body
}
