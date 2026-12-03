/* 写作台的设置：从 blog.config.ts 的 writer 读出要读写的仓库和分支。由协调者维护 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import type { ThemeConfig } from '../types'
import type { WriterTarget } from './types'

export * from './constants'

/** blog.config.ts 里 writer 那一段 */
export function useWriterTarget() {
  const { theme } = useData<ThemeConfig>()
  return computed<WriterTarget>(() => {
    const w = theme.value.writer
    const [owner = '', repo = ''] = (w?.repo ?? '').split('/')
    const branch = w?.branch || 'main'
    const siteUrl = (w?.siteUrl || theme.value.siteUrl || '').replace(/\/*$/, '/')
    return { owner, repo, branch, siteUrl, deploys: branch === 'main' }
  })
}

/** 在自己电脑上打开时（localhost）才允许用模拟仓库，线上网站不提供 */
export function isLocalHost() {
  return typeof location !== 'undefined' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
}
