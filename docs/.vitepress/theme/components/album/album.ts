/*
 * 相册的数据格式和路径约定。构建时读数据（Node）和博主在网页上上传、编辑（浏览器）都用这里的规则，
 * 所以这个文件不要引入 Vue 或 Node 的模块。
 *
 * 每个相册一个文件 docs/data/albums/<网址名>.yml，照片放在 docs/public/img/albums/<网址名>/ 里：
 * <照片 id>.webp 是大图（长边 2048），<照片 id>-thumb.webp 是缩略图（长边 640 左右）。
 * 浏览器不支持编码 WebP 时（例如 iPhone 的 Safari）是 .jpg，文件地址都写在 YAML 里，以那里为准。
 */

export interface AlbumPhoto {
  /** 照片编号：小写字母、数字和 -，同一个相册里不重复，也用作文件名 */
  id: string
  /** 大图地址，不含网站前缀，例如 /img/albums/trip/abc.webp */
  src: string
  /** 缩略图地址 */
  thumb: string
  /** 大图的宽高（像素），排版和看大图都要用 */
  width: number
  height: number
  /** 照片说明，可以没有 */
  caption?: string
  /** 拍摄日期 YYYY-MM-DD，可以没有 */
  date?: string
}

export interface Album {
  /** 网址名，就是文件名：/album/<slug> */
  slug: string
  title: string
  description: string
  /** 相册日期 YYYY-MM-DD，相册首页按它从新到旧排 */
  date: string
  /** 封面照片的 id；为空或找不到时用第一张 */
  cover: string
  photos: AlbumPhoto[]
}

/** 相册首页的一张卡片要用的信息。构建时生成，每个页面都会带上，所以只放这几项 */
export interface AlbumSummary {
  slug: string
  title: string
  description: string
  date: string
  count: number
  cover: { thumb: string; width: number; height: number } | null
}

/** 侧栏「相册」卡片里的一张照片 */
export interface LatestPhoto {
  slug: string
  /** 所在相册的名字 */
  album: string
  id: string
  thumb: string
  caption?: string
}

/** albums.data.ts 产出的数据 */
export interface AlbumIndexData {
  albums: AlbumSummary[]
  latest: LatestPhoto[]
}

/** 相册数据文件放在仓库的哪个文件夹 */
export const ALBUM_DATA_DIR = 'docs/data/albums'
/** 照片在网站上的路径前缀（对应仓库里的 docs/public/img/albums） */
export const ALBUM_IMAGE_PUBLIC = '/img/albums'

/** 网址名：小写字母、数字，中间可以用 - 连起来 */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const SLUG_MAX = 60
export const PHOTO_ID_RE = /^[a-z0-9][a-z0-9-]*$/
export const TITLE_MAX = 40
export const DESCRIPTION_MAX = 200
export const CAPTION_MAX = 200

export function albumDataPath(slug: string) {
  return `${ALBUM_DATA_DIR}/${slug}.yml`
}

/** 照片文件在网站上的路径，例如 /img/albums/trip/abc.webp、/img/albums/trip/abc-thumb.webp */
export function photoPublicPath(slug: string, id: string, kind: 'full' | 'thumb', ext: string) {
  return `${ALBUM_IMAGE_PUBLIC}/${slug}/${id}${kind === 'thumb' ? '-thumb' : ''}.${ext}`
}

/** 网站上的路径 → 仓库里的路径：/img/a.webp → docs/public/img/a.webp */
export function publicToRepoPath(path: string) {
  return `docs/public${path}`
}

/** 这张照片的文件是不是放在这个相册自己的文件夹里（删照片时只删这里面的文件） */
export function isOwnFile(slug: string, path: string) {
  return path.startsWith(`${ALBUM_IMAGE_PUBLIC}/${slug}/`) && !path.includes('..')
}

export function coverPhoto(album: Pick<Album, 'cover' | 'photos'>): AlbumPhoto | undefined {
  return album.photos.find((p) => p.id === album.cover) ?? album.photos[0]
}

/** 宽高比，排版用。没写宽高时当作 3:2；太宽、太长的照片限制一下，免得一张占满一行或者细成一条 */
export function photoRatio(p: Pick<AlbumPhoto, 'width' | 'height'>) {
  const r = p.width > 0 && p.height > 0 ? p.width / p.height : 1.5
  return Math.round(Math.min(4, Math.max(0.35, r)) * 1e4) / 1e4
}

export function summarize(album: Album): AlbumSummary {
  const c = coverPhoto(album)
  return {
    slug: album.slug,
    title: album.title,
    description: album.description,
    date: album.date,
    count: album.photos.length,
    cover: c ? { thumb: c.thumb, width: c.width, height: c.height } : null
  }
}

/** 新的相册在前；同一天的按网址名排，每次构建顺序都一样 */
export function sortAlbums<T extends { date: string; slug: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => (a.date === b.date ? (a.slug < b.slug ? -1 : 1) : a.date < b.date ? 1 : -1))
}

/** 最近的照片：从最新的相册开始，每个相册里后传的在前 */
export function latestPhotos(albums: Album[], limit: number): LatestPhoto[] {
  const out: LatestPhoto[] = []
  for (const a of sortAlbums(albums)) {
    for (let i = a.photos.length - 1; i >= 0 && out.length < limit; i--) {
      const p = a.photos[i]
      out.push({ slug: a.slug, album: a.title, id: p.id, thumb: p.thumb, ...(p.caption ? { caption: p.caption } : {}) })
    }
    if (out.length >= limit) break
  }
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 今天的日期 YYYY-MM-DD（本地时间） */
export function today(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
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

function text(value: unknown, max: number): string {
  if (value === null || value === undefined) return ''
  return String(value).trim().slice(0, max)
}

/** 图片地址只认网站里的路径（以 / 开头）和 https 链接，别的（例如 javascript:）一律不要 */
function safeSrc(value: unknown): string {
  const s = text(value, 500)
  if (/^\/(?!\/)/.test(s) || /^https:\/\//i.test(s)) return s
  return ''
}

function positive(value: unknown): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * YAML 读出来的内容 → 规整的相册数据。缺的字段补上默认值，不合格的照片跳过。
 * warn 收到的是给人看的说明（构建时打印出来）。
 */
export function normalizeAlbum(raw: unknown, slug: string, warn: (msg: string) => void = () => {}): Album {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>
  const photos: AlbumPhoto[] = []
  const seen = new Set<string>()
  const list = Array.isArray(o.photos) ? o.photos : []
  list.forEach((item, i) => {
    const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>
    const id = text(p.id, 80)
    const src = safeSrc(p.src)
    if (!id || !src) {
      warn(`第 ${i + 1} 张照片缺少 id 或 src（src 要以 / 开头），跳过了`)
      return
    }
    if (seen.has(id)) {
      warn(`照片 id「${id}」重复了，只保留第一张`)
      return
    }
    seen.add(id)
    const width = positive(p.width)
    const height = positive(p.height)
    if (!width || !height) warn(`照片「${id}」没写 width、height，排版时按 3:2 处理`)
    const caption = text(p.caption, CAPTION_MAX)
    const date = normalizeDate(p.date)
    photos.push({
      id,
      src,
      thumb: safeSrc(p.thumb) || src,
      width,
      height,
      ...(caption ? { caption } : {}),
      ...(date ? { date } : {})
    })
  })
  const cover = text(o.cover, 80)
  return {
    slug,
    title: text(o.title, 100) || slug,
    description: text(o.description, 1000),
    date: normalizeDate(o.date),
    cover: photos.some((p) => p.id === cover) ? cover : (photos[0]?.id ?? ''),
    photos
  }
}
