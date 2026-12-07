/*
 * 文章里插的手写页（写作台的「手写」）在数据层的约定。不依赖 Vue，Node 里的测试也能直接引用。
 *
 * - 文章里写 ![手写](/ink/drawings/<名字>.<扩展名>)：整页的位图（webp，iPad 上的 Safari 是 jpg）
 * - 仓库里同一个名字还有 <名字>.json（接着改用）和 <名字>.svg（网站上显示用）
 * - 每次画完（包括重新编辑）都换一个新名字，所以一个名字只属于一次插入
 * - 还没发布的手写页是一张待上传的图片（PendingImage），id 是 drawingImageId(名字)，
 *   JSON、SVG 和手写页里插的、还没上传的图片放在它的 companions 里，发布时一起提交
 */
import { PUBLIC_DIR } from '../constants'

/** 手写页的名字：8 位小写字母和数字（见 ink/core/doc.ts 的 randomInkId），也认带短横线的 */
const NAME = '[a-z0-9][a-z0-9-]*'
const EXTS = 'webp|jpg|png'

/** 文章里写的地址是不是一张手写页：/ink/drawings/k3j9x2ab.webp → { id: 'k3j9x2ab', ext: 'webp' } */
export function parseDrawingSrc(src: string): { id: string; ext: string } | null {
  const m = new RegExp(`^/ink/drawings/(${NAME})\\.(${EXTS})$`).exec(String(src ?? '').trim())
  return m ? { id: m[1], ext: m[2] } : null
}

/** 一段文字（整篇文章）里用到的手写页，同一个名字只算一次 */
export function drawingRefs(text: string): { id: string; ext: string }[] {
  const out = new Map<string, { id: string; ext: string }>()
  const re = new RegExp(`/ink/drawings/(${NAME})\\.(${EXTS})(?![a-z0-9-])`, 'g')
  for (const m of String(text ?? '').matchAll(re)) if (!out.has(m[1])) out.set(m[1], { id: m[1], ext: m[2] })
  return [...out.values()]
}

/** 一张手写页在仓库里的三个文件：JSON、SVG、位图 */
export function drawingFiles(ref: { id: string; ext: string }): string[] {
  const base = `${PUBLIC_DIR}/ink/drawings/${ref.id}`
  return [`${base}.json`, `${base}.svg`, `${base}.${ref.ext}`]
}

/** 还没发布的手写页在待上传图片表里的 id */
export function drawingImageId(id: string): string {
  return `ink-drawing:${id}`
}

export function isDrawingImageId(id: string): boolean {
  return typeof id === 'string' && id.startsWith('ink-drawing:')
}

/** 文字里用到的手写页，换成待上传图片的 id */
export function drawingImageIdsIn(text: string): string[] {
  return drawingRefs(text).map((r) => drawingImageId(r.id))
}
