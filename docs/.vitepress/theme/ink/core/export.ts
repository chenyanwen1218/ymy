/*
 * 发布前把一页手写导出成要提交的文件：
 * - json：能接着改的原始数据
 * - svg：网站上显示用（矢量，放大也清楚；胶带在里面，网站上点一下揭开）
 * - preview：整页的位图，长边 1600（RSS、写作台里预览、SVG 加载出来之前先显示它；胶带盖着）
 * - thumb：小缩略图，宽 360（笔记本的页面列表用；胶带盖着）
 * 位图优先 WebP；iPad 上的 Safari 不能把画布存成 WebP，这时用 JPEG。
 * 只在浏览器里用。接口由协调者定，「手写核心」模块可以改实现，不要改函数名和参数。
 */
import type { InkDoc, InkImageResolver } from '../types'
import { drawDoc } from './render'
import { renderSvg } from './render'

export interface InkRaster {
  blob: Blob
  ext: 'webp' | 'jpg' | 'png'
  width: number
  height: number
}

export interface InkExport {
  json: string
  svg: string
  preview: InkRaster
  thumb: InkRaster
}

/** 把这一页用到的图片都加载好，给 drawDoc 用（键是 ImageItem.src）。加载不了的跳过 */
export async function loadInkImages(doc: InkDoc, resolveImage: InkImageResolver): Promise<Map<string, CanvasImageSource>> {
  const map = new Map<string, CanvasImageSource>()
  const srcs = [...new Set(doc.items.filter((it) => it.type === 'image').map((it) => (it as { src: string }).src))]
  await Promise.all(
    srcs.map(async (src) => {
      try {
        const got = await resolveImage(src)
        if (!got) return
        if (typeof got !== 'string') {
          map.set(src, await createImageBitmap(got))
          return
        }
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.src = got
        await img.decode()
        map.set(src, img)
      } catch {
        /* 加载不了：画一个灰框 */
      }
    })
  )
  return map
}

function canvasOf(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

async function encode(canvas: HTMLCanvasElement | OffscreenCanvas, type: string, quality: number): Promise<Blob | null> {
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null)
  return new Promise((resolve) => (canvas as HTMLCanvasElement).toBlob((b) => resolve(b), type, quality))
}

/** 整页画成位图，宽 width 像素（高按比例），胶带盖着 */
export async function renderRaster(
  doc: InkDoc,
  opts: { width: number; resolveImage?: InkImageResolver; images?: Map<string, CanvasImageSource> }
): Promise<InkRaster> {
  const w = Math.max(1, Math.round(opts.width))
  const h = Math.max(1, Math.round((doc.height / doc.width) * w))
  const canvas = canvasOf(w, h)
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null
  if (!ctx) throw new Error('浏览器画不了图（canvas 不能用）。')
  const images = opts.images ?? (opts.resolveImage ? await loadInkImages(doc, opts.resolveImage) : new Map())
  drawDoc(ctx, doc, { scale: w / doc.width, images, tapeOpacity: 1 })
  const webp = await encode(canvas, 'image/webp', 0.85)
  if (webp?.type === 'image/webp') return { blob: webp, ext: 'webp', width: w, height: h }
  const jpg = await encode(canvas, 'image/jpeg', 0.88)
  if (jpg?.type === 'image/jpeg') return { blob: jpg, ext: 'jpg', width: w, height: h }
  const png = await encode(canvas, 'image/png', 1)
  if (!png) throw new Error('浏览器没能把手写存成图片。')
  return { blob: png, ext: 'png', width: w, height: h }
}

/** 导出发布要用的全部文件 */
export async function exportInk(
  doc: InkDoc,
  opts: { resolveImage: InkImageResolver; title?: string; previewMax?: number; thumbWidth?: number }
): Promise<InkExport> {
  const images = await loadInkImages(doc, opts.resolveImage)
  const max = opts.previewMax ?? 1600
  const previewWidth = doc.width >= doc.height ? max : (max * doc.width) / doc.height
  const [preview, thumb] = await Promise.all([
    renderRaster(doc, { width: previewWidth, images }),
    renderRaster(doc, { width: opts.thumbWidth ?? 360, images })
  ])
  return { json: JSON.stringify(doc), svg: renderSvg(doc, { title: opts.title }), preview, thumb }
}
