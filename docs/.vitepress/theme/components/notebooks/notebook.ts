/*
 * 手写笔记本的数据格式和路径约定。构建时读数据（Node）和博主在网页上写、发布（浏览器）都用这里的规则，
 * 所以这个文件不要引入 Vue 或 Node 的模块。
 *
 * 每本笔记本一个文件 docs/data/notebooks/<网址名>.yml，每一页的文件放在 docs/public/ink/notebooks/<网址名>/ 里：
 * <页 id>.json 能接着改的原始数据，<页 id>.svg 网站上显示的，<页 id>.webp 整页的位图，<页 id>-thumb.webp 缩略图。
 * iPad 上的 Safari 存不了 WebP，位图是 .jpg；文件地址都写在 YAML 里，以那里为准。
 */
import { INK_NOTEBOOKS, PAGE_SIZES, isLocalBackground, type InkLink, type PageSizeKind, type Paper, type PaperKind } from '../../ink/types'
import { normalizeDoc } from '../../ink/core/doc'

/** 封面花纹：纯色、圆点、条纹、格子、樱花 */
export type CoverStyle = 'plain' | 'dots' | 'stripes' | 'gingham' | 'sakura'

export interface NotebookCover {
  /** '#rrggbb' */
  color: string
  style: CoverStyle
}

export interface NotebookPage {
  /** 页的编号：小写字母和数字，同一本里不重复，也用作文件名 */
  id: string
  /** 页面大小（页面单位），排版时先占好位置 */
  width: number
  height: number
  /** 文件地址，不含网站前缀，例如 /ink/notebooks/js/k3j9x2ab.svg */
  json: string
  svg: string
  preview: string
  thumb: string
  /** 这一页最后发布的时间 'YYYY-MM-DD HH:mm:ss'（本地时间） */
  updated: string
  /**
   * 页面上能点的区域（导入的 PDF 里的页签、目录），和 InkDoc.links 一样；page 是这本里另一页的 id。
   * 写进 YAML，访客不用下载每一页的 JSON 就能点着跳页
   */
  links?: InkLink[]
  /**
   * 这一页的背景图 'local:<名字>'（导入 PDF 时的那一页）。图本身只在导入它的设备上，不发布；
   * 这里只记个名字，博主的设备据此知道哪些页有背景、删页时哪些背景图还有人用
   */
  background?: string
}

export interface Notebook {
  /** 网址名，就是文件名：/notebooks/<slug> */
  slug: string
  title: string
  description: string
  cover: NotebookCover
  /** 新加的页用的纸 */
  paper: Paper
  /** 新加的页的大小 */
  size: PageSizeKind
  /** 新建的日期、最后更新的日期 YYYY-MM-DD */
  created: string
  updated: string
  /** 示例笔记本：博主可以删掉 */
  example: boolean
  pages: NotebookPage[]
}

/** 笔记本首页一个封面要用的信息。构建时生成，每个页面都会带上，所以只放这几项 */
export interface NotebookSummary {
  slug: string
  title: string
  description: string
  cover: NotebookCover
  size: PageSizeKind
  count: number
  created: string
  updated: string
  example: boolean
}

/** notebooks.data.ts 产出的数据 */
export interface NotebookIndexData {
  notebooks: NotebookSummary[]
}

/** 笔记本数据文件放在仓库的哪个文件夹 */
export const NOTEBOOK_DATA_DIR = 'docs/data/notebooks'

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const SLUG_MAX = 60
export const PAGE_ID_RE = /^[a-z0-9]{1,40}$/
export const TITLE_MAX = 40
export const DESCRIPTION_MAX = 200

export const COVER_STYLES: { value: CoverStyle; label: string }[] = [
  { value: 'plain', label: '纯色' },
  { value: 'dots', label: '圆点' },
  { value: 'stripes', label: '条纹' },
  { value: 'gingham', label: '格子' },
  { value: 'sakura', label: '樱花' }
]

/** 封面颜色（暖一点、软一点的颜色，和网站的樱花粉放在一起好看） */
export const COVER_COLORS: { value: string; label: string }[] = [
  { value: '#f4b6c8', label: '樱花粉' },
  { value: '#f7c5a8', label: '蜜桃' },
  { value: '#f3dc9b', label: '奶油黄' },
  { value: '#bcd9ad', label: '抹茶' },
  { value: '#a9d9cf', label: '薄荷' },
  { value: '#b4cdee', label: '晴空' },
  { value: '#cdbbe9', label: '薰衣草' },
  { value: '#c9668a', label: '莓果' },
  { value: '#a8847a', label: '可可' },
  { value: '#56567e', label: '夜空' }
]

export const PAPER_KINDS: { value: PaperKind; label: string }[] = [
  { value: 'blank', label: '空白' },
  { value: 'lined', label: '横线' },
  { value: 'grid', label: '方格' },
  { value: 'dotted', label: '点阵' },
  { value: 'cornell', label: '康奈尔笔记' }
]

export const PAPER_COLORS: { value: string; label: string }[] = [
  { value: '#ffffff', label: '白' },
  { value: '#fdf6e6', label: '米黄' },
  { value: '#fff0f4', label: '淡粉' },
  { value: '#f0f7ee', label: '浅绿' },
  { value: '#eef4fc', label: '浅蓝' }
]

export const PAGE_SIZE_OPTIONS: { value: PageSizeKind; label: string }[] = [
  { value: 'a4-portrait', label: 'A4 竖版' },
  { value: 'a4-landscape', label: 'A4 横版' },
  { value: 'wide', label: '16:9 宽屏' }
]

export const DEFAULT_COVER: NotebookCover = { color: '#f4b6c8', style: 'dots' }
export const DEFAULT_NOTEBOOK_PAPER: Paper = { kind: 'lined', color: '#ffffff' }
export const DEFAULT_SIZE: PageSizeKind = 'a4-portrait'

export function notebookDataPath(slug: string) {
  return `${NOTEBOOK_DATA_DIR}/${slug}.yml`
}

/** 一页的文件在网站上的地址，例如 /ink/notebooks/js/k3j9x2ab.svg、/ink/notebooks/js/k3j9x2ab-thumb.webp */
export function pageFilePath(slug: string, id: string, kind: 'json' | 'svg' | 'preview' | 'thumb', ext = 'webp') {
  const base = `${INK_NOTEBOOKS}/${slug}/${id}`
  if (kind === 'json') return `${base}.json`
  if (kind === 'svg') return `${base}.svg`
  return kind === 'thumb' ? `${base}-thumb.${ext}` : `${base}.${ext}`
}

/** 这个文件是不是放在这本笔记本自己的文件夹里（删页、删笔记本时只删这里面的文件） */
export function isOwnFile(slug: string, path: string) {
  return path.startsWith(`${INK_NOTEBOOKS}/${slug}/`) && !path.includes('..')
}

/** 这一页的四个文件 */
export function pageFiles(p: NotebookPage): string[] {
  return [...new Set([p.json, p.svg, p.preview, p.thumb])]
}

/**
 * 加上版本号的地址：同一页重新发布后文件名不变，浏览器和 GitHub Pages 会缓存旧的（最多 10 分钟），
 * 地址后面带上发布时间，新版本马上就能看到。
 */
export function versioned(path: string, updated: string) {
  const v = updated.replace(/\D/g, '')
  return v && !path.startsWith('blob:') ? `${path}?v=${v}` : path
}

export function summarize(nb: Notebook): NotebookSummary {
  return {
    slug: nb.slug,
    title: nb.title,
    description: nb.description,
    cover: nb.cover,
    size: nb.size,
    count: nb.pages.length,
    created: nb.created,
    updated: nb.updated,
    example: nb.example
  }
}

/** 最近更新的在前；同一天的按网址名排，每次构建顺序都一样 */
export function sortNotebooks<T extends { updated: string; created: string; slug: string }>(list: T[]): T[] {
  const key = (n: T) => n.updated || n.created
  return [...list].sort((a, b) => (key(a) === key(b) ? (a.slug < b.slug ? -1 : 1) : key(a) < key(b) ? 1 : -1))
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 今天的日期 YYYY-MM-DD（本地时间） */
export function today(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** 现在的时间 YYYY-MM-DD HH:mm:ss（本地时间） */
export function nowStamp(now = new Date()) {
  return `${today(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
}

/** 各种写法的日期 → YYYY-MM-DD；认不出来返回 '' */
export function normalizeDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`
  }
  const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(String(value ?? '').trim())
  if (!m) return ''
  const [y, mo, d] = [+m[1], +m[2], +m[3]]
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return ''
  return `${y}-${pad(mo)}-${pad(d)}`
}

/** 日期加时间 → YYYY-MM-DD HH:mm:ss；只有日期时补 00:00:00；认不出来返回 '' */
export function normalizeStamp(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const v = value
    return `${normalizeDate(v)} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`
  }
  const s = String(value ?? '').trim()
  const date = normalizeDate(s)
  if (!date) return ''
  const t = /[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(s)
  return t ? `${date} ${pad(+t[1])}:${t[2]}:${t[3] ?? '00'}` : `${date} 00:00:00`
}

/**
 * 页面上显示的日期，例如 2026 年 12 月 7 日。
 * 总是写年份：不和「现在」比，构建时生成的网页和浏览器里显示的才会一样（跨年以后也不会对不上）
 */
export function showDate(value: string) {
  const d = normalizeDate(value)
  if (!d) return ''
  const [y, m, day] = d.split('-')
  return `${y} 年 ${+m} 月 ${+day} 日`
}

function text(value: unknown, max: number): string {
  if (value === null || value === undefined) return ''
  return String(value).trim().slice(0, max)
}

const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

/** 文件地址只认网站里的路径（以 / 开头），别的（例如 javascript:）一律不要 */
function safePath(value: unknown): string {
  const s = text(value, 500)
  return /^\/(?!\/)[^\s"'<>\\]*$/.test(s) && !s.includes('..') ? s : ''
}

/**
 * 页面上能点的区域：借 normalizeDoc 的检查（位置、网址只认 http/https、最多 300 块），
 * 再把数字留 1 位小数，YAML 短一些
 */
export function cleanPageLinks(raw: unknown, width: number, height: number): InkLink[] {
  if (!Array.isArray(raw) || !raw.length) return []
  let links: InkLink[] = []
  try {
    links = normalizeDoc({ version: 1, width, height, paper: {}, items: [], links: raw }).links ?? []
  } catch {
    return []
  }
  const r = (v: number) => Math.round(v * 10) / 10
  return links
    .filter((l) => !l.page || PAGE_ID_RE.test(l.page))
    .map((l) => ({ x: r(l.x), y: r(l.y), width: Math.max(0.1, r(l.width)), height: Math.max(0.1, r(l.height)), ...(l.page ? { page: l.page } : { url: l.url }) }))
}

function positive(value: unknown): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 && n <= 10000 ? n : 0
}

/**
 * YAML 读出来的内容 → 规整的笔记本数据。缺的字段补上默认值，不合格的页跳过。
 * warn 收到的是给人看的说明（构建时打印出来）。
 */
export function normalizeNotebook(raw: unknown, slug: string, warn: (msg: string) => void = () => {}): Notebook {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
  const cover = (o.cover && typeof o.cover === 'object' ? o.cover : {}) as Record<string, unknown>
  const paper = (o.paper && typeof o.paper === 'object' ? o.paper : {}) as Record<string, unknown>
  const style = COVER_STYLES.some((s) => s.value === cover.style) ? (cover.style as CoverStyle) : DEFAULT_COVER.style
  const paperKind = PAPER_KINDS.some((k) => k.value === paper.kind) ? (paper.kind as PaperKind) : DEFAULT_NOTEBOOK_PAPER.kind
  const size = (Object.keys(PAGE_SIZES) as PageSizeKind[]).includes(o.size as PageSizeKind) ? (o.size as PageSizeKind) : DEFAULT_SIZE

  const pages: NotebookPage[] = []
  const seen = new Set<string>()
  const list = Array.isArray(o.pages) ? o.pages : []
  list.forEach((item, i) => {
    const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const id = text(p.id, 40)
    const svg = safePath(p.svg)
    if (!PAGE_ID_RE.test(id) || !svg) {
      warn(`第 ${i + 1} 页缺少 id 或 svg（id 只能用小写字母和数字，svg 要以 / 开头），跳过了`)
      return
    }
    if (seen.has(id)) {
      warn(`页 id「${id}」重复了，只保留第一个`)
      return
    }
    seen.add(id)
    const width = positive(p.width)
    const height = positive(p.height)
    if (!width || !height) warn(`第 ${i + 1} 页没写 width、height，按 A4 竖版处理`)
    const preview = safePath(p.preview)
    const page: NotebookPage = {
      id,
      width: width || PAGE_SIZES['a4-portrait'].width,
      height: height || PAGE_SIZES['a4-portrait'].height,
      json: safePath(p.json),
      svg,
      preview: preview || svg,
      thumb: safePath(p.thumb) || preview || svg,
      updated: normalizeStamp(p.updated)
    }
    const links = cleanPageLinks(p.links, page.width, page.height)
    if (links.length) page.links = links
    if (isLocalBackground(p.background)) page.background = p.background
    pages.push(page)
  })

  const created = normalizeDate(o.created)
  return {
    slug,
    title: text(o.title, 100) || slug,
    description: text(o.description, 1000),
    cover: { color: isColor(cover.color) ? cover.color.toLowerCase() : DEFAULT_COVER.color, style },
    paper: { kind: paperKind, color: isColor(paper.color) ? paper.color.toLowerCase() : DEFAULT_NOTEBOOK_PAPER.color },
    size,
    created,
    updated: normalizeDate(o.updated) || created,
    example: o.example === true,
    pages
  }
}
