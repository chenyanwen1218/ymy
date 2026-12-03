/* 占位：数据模块实现。浏览器里的自动保存（IndexedDB）：稿子和待上传的图片 */
import type { LocalDraft, PendingImage } from '../types'

export async function listDrafts(): Promise<LocalDraft[]> { return [] }
export async function getDraft(key: string): Promise<LocalDraft | undefined> { void key; return undefined }
export async function saveDraft(draft: LocalDraft): Promise<void> { void draft }
export async function deleteDraft(key: string): Promise<void> { void key }
export async function putImage(image: PendingImage): Promise<void> { void image }
export async function getImage(id: string): Promise<PendingImage | undefined> { void id; return undefined }
export async function deleteImages(ids: string[]): Promise<void> { void ids }
