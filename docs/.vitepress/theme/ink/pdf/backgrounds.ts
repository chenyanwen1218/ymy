/*
 * 背景图的存放处：导入 PDF 时每一页变成一张背景图，存在这台设备的浏览器里（IndexedDB），不发布到网站。
 * 页面用 Paper.image = 'local:<名字>' 引用它（写法见 ink/types.ts 的 LOCAL_BACKGROUND）。
 *
 * 现在是占位（只存在内存里，刷新就没了），「PDF 导入」模块来替换成 IndexedDB 版本。
 * 函数名和参数是定好的，别的模块（笔记本、编辑器、导出 PDF）都按这个来调，不要改。
 * 不依赖 Vue。只在浏览器里用。
 */
import { isLocalBackground } from '../types'

export interface BackgroundInfo {
  /** 'local:<名字>' */
  src: string
  /** 图的像素大小 */
  width: number
  height: number
  ext: 'webp' | 'jpg'
  /** 存进来的时间（毫秒） */
  savedAt: number
  /** 图的字节数 */
  bytes: number
}

const memory = new Map<string, { blob: Blob; info: BackgroundInfo }>()

/** 'local:ab12' → 'ab12'；写法不对返回 null */
export function backgroundKeyOf(src: string): string | null {
  return isLocalBackground(src) ? src.slice('local:'.length) : null
}

/**
 * 存一张背景图，返回它的地址 'local:<key>'。key 是名字（小写字母、数字、短横线，最长 64 个字），
 * 导入 PDF 时用图的内容算出来，内容相同的页自然共用一张。已经有同名的就覆盖
 */
export async function putBackground(key: string, blob: Blob, meta: { width: number; height: number; ext: 'webp' | 'jpg' }): Promise<string> {
  const src = `local:${key}`
  if (!isLocalBackground(src)) throw new Error(`背景图的名字不对：${key}`)
  memory.set(src, { blob, info: { src, ...meta, savedAt: Date.now(), bytes: blob.size } })
  return src
}

/** 取一张背景图；这台设备上没有（换了设备、浏览器清掉了）返回 null。给 InkImageResolver 用 */
export async function getBackground(src: string): Promise<Blob | null> {
  return memory.get(src)?.blob ?? null
}

/** 这台设备上有没有这张背景图 */
export async function hasBackground(src: string): Promise<boolean> {
  return memory.has(src)
}

/** 删掉背景图（笔记本、页被删掉以后调；还有别的页在用的由调用的人自己判断） */
export async function deleteBackgrounds(srcs: string[]): Promise<void> {
  for (const s of srcs) memory.delete(s)
}

/** 这台设备上所有的背景图 */
export async function listBackgrounds(): Promise<BackgroundInfo[]> {
  return [...memory.values()].map((v) => v.info)
}
