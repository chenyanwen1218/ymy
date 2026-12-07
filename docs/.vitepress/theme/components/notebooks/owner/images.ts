/*
 * 手写页里的图片：写的时候插进来的先存在浏览器里（drafts.ts 的 images 表），发布时跟着页一起提交到 /ink/images/。
 * 找一张图片的顺序：浏览器里待发布的 → 网站上的 → 仓库里的（刚发布、网站还没更新时只有仓库里有）。
 * 背景图（导入的 PDF 页面，'local:<名字>'）只在这台设备上找（ink/pdf/backgrounds.ts），找不到就是 null，不去网上找。
 */
import { withBase } from 'vitepress'
import type { InkImageResolver, InkImageStore } from '../../../ink/types'
import { INK_IMAGES, inkRepoPath } from '../../../ink/types'
import { isInkImageSrc, randomInkId } from '../../../ink/core/doc'
import { isLocalBackground } from '../../../ink/types'
import { getBackground } from '../../../ink/pdf/backgrounds'
import type { useOwner } from '../../../composables/useOwner'
import { getImage, putImage } from './drafts'

type Owner = ReturnType<typeof useOwner>

/** 找过的图片记下来，同一张不重复下载 */
const cache = new Map<string, Promise<Blob | null>>()

const MIME: Record<string, string> = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' }

/**
 * 下载一张图片。fromRepo：仓库的 raw 地址，那里的图片不一定带着图片的类型，按扩展名补上；
 * 网站上的地址找不到文件时，本地预览服务器可能返回网页，所以只认图片。
 */
async function fetchImage(url: string, src: string, fromRepo = false): Promise<Blob | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    if (blob.type.startsWith('image/')) return blob
    if (!fromRepo || !blob.size || blob.type.includes('html')) return null
    return new Blob([blob], { type: MIME[src.split('.').pop() ?? ''] ?? 'image/webp' })
  } catch {
    return null
  }
}

export function createImageResolver(owner: Owner): InkImageResolver {
  async function find(src: string): Promise<Blob | null> {
    const pending = await getImage(src).catch(() => undefined)
    if (pending) return pending
    const site = await fetchImage(withBase(src), src)
    if (site) return site
    try {
      const url = (await owner.backend()).rawUrl(inkRepoPath(src))
      if (url) return await fetchImage(url, src, true)
    } catch {
      /* 连不上仓库：先画一个灰框 */
    }
    return null
  }
  return (src) => {
    // 背景图：只在这台设备上（每次都问一下，重新导入补上以后马上就有）
    if (isLocalBackground(src)) return getBackground(src).catch(() => null)
    // 只认手写页能用的图片地址（/ink/images/<名字>.webp 这样的），别的地址不去下载
    if (!isInkImageSrc(src)) return Promise.resolve(null)
    let got = cache.get(src)
    if (!got) {
      got = find(src)
      cache.set(src, got)
      // 没找到的下次再找（可能是网络抖了一下）
      got.then((b) => {
        if (!b && cache.get(src) === got) cache.delete(src)
      })
    }
    return got
  }
}

/** 插入图片：编辑器已经压缩好了，这里起个名字存进浏览器，等发布 */
export const storeImage: InkImageStore = async (blob) => {
  const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/png' ? 'png' : 'webp'
  const src = `${INK_IMAGES}/${randomInkId()}.${ext}`
  await putImage(src, blob)
  cache.set(src, Promise.resolve(blob))
  return src
}

/** 一页用到的图片地址（只要手写页能用的，发布时只提交这些） */
export function imagesOf(doc: { items: { type: string; src?: string }[] }): string[] {
  return [...new Set(doc.items.filter((it) => it.type === 'image' && isInkImageSrc(it.src)).map((it) => it.src as string))]
}
