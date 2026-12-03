/* 占位：数据模块实现。粘贴或拖进来的图片：压缩、起文件名 */
import type { PendingImage } from '../types'

export async function prepareImage(file: File | Blob): Promise<PendingImage> {
  void file
  throw new Error('还没实现')
}
