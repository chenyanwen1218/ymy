/*
 * 粘贴或拖进来的图片：长边缩到 1920 像素以内，转成 WebP（浏览器不支持 WebP 编码时用 JPEG），起一个不会重复的文件名。
 * GIF、SVG、会动的 WebP/PNG 不处理，原样保留（GIF 会动，SVG 是矢量）。
 */
import type { PendingImage } from '../types'
import { WriterError } from '../types'
import { UPLOAD_DIR, UPLOAD_PUBLIC } from '../constants'
import { randomId, randomName } from './ids'

/** 一张图片最大 10 MB（压缩之后的大小；手机拍的大照片压缩后一般只有几百 KB） */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
/** 超过这么大的文件压缩都不试了，解码太占内存，手机上可能卡死 */
const MAX_INPUT_BYTES = 5 * MAX_IMAGE_BYTES
const MAX_SIDE = 1920
const QUALITY = 0.85

const EXT: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/apng': 'png',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
  'image/tiff': 'tiff',
  'image/heic': 'heic',
  'image/heif': 'heif'
}

const TYPE_BY_EXT: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  apng: 'image/apng',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  heic: 'image/heic',
  heif: 'image/heif'
}

/** 文件的类型；有的来源不带类型，按文件名的扩展名猜 */
function typeOf(file: Blob): string {
  const type = (file.type || '').toLowerCase()
  if (type) return type
  const name = (file as File).name ?? ''
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? ''
  return TYPE_BY_EXT[ext] ?? ''
}

const mb = (n: number) => (n / 1024 / 1024).toFixed(1)

function ascii(bytes: Uint8Array, at: number, len: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + len))
}

/** 会动的 WebP（VP8X 里有动画标记）和 APNG（IDAT 之前有 acTL）转成静态图会只剩第一帧，不处理 */
async function isAnimated(file: Blob, type: string): Promise<boolean> {
  if (type !== 'image/webp' && type !== 'image/png' && type !== 'image/apng') return false
  const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer())
  if (type === 'image/webp') return ascii(head, 12, 4) === 'VP8X' && (head[20] & 0x02) !== 0
  let p = 8
  while (p + 8 <= head.length) {
    const len = ((head[p] << 24) | (head[p + 1] << 16) | (head[p + 2] << 8) | head[p + 3]) >>> 0
    const name = ascii(head, p + 4, 4)
    if (name === 'acTL') return true
    if (name === 'IDAT') return false
    p += 12 + len
  }
  return false
}

interface Decoded {
  source: CanvasImageSource
  width: number
  height: number
  close(): void
}

/** 解码图片。这个环境里根本没有解码的办法时返回 null；有办法但解不开（格式不支持、文件坏了）时抛错 */
async function decode(file: Blob): Promise<Decoded | null> {
  let supported = false
  if (typeof createImageBitmap === 'function') {
    supported = true
    for (const options of [{ imageOrientation: 'from-image' } as ImageBitmapOptions, undefined]) {
      try {
        const bmp = await createImageBitmap(file, options)
        return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
      } catch {}
    }
  }
  if (typeof document !== 'undefined' && typeof Image !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    supported = true
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
    } catch {
      URL.revokeObjectURL(url)
    }
  }
  if (!supported) return null
  throw new WriterError('invalid', '浏览器打不开这张图片（可能是 HEIC、TIFF 之类的格式，或者文件坏了）。请先转成 JPG 或 PNG 再插入。')
}

type Canvas2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: Canvas2D } | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(w, h)
      const ctx = canvas.getContext('2d')
      if (ctx) return { canvas, ctx }
    } catch {}
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (ctx) return { canvas, ctx }
  }
  return null
}

function encode(canvas: HTMLCanvasElement | OffscreenCanvas, type: string, quality?: number): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null)
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality))
}

/** 有没有透明的像素 */
function hasAlpha(ctx: Canvas2D, w: number, h: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, w, h).data
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
    return false
  } catch {
    return true
  }
}

/** 缩小并重新编码。做不到时返回 null（用原图） */
async function compress(file: Blob, type: string): Promise<Blob | null> {
  const img = await decode(file)
  if (!img) return null
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height, 1))
    const w = Math.max(1, Math.round(img.width * scale))
    const h = Math.max(1, Math.round(img.height * scale))
    const made = makeCanvas(w, h)
    if (!made) return null
    const { canvas, ctx } = made
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img.source, 0, 0, w, h)
    const webp = await encode(canvas, 'image/webp', QUALITY)
    if (webp?.type === 'image/webp') return webp
    // 不支持 WebP 编码（例如 Safari）：JPEG 没有透明，有透明像素的图用 PNG，免得透明的地方变成黑色
    if (type !== 'image/jpeg' && hasAlpha(ctx, w, h)) return await encode(canvas, 'image/png')
    return await encode(canvas, 'image/jpeg', QUALITY)
  } catch {
    return null
  } finally {
    img.close()
  }
}

/**
 * 处理一张粘贴或拖进来的图片，返回待上传的图片（还没存进本地，界面接着调用 drafts.putImage 保存）。
 * 不是图片、太大、浏览器打不开时抛 WriterError。
 */
export async function prepareImage(file: File | Blob): Promise<PendingImage> {
  const type = typeOf(file)
  if (!type.startsWith('image/')) {
    throw new WriterError('invalid', '这个文件不是图片。只能插入 JPG、PNG、GIF、WebP、SVG 这些格式的图片。')
  }
  if (file.size === 0) {
    // 截图工具还没把图片放进剪贴板，或者剪贴板被别的程序占着时，浏览器会给一张 0 字节的图
    throw new WriterError('invalid', '这张图片是空的（0 字节），没法插入。如果是截完图马上粘贴的，可能是截图工具还没把图片放好：稍等一下再粘贴，或者重新截一次图。')
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new WriterError('invalid', `图片太大（${mb(file.size)} MB），一张最大 10 MB。请先压缩一下，或者换一张小一点的图。`)
  }
  let blob: Blob = file.type ? file : new Blob([file], { type })
  if (type !== 'image/gif' && type !== 'image/svg+xml' && !(await isAnimated(file, type))) {
    const out = await compress(file, type)
    // 压缩后反而更大（本来就压得很好的小图）就用原图
    if (out && out.size < file.size) blob = out
  }
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new WriterError('invalid', `图片太大（${mb(blob.size)} MB），一张最大 10 MB。请先压缩一下，或者换一张小一点的图。`)
  }
  const ext = EXT[blob.type] ?? EXT[type] ?? 'png'
  const now = new Date()
  const dir = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`
  const name = `${randomName(8)}.${ext}`
  return {
    id: randomId(),
    blob,
    repoPath: `${UPLOAD_DIR}/${dir}/${name}`,
    src: `${UPLOAD_PUBLIC}/${dir}/${name}`,
    createdAt: Date.now()
  }
}
