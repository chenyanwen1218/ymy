/*
 * 发布写好的页：
 * 1. 每一页用 exportInk 导出要提交的文件（JSON、SVG、整页位图、缩略图），再带上这些页里还没上传的图片；
 * 2. 按顺序分批，每批不超过约 8 MB，每批一次提交，同时更新笔记本的数据文件（只写进这一批和之前几批的页，
 *    网站任何时候都不会列出还没上传的页）；
 * 3. 每批提交成功，这几页的草稿就删掉，页面上马上换成发布后的样子（网站还没更新时用浏览器里的文件显示）。
 * 新的页插在它前面那一页的后面；发布到一半出错时，已经发布的不会撤回，剩下的草稿还在，可以再发一次。
 */
import type { InkImageResolver } from '../../../ink/types'
import { inkRepoPath } from '../../../ink/types'
import { exportInk, type InkExport } from '../../../ink/core/export'
import type { FileAddition } from '../../../writer/types'
import { WriterError } from '../../../writer/types'
import { isOwnFile, nowStamp, pageFilePath, pageFiles, today, type Notebook, type NotebookPage } from '../notebook'
import { localFiles } from '../store'
import { deleteDrafts, deleteImages, getImage, listDrafts, listImages, type PageDraft } from './drafts'
import { imagesOf } from './images'
import { hideDraft, parseDraft, publishedPages, sessionDocs } from './state'
import { readLatest, retryOnConflict, save, type Owner } from './actions'

/**
 * 一次提交最多带这么多字节（一页手写导出来一般几百 KB）。GitHub 的提交接口用 base64 传，会多三分之一；
 * 一次提交最多等两分钟，8 MB 在上行只有 1 Mbps 的慢网络下也传得完。页多时分成几次提交。
 */
export const BATCH_BYTES = 8 * 1024 * 1024

export interface PublishProgress {
  phase: 'export' | 'upload'
  /** 导出：第几页（从 1 开始）、一共几页；上传：第几批、一共几批 */
  done: number
  total: number
  /** 上传时这一批有哪几页（页码） */
  pages?: number[]
}

/** 准备发布的一页 */
interface Prepared {
  draft: PageDraft
  n: number
  width: number
  height: number
  out: InkExport
  /** 这一页里第一次用到的待上传图片 */
  images: { src: string; blob: Blob }[]
  bytes: number
}

/** 别的设备也发布过的页：草稿是在旧版本上改的，发布会盖掉那边的新版本 */
export interface StalePage {
  n: number
  updated: string
}

/** 发布前看一眼：这些草稿对应的页，在别的设备上有没有发布过更新的版本 */
export async function findStale(owner: Owner, current: Notebook, drafts: PageDraft[], numbers: Map<string, number>): Promise<StalePage[]> {
  const snap = await readLatest(owner, current.slug, current)
  const latest = new Map(snap.nb.pages.map((p) => [p.id, p]))
  const out: StalePage[] = []
  for (const d of drafts) {
    const page = latest.get(d.pageId)
    if (!d.isNew && d.base && page && page.updated !== d.base) out.push({ n: numbers.get(d.pageId) ?? 0, updated: page.updated })
  }
  return out.sort((a, b) => a.n - b.n)
}

const textBytes = (s: string) => new Blob([s]).size

/** 按顺序分批，每批加起来不超过 BATCH_BYTES（一页就超过的单独一批） */
function planBatches<T extends { bytes: number }>(items: T[]): T[][] {
  const batches: T[][] = []
  let cur: T[] = []
  let bytes = 0
  for (const it of items) {
    if (cur.length && bytes + it.bytes > BATCH_BYTES) {
      batches.push(cur)
      cur = []
      bytes = 0
    }
    cur.push(it)
    bytes += it.bytes
  }
  if (cur.length) batches.push(cur)
  return batches
}

/** 把页插到网站上的页里：插在它前面那一页（order 里排在它前面、已经在网站上的最近一页）的后面 */
function insertPage(pages: NotebookPage[], entry: NotebookPage, order: string[]) {
  const at = order.indexOf(entry.id)
  if (at < 0) {
    pages.push(entry)
    return
  }
  for (let k = at - 1; k >= 0; k--) {
    const j = pages.findIndex((p) => p.id === order[k])
    if (j >= 0) {
      pages.splice(j + 1, 0, entry)
      return
    }
  }
  pages.unshift(entry)
}

/** 网站还没更新时，这个标签页里用浏览器里的文件显示刚发布的页 */
function keepLocal(path: string, blob: Blob) {
  const old = localFiles.get(path)
  if (old) URL.revokeObjectURL(old)
  localFiles.set(path, URL.createObjectURL(blob))
}

export interface PublishResult {
  /** 发布好的页 id */
  published: string[]
  error?: unknown
}

/**
 * 发布这些草稿。order 是现在的显示顺序（页 id），用来算页码和新页插在哪里。
 * 返回发布好的页（总是按顺序的前面几页）；中途出错时 error 是出错的原因。
 */
export async function publishDrafts(
  owner: Owner,
  current: Notebook,
  drafts: PageDraft[],
  order: string[],
  resolveImage: InkImageResolver,
  onProgress: (p: PublishProgress) => void
): Promise<PublishResult> {
  const slug = current.slug
  const sorted = [...drafts].sort((a, b) => order.indexOf(a.pageId) - order.indexOf(b.pageId))
  const published: string[] = []

  // 1. 导出（这一步只在浏览器里算，不连网）
  const prepared: Prepared[] = []
  const seenImages = new Set<string>()
  try {
    for (let i = 0; i < sorted.length; i++) {
      const draft = sorted[i]
      const n = order.indexOf(draft.pageId) + 1
      onProgress({ phase: 'export', done: i + 1, total: sorted.length })
      const doc = parseDraft(draft)
      const out = await exportInk(doc, { resolveImage, title: `${current.title} · 第 ${n} 页` })
      const images: Prepared['images'] = []
      for (const src of imagesOf(doc)) {
        if (seenImages.has(src)) continue
        seenImages.add(src)
        const blob = await getImage(src).catch(() => undefined)
        if (blob) images.push({ src, blob })
      }
      const bytes = textBytes(out.json) + textBytes(out.svg) + out.preview.blob.size + out.thumb.blob.size + images.reduce((s, x) => s + x.blob.size, 0)
      prepared.push({ draft, n, width: Math.round(doc.width), height: Math.round(doc.height), out, images, bytes })
    }
  } catch (e) {
    return { published, error: e instanceof WriterError ? e : new WriterError('unknown', `导出手写页时出错了：${(e as Error)?.message ?? e}`) }
  }

  // 2. 分批提交
  const batches = planBatches(prepared)
  for (let b = 0; b < batches.length; b++) {
    const batch = batches[b]
    onProgress({ phase: 'upload', done: b + 1, total: batches.length, pages: batch.map((x) => x.n) })
    let nb: Notebook
    try {
      nb = await retryOnConflict(async () => {
        const snap = await readLatest(owner, slug, current)
        const nb = snap.nb
        const stamp = nowStamp()
        const additions: FileAddition[] = []
        const deletions: string[] = []
        for (const { draft, width, height, out, images } of batch) {
          const id = draft.pageId
          const entry: NotebookPage = {
            id,
            width,
            height,
            json: pageFilePath(slug, id, 'json'),
            svg: pageFilePath(slug, id, 'svg'),
            preview: pageFilePath(slug, id, 'preview', out.preview.ext),
            thumb: pageFilePath(slug, id, 'thumb', out.thumb.ext),
            updated: stamp
          }
          const i = nb.pages.findIndex((p) => p.id === id)
          if (i >= 0) {
            // 换了图片格式（例如上次在电脑上发布是 .webp，这次在 iPad 上是 .jpg）：旧的那个文件删掉
            const keep = new Set(pageFiles(entry))
            for (const f of pageFiles(nb.pages[i])) if (!keep.has(f) && isOwnFile(slug, f)) deletions.push(inkRepoPath(f))
            nb.pages[i] = entry
          } else {
            insertPage(nb.pages, entry, order)
          }
          additions.push(
            { path: inkRepoPath(entry.json), content: out.json },
            { path: inkRepoPath(entry.svg), content: out.svg },
            { path: inkRepoPath(entry.preview), content: out.preview.blob },
            { path: inkRepoPath(entry.thumb), content: out.thumb.blob },
            ...images.map((im) => ({ path: inkRepoPath(im.src), content: im.blob }))
          )
        }
        nb.updated = today()
        const part = batches.length > 1 ? `（第 ${b + 1} 批，共 ${batches.length} 批）` : ''
        const which = batch.map((x) => x.n).join('、')
        return save(owner, snap, `手写笔记本「${nb.title}」：发布第 ${which} 页${part}`, { additions, deletions })
      })
    } catch (error) {
      return { published, error }
    }

    // 3. 这一批发布好了：删掉草稿，页面上先用浏览器里的文件显示。
    //    上传好的图片也从浏览器里删掉，之后再用到时去网站和仓库里找
    for (const { draft, out } of batch) {
      const entry = nb.pages.find((p) => p.id === draft.pageId)
      if (entry) {
        keepLocal(entry.svg, new Blob([out.svg], { type: 'image/svg+xml' }))
        keepLocal(entry.preview, out.preview.blob)
        keepLocal(entry.thumb, out.thumb.blob)
        sessionDocs.set(entry.json, out.json)
      }
      published.push(draft.pageId)
    }
    await deleteDrafts(batch.map((x) => x.draft.key)).catch(() => {})
    await deleteImages(batch.flatMap((x) => x.images.map((im) => im.src))).catch(() => {})
    for (const x of batch) {
      hideDraft(x.draft.key)
      const entry = nb.pages.find((p) => p.id === x.draft.pageId)
      if (entry) publishedPages.set(x.draft.key, { updated: entry.updated, json: x.out.json })
    }
  }
  onProgress({ phase: 'upload', done: batches.length, total: batches.length })
  return { published }
}

/**
 * 清理浏览器里没有草稿再用到的待上传图片（插进去又删掉的）。刚放进来十分钟内的不动：可能编辑器还没来得及自动保存。
 */
export async function cleanupImages() {
  try {
    const [images, drafts] = await Promise.all([listImages(), listDrafts()])
    const used = new Set<string>()
    for (const d of drafts) {
      try {
        for (const src of imagesOf(parseDraft(d))) used.add(src)
      } catch {
        /* 读不出来的草稿：不管它 */
      }
    }
    const old = Date.now() - 10 * 60 * 1000
    await deleteImages(images.filter((im) => !used.has(im.src) && im.createdAt < old).map((im) => im.src))
  } catch {
    /* 清理不了也不要紧 */
  }
}
