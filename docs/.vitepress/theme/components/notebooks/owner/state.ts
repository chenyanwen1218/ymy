/*
 * 博主工具几个组件共用的状态：编辑器开着哪一页、有没有正在提交的事，以及把浏览器里的草稿读出来、画成预览图，
 * 放进 ../store.ts 的 draftPages（笔记本页面按它显示没发布的页）。
 */
import { reactive, ref } from 'vue'
import type { InkDoc, InkImageResolver } from '../../../ink/types'
import { inkRepoPath } from '../../../ink/types'
import { createDoc, normalizeDoc, randomInkId } from '../../../ink/core/doc'
import { renderRaster } from '../../../ink/core/export'
import type { useOwner } from '../../../composables/useOwner'
import { draftKey, draftPages, localFiles, type PageView } from '../store'
import { versioned, type Notebook } from '../notebook'
import { deleteDrafts, listDrafts, putDraft, putDrafts, type PageDraft } from './drafts'
import { hasBackground } from '../../../ink/pdf/backgrounds'

/** 要在编辑器里打开的页；null 是编辑器关着 */
export const editorRequest = ref<{ slug: string; pageId: string } | null>(null)

export function openEditor(slug: string, pageId: string) {
  editorRequest.value = { slug, pageId }
}

/** 要打开发布弹窗的笔记本（网址名）；null 是关着。笔记本页面上和编辑器里的「发布」都打开它 */
export const publishRequest = ref<string | null>(null)

/** 正在提交（删页、调顺序、发布……）：这期间别的按钮先不能点，免得两件事交错 */
export const busy = ref(false)

/** 这个标签页里刚发布的页的 JSON（网站还没更新时，再打开编辑器用它）：网站上的地址 → JSON 文字 */
export const sessionDocs = new Map<string, string>()

/**
 * 刚发布好的页：`<网址名>/<页 id>` → 发布时间和发布的 JSON。
 * 编辑器开着这一页时看着它：之后再改，就是在这个新版本上改（发布时不会误以为别的设备也改过）。
 */
export const publishedPages = reactive(new Map<string, { updated: string; json: string }>())

/** 一页规整成固定的写法（键的顺序固定），用来比较两份是不是一样 */
export function canonical(doc: InkDoc): string {
  return JSON.stringify(normalizeDoc(JSON.parse(JSON.stringify(doc))))
}

/** 浏览器里的草稿画成的预览图（blob: 地址），换掉时收回旧的 */
const previewUrls = new Map<string, string>()

export function parseDraft(d: Pick<PageDraft, 'json'>): InkDoc {
  return normalizeDoc(JSON.parse(d.json))
}

/** 把一份草稿的概况放进 draftPages（预览图沿用旧的，直到新的画好） */
export function showDraft(d: PageDraft, doc?: InkDoc) {
  const parsed = doc ?? safeParse(d)
  const prev = draftPages.get(d.key)
  draftPages.set(d.key, {
    slug: d.slug,
    pageId: d.pageId,
    isNew: d.isNew,
    after: d.after,
    seq: d.seq,
    width: parsed?.width ?? prev?.width ?? 1000,
    height: parsed?.height ?? prev?.height ?? 1414,
    preview: prev?.preview ?? '',
    empty: parsed ? parsed.items.length === 0 : false,
    updatedAt: d.updatedAt,
    ...(parsed?.paper.image ? { background: parsed.paper.image } : prev?.background ? { background: prev.background } : {})
  })
}

function safeParse(d: PageDraft): InkDoc | null {
  try {
    return parseDraft(d)
  } catch {
    return null
  }
}

export function hideDraft(key: string) {
  draftPages.delete(key)
  const url = previewUrls.get(key)
  if (url) URL.revokeObjectURL(url)
  previewUrls.delete(key)
}

let queue: Promise<void> = Promise.resolve()

/** 排队把草稿画成预览图（一张一张画，不卡住页面） */
export function renderPreview(d: PageDraft, resolveImage: InkImageResolver) {
  queue = queue
    .then(async () => {
      const doc = safeParse(d)
      if (!doc || !draftPages.has(d.key)) return
      // 草稿的预览图只在博主自己的浏览器里显示，带上背景图（导入的 PDF 页面），看得出是哪一页
      const raster = await renderRaster(doc, { width: Math.min(1200, doc.width), resolveImage, withBackground: true })
      const info = draftPages.get(d.key)
      // 画的时候又改过（或者已经发布、放弃了）：这张用不上了
      if (!info || info.updatedAt !== d.updatedAt) return
      const url = URL.createObjectURL(raster.blob)
      const old = previewUrls.get(d.key)
      if (old) URL.revokeObjectURL(old)
      previewUrls.set(d.key, url)
      draftPages.set(d.key, { ...info, preview: url })
    })
    .catch((e) => console.warn('[手写笔记] 草稿预览图没画出来', (e as Error)?.message))
}

/** 从浏览器里读出草稿放进 draftPages。给了 resolveImage 就顺便画预览图（笔记本页面上要，首页只要数量） */
export async function loadDrafts(slug?: string, resolveImage?: InkImageResolver): Promise<PageDraft[]> {
  const list = await listDrafts(slug)
  const keys = new Set(list.map((d) => d.key))
  for (const [k, info] of [...draftPages]) if ((!slug || info.slug === slug) && !keys.has(k)) hideDraft(k)
  for (const d of list) {
    const had = draftPages.get(d.key)
    showDraft(d)
    if (resolveImage && (!had?.preview || had.updatedAt !== d.updatedAt)) renderPreview(d, resolveImage)
  }
  return list
}

/** 新加的页的 seq 从几开始（比这本里现有的草稿都大） */
export function draftSeqStart(slug: string): number {
  const seqs = [...draftPages.values()].filter((d) => d.slug === slug).map((d) => d.seq)
  return seqs.length ? Math.max(...seqs) + 1 : 0
}

/** 加一页：用笔记本的纸和大小，排在 after 后面（'' 是最前面）。返回新页的 id */
export async function addPage(nb: Notebook, after: string, resolveImage: InkImageResolver): Promise<string> {
  const pageId = randomInkId()
  const now = Date.now()
  const doc = createDoc(nb.size, nb.paper)
  const draft: PageDraft = {
    key: draftKey(nb.slug, pageId),
    slug: nb.slug,
    pageId,
    json: JSON.stringify(doc),
    isNew: true,
    after,
    seq: draftSeqStart(nb.slug),
    base: '',
    createdAt: now,
    updatedAt: now
  }
  await putDraft(draft)
  showDraft(draft, doc)
  renderPreview(draft, resolveImage)
  return pageId
}

/**
 * 页的顺序变了（调顺序、删页）以后，把还没发布的新页重新挂到它前面那一页后面，
 * 这样不管网站上的页怎么动，新页都待在现在看到的位置。order 是想要的显示顺序（页 id）。
 */
export async function reanchorDrafts(slug: string, order: string[], published: Set<string>) {
  const list = await listDrafts(slug)
  const changed: PageDraft[] = []
  for (const d of list) {
    if (published.has(d.pageId)) continue
    const i = order.indexOf(d.pageId)
    if (i < 0) continue
    const after = i > 0 ? order[i - 1] : ''
    if (d.after !== after || d.seq !== i || !d.isNew) changed.push({ ...d, after, seq: i, isNew: true })
  }
  await putDrafts(changed)
  for (const d of changed) showDraft(d)
}

/** 丢掉几页的草稿 */
export async function discardDrafts(keys: string[]) {
  await deleteDrafts(keys)
  for (const k of keys) hideDraft(k)
}

/* ---------- 背景图（导入的 PDF 页面）在不在这台设备上 ---------- */

/** 'local:<名字>' → 这台设备上有没有这张图（还没查过的不在里面） */
export const backgroundHere = reactive(new Map<string, boolean>())

/** 一页的背景图：有草稿看草稿的，没有看网站上的 */
export function backgroundOf(p: PageView): string {
  return p.draft ? (p.draft.background ?? '') : (p.page?.background ?? '')
}

/** 查一下这些背景图在不在这台设备上，结果放进 backgroundHere */
export async function checkBackgrounds(srcs: string[]) {
  for (const src of new Set(srcs.filter(Boolean))) {
    try {
      backgroundHere.set(src, await hasBackground(src))
    } catch {
      /* 查不了：先不显示提示 */
    }
  }
}

/** 当前显示顺序里的页 id */
export const orderOf = (pages: PageView[]) => pages.map((p) => p.id)

/* ---------- 网站上还没有的页：文件先从仓库里读 ---------- */

/** 网站构建时每本里每一页的发布时间（这些页的文件网站上已经有了）：网址名 → 页 id → updated */
const deployed = new Map<string, Map<string, string>>()

export function rememberDeployed(nb: Notebook | null) {
  if (nb && !deployed.has(nb.slug)) deployed.set(nb.slug, new Map(nb.pages.map((p) => [p.id, p.updated])))
}

/**
 * 别的设备刚发布的页、刷新页面之前刚发布的页，网站要等重新部署才有它们的文件。
 * 这些页的位图从仓库直接读（rawUrl），SVG 读成文字再显示，网站更新之前也看得到。
 */
export async function showRepoFiles(owner: ReturnType<typeof useOwner>, nb: Notebook) {
  const known = deployed.get(nb.slug)
  if (!known) return
  const fresh = nb.pages.filter((p) => known.get(p.id) !== p.updated && !(localFiles.has(p.svg) && localFiles.has(p.preview) && localFiles.has(p.thumb)))
  if (!fresh.length) return
  let backend: Awaited<ReturnType<typeof owner.backend>>
  try {
    backend = await owner.backend()
  } catch {
    return
  }
  for (const p of fresh) {
    for (const path of [p.preview, p.thumb]) {
      if (localFiles.has(path)) continue
      const url = backend.rawUrl(inkRepoPath(path))
      // 仓库的 raw 地址会被缓存几分钟，带上发布时间才是最新的
      if (url) localFiles.set(path, url.startsWith('data:') ? url : versioned(url, p.updated))
    }
    if (!localFiles.has(p.svg)) {
      try {
        const file = await backend.readFile(inkRepoPath(p.svg))
        if (file && !localFiles.has(p.svg)) localFiles.set(p.svg, URL.createObjectURL(new Blob([file.text], { type: 'image/svg+xml' })))
      } catch {
        /* 读不到 SVG：InkViewer 会先显示位图 */
      }
    }
  }
}
