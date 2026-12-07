/*
 * 笔记本数据文件（YAML）的读和写。构建时在 Node 里用；浏览器里只有博主改笔记本时才按需下载（yaml 这个库不小）。
 * 写回去时保留文件开头的注释，字段按固定顺序写，方便手动改。
 */
import { Document, isMap, isSeq, parse, visit } from 'yaml'
import { normalizeNotebook, type Notebook } from './notebook'

/** 新建笔记本时写在文件开头的说明 */
export const DEFAULT_HEADER = `# 一本手写笔记本一个文件，文件名就是网址名：这个文件对应网站上的 /notebooks/文件名。
# 在网站上用博主模式新建笔记本、写页、发布时会自动改写这个文件，也可以手动改。
# title 名字；description 一句话介绍；created 新建日期、updated 最后更新的日期（YYYY-MM-DD，笔记本首页按 updated 从新到旧排）
# cover 封面：color 颜色（#rrggbb），style 花纹（plain 纯色、dots 圆点、stripes 条纹、gingham 格子、sakura 樱花）
# paper 新加的页用的纸：kind（blank 空白、lined 横线、grid 方格、dotted 点阵）和 color 纸的颜色
# size 新加的页的大小（a4-portrait A4 竖版、a4-landscape A4 横版、wide 16:9 宽屏）；example: true 是示例笔记本，可以删掉
# pages 每一页，按显示顺序：id 页的编号；width、height 页面大小；
#   json 能接着改的原始数据、svg 网站上显示的、preview 整页的位图、thumb 缩略图（docs/public 下面的路径）；updated 这一页最后发布的时间；
#   导入 PDF 的页还有：background 背景图的名字（local:...，图只存在导入它的设备上，不发布）；
#   links 页上能点的区域（页签、目录），每块一行：x、y、width、height 位置（页面单位），page 跳到哪一页（页 id）或 url 打开的网址`

/** 解析一个笔记本文件。YAML 写错了会抛出错误（message 是 yaml 库的英文说明） */
export function parseNotebookYaml(text: string, slug: string, warn?: (msg: string) => void): Notebook {
  return normalizeNotebook(parse(text), slug, warn)
}

/** 文件开头连续的注释（含中间的空行），没有就是 '' */
export function leadingComment(text: string): string {
  const m = /^(?:[ \t]*(?:#[^\n]*)?\r?\n)*/.exec(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
  return (m?.[0] ?? '').trim()
}

export function notebookToYaml(nb: Notebook, header: string = DEFAULT_HEADER): string {
  const data = {
    title: nb.title,
    description: nb.description,
    cover: { color: nb.cover.color, style: nb.cover.style },
    paper: { kind: nb.paper.kind, color: nb.paper.color },
    size: nb.size,
    created: nb.created,
    updated: nb.updated,
    ...(nb.example ? { example: true } : {}),
    pages: nb.pages.map((p) => ({
      id: p.id,
      width: p.width,
      height: p.height,
      json: p.json,
      svg: p.svg,
      preview: p.preview,
      thumb: p.thumb,
      updated: p.updated,
      ...(p.background ? { background: p.background } : {}),
      ...(p.links?.length ? { links: p.links.map((l) => ({ x: l.x, y: l.y, width: l.width, height: l.height, ...(l.page ? { page: l.page } : { url: l.url }) })) } : {})
    }))
  }
  const doc = new Document(data)
  // 能点的区域一块写一行（{ x: 1, y: 2, ... }），一页几十块时文件不会太长
  visit(doc, {
    Pair(_, pair) {
      if ((pair.key as { value?: unknown })?.value === 'links' && isSeq(pair.value)) for (const it of pair.value.items) if (isMap(it)) it.flow = true
    }
  })
  const body = doc.toString({ lineWidth: 0 })
  const head = header.trim()
  return head ? `${head}\n\n${body}` : body
}
