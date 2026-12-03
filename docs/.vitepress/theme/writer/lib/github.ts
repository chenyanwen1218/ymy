/* 占位：数据模块实现。用 GitHub 接口读写仓库 */
import type { WriterBackend, WriterTarget } from '../types'

export function createGitHubBackend(target: WriterTarget, token: string): WriterBackend {
  void token
  throw new Error('还没实现：' + target.repo)
}
