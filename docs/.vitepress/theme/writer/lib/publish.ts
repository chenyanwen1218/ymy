/* 占位：数据模块实现。把一篇稿子（文章 + 图片）一次提交到仓库 */
import type { CommitResult, LocalDraft, WriterBackend } from '../types'

export async function publishDraft(backend: WriterBackend, draft: LocalDraft): Promise<CommitResult> {
  void backend
  void draft
  throw new Error('还没实现')
}
