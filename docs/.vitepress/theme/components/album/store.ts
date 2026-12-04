/*
 * 博主在这个标签页里刚改过的相册。网站要等重新部署（约一分钟）才会更新，这之前页面先按这里的数据显示，
 * 站内换页也还在；刷新页面就清空，回到网站上的版本。访客用不到，一直是空的。
 */
import { reactive } from 'vue'
import { withBase } from 'vitepress'
import type { Album } from './album'

/** 刚新建或改过的相册：网址名 → 改完后的数据 */
export const sessionAlbums = reactive(new Map<string, Album>())
/** 刚删掉的相册的网址名 */
export const deletedAlbums = reactive(new Set<string>())
/** 刚上传、网站上还没有的照片：网站上的路径 → 浏览器里的临时地址（blob:） */
export const localImages = reactive(new Map<string, string>())

/** 照片的显示地址：刚上传的用浏览器里的临时地址，其余的加上网站前缀 */
export function imageUrl(path: string): string {
  return localImages.get(path) ?? withBase(path)
}
