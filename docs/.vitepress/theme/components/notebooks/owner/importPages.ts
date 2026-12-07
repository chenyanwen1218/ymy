/*
 * 导入 PDF 以后，把读出来的一页页变成笔记本里的新页（草稿），和要存的背景图。
 * 只是算，不存、不连网，不引入 Vue，Node 里的测试也能用。
 * - 每一页起一个新的页 id，纸是 PDF 页面的主色，背景图写成 'local:<名字>'；
 * - PDF 里的页签（跳到第几页）换成跳到对应的新页 id，网址原样留着，认不出来的丢掉；
 * - 内容相同的页名字相同，背景图只存一张。
 */
import type { InkDoc, InkLink } from '../../../ink/types'
import { createPageDoc, normalizeDoc, randomInkId } from '../../../ink/core/doc'
import type { ImportedLink, ImportedPdfPage } from '../../../ink/pdf/import'
import type { PageDraft } from './drafts'

/** 文件太大时不导入（iPad 内存小，读一个很大的 PDF 可能把网页卡死） */
export const PDF_MAX_BYTES = 60 * 1024 * 1024
/** 一次最多导入多少页 */
export const PDF_MAX_PAGES = 200

/** 导入前看一下文件：太大、不像 PDF 时返回给博主看的说明，没问题返回 '' */
export function pdfFileProblem(file: { name: string; size: number; type: string }): string {
  if (file.size > PDF_MAX_BYTES) return `这个 PDF 有 ${Math.round(file.size / 1024 / 1024)} MB，太大了（最多 60 MB）。可以先把它拆成几个小一点的 PDF 再导入。`
  if (!file.size) return '这个文件是空的。'
  if (file.type && file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return '这不是 PDF 文件，选一个 .pdf 的文件吧。'
  return ''
}

/** 背景图的名字 → 'local:<名字>' */
export const backgroundSrc = (key: string) => `local:${key}`

/** PDF 里的一块能点的区域 → 笔记本里的：跳页的换成新页的 id，找不到那一页的丢掉 */
export function mapLinks(links: ImportedLink[], ids: string[]): InkLink[] {
  const out: InkLink[] = []
  for (const l of links) {
    const box = { x: l.x, y: l.y, width: l.width, height: l.height }
    if (typeof l.toIndex === 'number') {
      const page = ids[l.toIndex]
      if (page) out.push({ ...box, page })
    } else if (l.url) {
      out.push({ ...box, url: l.url })
    }
  }
  return out
}

export interface PlannedImport {
  /** 新页的草稿，按 PDF 的顺序，一页接着一页排在 after 后面 */
  drafts: PageDraft[]
  /** 要存的背景图（同一个名字只出现一次） */
  backgrounds: { key: string; page: ImportedPdfPage }[]
}

/**
 * 把读出来的页排成草稿。after：第一页排在哪一页后面（页 id，'' 是最前面）；seqStart：草稿的 seq 从几开始；
 * taken：这本里已经有的页 id，新 id 不和它们重复
 */
export function planImport(
  slug: string,
  pages: ImportedPdfPage[],
  opts: { after: string; seqStart: number; taken: Iterable<string>; now?: number; newId?: () => string }
): PlannedImport {
  const used = new Set(opts.taken)
  const newId = opts.newId ?? (() => randomInkId())
  const ids = pages.map(() => {
    let id = newId()
    while (used.has(id)) id = newId()
    used.add(id)
    return id
  })
  const now = opts.now ?? Date.now()
  const drafts: PageDraft[] = []
  const backgrounds: PlannedImport['backgrounds'] = []
  const seen = new Set<string>()
  pages.forEach((page, i) => {
    const raw: InkDoc = createPageDoc(page.width, page.height, { kind: 'blank', color: page.color, image: backgroundSrc(page.backgroundKey) })
    raw.links = mapLinks(page.links, ids)
    // 再过一遍检查：颜色、背景图名字、能点的区域不对的去掉
    const doc = normalizeDoc(raw)
    if (!seen.has(page.backgroundKey)) {
      seen.add(page.backgroundKey)
      backgrounds.push({ key: page.backgroundKey, page })
    }
    const pageId = ids[i]
    drafts.push({
      key: `${slug}/${pageId}`,
      slug,
      pageId,
      json: JSON.stringify(doc),
      isNew: true,
      after: i === 0 ? opts.after : ids[i - 1],
      seq: opts.seqStart + i,
      base: '',
      createdAt: now,
      updatedAt: now
    })
  })
  return { drafts, backgrounds }
}

/** 文件名里不能用的字：去掉，太长的截掉；什么都不剩时用「手写笔记」 */
export function pdfFileName(title: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = title.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 80)
  return `${clean || '手写笔记'}.pdf`
}
