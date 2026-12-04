/*
 * 上传前在浏览器里处理照片：做一张大图（长边 2048）和一张缩略图（长边 640 左右），转成 WebP
 * （浏览器不支持编码 WebP 时用 JPEG，例如 iPhone 的 Safari）。
 * 重新编码会去掉照片里的 EXIF（拍摄地点、手机型号这些），原图不会上传。拍摄日期先读出来，写进相册数据。
 * 做法和写作台的 writer/lib/images.ts 一样，只是尺寸和文件不同。
 */
import { WriterError } from '../../../writer/types'
import { readExifDate } from './exif'

const FULL_SIDE = 2048
const FULL_QUALITY = 0.85
const THUMB_SIDE = 640
/** 特别宽或特别长的照片（全景），缩略图的短边至少这么大，免得在照片墙里糊 */
const THUMB_MIN_SHORT = 360
const THUMB_QUALITY = 0.8
/** 原图超过这么大就不处理了：解码太占内存，手机上可能卡死 */
const MAX_INPUT_BYTES = 60 * 1024 * 1024
/** 处理后的大图最大 10 MB（一般只有几百 KB） */
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024

export interface PreparedPhoto {
  /** 原来的文件名，出错时告诉用户是哪一张 */
  name: string
  full: Blob
  thumb: Blob
  /** webp 或 jpg */
  ext: string
  width: number
  height: number
  /** 拍摄日期 YYYY-MM-DD（照片里有记录时） */
  date?: string
}

const mb = (n: number) => (n / 1024 / 1024).toFixed(1)

interface Decoded {
  source: CanvasImageSource
  width: number
  height: number
  close(): void
}

/** 解码，照片里记着的方向（手机竖着拍）会转正 */
async function decode(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    for (const options of [{ imageOrientation: 'from-image' } as ImageBitmapOptions, undefined]) {
      try {
        const bmp = await createImageBitmap(file, options)
        return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
      } catch {}
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new WriterError('invalid', '浏览器打不开这张照片（可能是 HEIC 之类的格式，或者文件坏了）。可以先转成 JPG 再传。')
  }
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function makeCanvas(w: number, h: number): { canvas: AnyCanvas; ctx: Ctx } {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(w, h)
      const ctx = canvas.getContext('2d')
      if (ctx) return { canvas, ctx }
    } catch {}
  }
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new WriterError('unknown', '浏览器没法处理图片（画布用不了），换个浏览器试试。')
  return { canvas, ctx }
}

/** 用完就把画布缩成 1×1，手机上内存能早点还回去 */
function release(canvas: AnyCanvas) {
  canvas.width = 1
  canvas.height = 1
}

/**
 * 缩小到 w×h。一次缩小太多倍会有锯齿，所以每次最多缩一半，最后一步缩到目标大小。
 * 返回新画布，source 不动。
 */
function resize(source: CanvasImageSource, sw: number, sh: number, w: number, h: number): AnyCanvas {
  let src: CanvasImageSource = source
  let cw = sw
  let ch = sh
  let temp: AnyCanvas | null = null
  while (cw / 2 > w && ch / 2 > h) {
    const nw = Math.round(cw / 2)
    const nh = Math.round(ch / 2)
    const step = makeCanvas(nw, nh)
    step.ctx.imageSmoothingQuality = 'high'
    step.ctx.drawImage(src, 0, 0, nw, nh)
    if (temp) release(temp)
    temp = step.canvas
    src = step.canvas
    cw = nw
    ch = nh
  }
  const out = makeCanvas(w, h)
  out.ctx.imageSmoothingQuality = 'high'
  out.ctx.drawImage(src, 0, 0, w, h)
  if (temp) release(temp)
  return out.canvas
}

function encode(canvas: AnyCanvas, type: string, quality: number): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null)
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality))
}

/** 编码成 WebP；不支持时铺一层白底（JPEG 没有透明）编码成 JPEG */
async function encodePhoto(canvas: AnyCanvas, quality: number, preferJpeg: boolean): Promise<Blob> {
  if (!preferJpeg) {
    const webp = await encode(canvas, 'image/webp', quality)
    if (webp?.type === 'image/webp') return webp
  }
  const flat = makeCanvas(canvas.width, canvas.height)
  flat.ctx.fillStyle = '#ffffff'
  flat.ctx.fillRect(0, 0, canvas.width, canvas.height)
  flat.ctx.drawImage(canvas, 0, 0)
  const jpeg = await encode(flat.canvas, 'image/jpeg', quality)
  release(flat.canvas)
  if (!jpeg) throw new WriterError('unknown', '浏览器没能把照片转换好，换个浏览器试试。')
  return jpeg
}

function fit(w: number, h: number, scale: number) {
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) }
}

/** 处理一张照片。不是图片、太大、浏览器打不开时抛 WriterError（message 可以直接给用户看） */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const name = file.name || '照片'
  const type = (file.type || '').toLowerCase()
  if (type && !type.startsWith('image/')) throw new WriterError('invalid', '这个文件不是照片。')
  if (type === 'image/gif' || type === 'image/svg+xml') {
    throw new WriterError('invalid', '相册只放照片，GIF 动图和 SVG 不支持。')
  }
  if (file.size === 0) throw new WriterError('invalid', '这个文件是空的（0 字节）。')
  if (file.size > MAX_INPUT_BYTES) {
    throw new WriterError('invalid', `文件太大（${mb(file.size)} MB），最大 60 MB。`)
  }

  const date = await readExifDate(file).catch(() => undefined)
  const img = await decode(file)
  try {
    const { width: sw, height: sh } = img
    const long = Math.max(sw, sh, 1)
    const short = Math.max(1, Math.min(sw, sh))
    const fullSize = fit(sw, sh, Math.min(1, FULL_SIDE / long))
    const fullCanvas = resize(img.source, sw, sh, fullSize.w, fullSize.h)
    img.close()

    const full = await encodePhoto(fullCanvas, FULL_QUALITY, false)
    const ext = full.type === 'image/webp' ? 'webp' : 'jpg'
    const thumbScale = Math.min(1, Math.max(THUMB_SIDE / long, THUMB_MIN_SHORT / short))
    const thumbSize = fit(sw, sh, thumbScale)
    let thumb: Blob
    if (thumbSize.w >= fullSize.w) {
      thumb = full
    } else {
      const thumbCanvas = resize(fullCanvas, fullSize.w, fullSize.h, thumbSize.w, thumbSize.h)
      thumb = await encodePhoto(thumbCanvas, THUMB_QUALITY, ext === 'jpg')
      release(thumbCanvas)
    }
    release(fullCanvas)

    if (full.size > MAX_OUTPUT_BYTES) {
      throw new WriterError('invalid', `处理后还是太大（${mb(full.size)} MB），换一张试试。`)
    }
    return { name, full, thumb, ext, width: fullSize.w, height: fullSize.h, ...(date ? { date } : {}) }
  } finally {
    img.close()
  }
}
