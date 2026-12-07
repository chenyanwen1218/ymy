/*
 * 编辑页里还没上传的图片（粘贴、拖进来、上传的封面、画好的手写页）。它们先存在本机，发布时随文章一起提交。
 * 显示时用 blob: 临时地址；已经在仓库里的图片用 backend.rawUrl。离开编辑页时调用 dispose() 释放临时地址。
 *
 * 手写页（见 lib/drawings.ts）在编辑器里插入，编辑器拿不到稿子的 imageIds，所以：
 * - 编辑器通过 currentPendingImages() 拿到正在编辑的这一篇的实例，用 addDrawing() 存进来；
 * - referenced() 把正文里用到的手写页也算上（发布时上传、确认框里算进图片张数）；
 * - 发布或者丢弃以后（本机删掉了）就不再算它，但这次打开期间还记着它的内容，接着改的时候不用再去仓库读。
 */
import type { PendingImage, WriterBackend } from '../types'
import { getImage, onImagesDeleted, putImage } from '../lib/drafts'
import { isDrawingImageId } from '../lib/drawings'
import { prepareImage } from '../lib/images'
import { srcToRepoPath } from '../lib/paths'

export type PendingImages = ReturnType<typeof usePendingImages>

/** 正在编辑的那一篇的待上传图片（写作台同一时间只开一篇） */
let current: PendingImages | null = null

/** 编辑器里插手写页时用：拿到正在编辑的这一篇的待上传图片；不在编辑页（例如测试页）时是 null */
export function currentPendingImages(): PendingImages | null {
  return current
}

export function usePendingImages(backend: WriterBackend) {
  /** id → 图片 */
  const images = new Map<string, PendingImage>()
  /** 仓库里的路径 → blob: 临时地址 */
  const urls = new Map<string, string>()
  /** 这次打开以来见过的手写页（包括已经发布了的）：文章里写的地址 → 图片和一起上传的文件 */
  const drawings = new Map<string, PendingImage>()

  function add(img: PendingImage) {
    images.set(img.id, img)
    if (!urls.has(img.repoPath)) urls.set(img.repoPath, URL.createObjectURL(img.blob))
    if (isDrawingImageId(img.id)) drawings.set(img.src, img)
  }

  /** 打开一份稿子时，把它的待上传图片从本机读出来 */
  async function load(ids: string[]) {
    const found = await Promise.all(ids.map((id) => getImage(id).catch(() => undefined)))
    for (const img of found) if (img) add(img)
  }

  /** 文章里写的图片地址 → 能显示的地址 */
  function resolve(src: string, postPath: string) {
    const repoPath = srcToRepoPath(src, postPath)
    if (!repoPath) return src
    return urls.get(repoPath) ?? backend.rawUrl(repoPath)
  }

  /** 压缩、起文件名、存到本机。返回的 image.src 是写进文章里的地址 */
  async function upload(file: File | Blob) {
    const img = await prepareImage(file)
    await putImage(img)
    add(img)
    return img
  }

  /** 画好的手写页：存到本机（发布时随文章一起上传），编辑器里马上能显示 */
  async function addDrawing(img: PendingImage) {
    await putImage(img)
    add(img)
  }

  /** 手写页（还没上传的，或者这次打开以来画过的）：文章里写的地址 → 图片和一起上传的文件 */
  function drawing(src: string): PendingImage | undefined {
    return drawings.get(src)
  }

  /** 手写页里插的、还没上传的图片：仓库里的路径 → 图片 */
  function inkImage(repoPath: string): Blob | undefined {
    for (const d of drawings.values()) {
      const hit = d.companions?.find((c) => c.repoPath === repoPath)
      if (hit) return hit.blob
    }
    return undefined
  }

  /** 稿子里真正用到的图片：正文或者封面里写了它的地址（插进去又删掉的不用上传）；正文里用到的、还没上传的手写页也算 */
  function referenced(ids: string[], body: string, cover?: string) {
    const out = ids.filter((id) => {
      const img = images.get(id)
      return !!img && (body.includes(img.src) || cover === img.src)
    })
    for (const img of images.values()) {
      if (isDrawingImageId(img.id) && !out.includes(img.id) && body.includes(img.src)) out.push(img.id)
    }
    return out
  }

  // 手写页发布了、或者稿子丢弃了（本机删掉了）：不再算待上传的
  const stopListening = onImagesDeleted((ids) => {
    for (const id of ids) if (isDrawingImageId(id)) images.delete(id)
  })

  function dispose() {
    stopListening()
    for (const url of urls.values()) URL.revokeObjectURL(url)
    urls.clear()
    images.clear()
    drawings.clear()
    if (current === api) current = null
  }

  const api = { load, resolve, upload, referenced, dispose, addDrawing, drawing, inkImage }
  current = api
  return api
}
