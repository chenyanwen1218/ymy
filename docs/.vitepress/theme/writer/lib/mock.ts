/* 占位：数据模块实现。在自己电脑上测试用的模拟仓库，数据存在浏览器里 */
import type { WriterBackend, WriterTarget } from '../types'

export function createMockBackend(target: WriterTarget, seed?: { path: string; text: string }[]): WriterBackend {
  void seed
  throw new Error('还没实现：' + target.repo)
}
