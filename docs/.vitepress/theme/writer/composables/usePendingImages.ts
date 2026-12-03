/*
 * 编辑页里还没上传的图片（粘贴、拖进来、上传的封面）。它们先存在本机，发布时随文章一起提交。
 * 显示时用 blob: 临时地址；已经在仓库里的图片用 backend.rawUrl。离开编辑页时调用 dispose() 释放临时地址。
 */
import type { PendingImage, WriterBackend } from '../types'
import { getImage, putImage } from '../lib/drafts'
import { prepareImage } from '../lib/images'
import { srcToRepoPath } from '../lib/paths'

export function usePendingImages(backend: WriterBackend) {
  /** id → 图片 */
  const images = new Map<string, PendingImage>()
  /** 仓库里的路径 → blob: 临时地址 */
  const urls = new Map<string, string>()

  function add(img: PendingImage) {
    images.set(img.id, img)
    if (!urls.has(img.repoPath)) urls.set(img.repoPath, URL.createObjectURL(img.blob))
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

  /** 稿子里真正用到的图片：正文或者封面里写了它的地址（插进去又删掉的不用上传） */
  function referenced(ids: string[], body: string, cover?: string) {
    return ids.filter((id) => {
      const img = images.get(id)
      return !!img && (body.includes(img.src) || cover === img.src)
    })
  }

  function dispose() {
    for (const url of urls.values()) URL.revokeObjectURL(url)
    urls.clear()
    images.clear()
  }

  return { load, resolve, upload, referenced, dispose }
}
