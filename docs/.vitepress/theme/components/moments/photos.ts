/*
 * 发即刻时处理照片（只在浏览器里用）：长边缩到 1600 像素以内，重新编码成 WebP（Safari 不支持时用 JPEG），
 * 再做一张短边 480 像素的小图给列表里的方格用。
 * 重新编码以后，照片里的拍摄地点（GPS）、相机型号、拍摄时间这些信息都没有了。
 * 原图一定不会上传：处理不了的照片直接报错，不会退回去传原图。
 */
import { WriterError } from '../../writer/types'

/** 大图的长边：手机上看大图、电脑上看都够清楚，文件又不会太大（仓库和网站都有大小限制） */
const MAX_SIDE = 1600
/** 小图的短边：列表里的方格最大一百多像素宽，三倍屏也够 */
const THUMB_SIDE = 480
const THUMB_MAX_LONG = 1440
const QUALITY = 0.82
const THUMB_QUALITY = 0.76
/** 超过这么大的文件不处理，解码太占内存，手机上可能卡死 */
const MAX_INPUT_BYTES = 50 * 1024 * 1024
/** 处理完还超过这么大的不要（正常的照片处理完只有几百 KB） */
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024

export interface PreparedPhoto {
  /** 大图 */
  full: Blob
  /** 小图；照片本来就很小时没有，用大图 */
  thumb: Blob | null
  /** 大图的宽和高 */
  width: number
  height: number
}

const mb = (n: number) => (n / 1024 / 1024).toFixed(1)

const CANT_OPEN =
  '这张照片浏览器打不开（可能是 HEIC 之类的格式，或者文件坏了）。可以先在相册里把它存成 JPG 再选，iPhone 也可以在「设置 → 相机 → 格式」里选「兼容性最佳」。'

interface Decoded {
  source: CanvasImageSource
  width: number
  height: number
  close(): void
}

/** 解码照片，按照片里记的方向摆正 */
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
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('empty')
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new WriterError('invalid', CANT_OPEN)
  }
}

type Canvas = HTMLCanvasElement | OffscreenCanvas
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function makeCanvas(w: number, h: number): { canvas: Canvas; ctx: Ctx } {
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
  if (!ctx) throw new WriterError('unknown', '浏览器没法处理照片（画布用不了），换个浏览器试试。')
  return { canvas, ctx }
}

function toBlob(canvas: Canvas, type: string, quality?: number): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null)
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality))
}

/** 有没有透明的像素（截图、表情包可能有） */
function hasAlpha(ctx: Ctx, w: number, h: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, w, h).data
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
    return false
  } catch {
    return true
  }
}

/** 按 scale 缩小后重新编码。优先 WebP；浏览器不支持时用 JPEG，有透明的用 PNG（JPEG 会把透明变成黑色） */
async function render(img: Decoded, scale: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const width = Math.max(1, Math.round(img.width * scale))
  const height = Math.max(1, Math.round(img.height * scale))
  const { canvas, ctx } = makeCanvas(width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img.source, 0, 0, width, height)
  let blob = await toBlob(canvas, 'image/webp', quality)
  if (blob?.type !== 'image/webp') {
    blob = hasAlpha(ctx, width, height) ? await toBlob(canvas, 'image/png') : await toBlob(canvas, 'image/jpeg', quality)
  }
  if (!blob || !blob.size) throw new WriterError('unknown', '这张照片没处理成功，换一张试试，或者刷新页面再来。')
  return { blob, width, height }
}

/** 文件扩展名，跟着处理后的格式走 */
export function extOf(blob: Blob): string {
  return blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg'
}

/** 处理一张选好的照片。不是图片、太大、打不开时抛 WriterError（message 可以直接给用户看） */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const type = (file.type || '').toLowerCase()
  const looksLikeImage = type.startsWith('image/') || (!type && /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name))
  if (!looksLikeImage) throw new WriterError('invalid', `「${file.name}」不是照片，只能选 JPG、PNG、WebP 这些格式的图片。`)
  if (!file.size) throw new WriterError('invalid', `「${file.name}」是空的（0 字节），换一张试试。`)
  if (file.size > MAX_INPUT_BYTES) {
    throw new WriterError('invalid', `「${file.name}」太大了（${mb(file.size)} MB），一张最大 50 MB。`)
  }
  const img = await decode(file)
  try {
    const long = Math.max(img.width, img.height)
    const short = Math.min(img.width, img.height)
    const fullScale = Math.min(1, MAX_SIDE / long)
    const full = await render(img, fullScale, QUALITY)
    if (full.blob.size > MAX_OUTPUT_BYTES) {
      throw new WriterError('invalid', `「${file.name}」处理完还有 ${mb(full.blob.size)} MB，太大了，换一张试试。`)
    }
    // 小图：短边 480；全景照片那种特别长的，长边最多 1440
    const thumbScale = Math.min(THUMB_SIDE / short, THUMB_MAX_LONG / long)
    // 大图本来就不大（比小图大不了多少）时不另做小图，列表里直接用大图
    const thumb = thumbScale < fullScale / 1.5 ? (await render(img, thumbScale, THUMB_QUALITY)).blob : null
    return { full: full.blob, thumb, width: full.width, height: full.height }
  } finally {
    img.close()
  }
}
