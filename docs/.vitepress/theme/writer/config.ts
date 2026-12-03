/* 写作台的固定路径和设置。由协调者维护 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import type { ThemeConfig } from '../types'
import type { WriterTarget } from './types'

/** 文章放在仓库的哪个文件夹 */
export const POSTS_DIR = 'docs/posts'
/** 网站的 public 文件夹（里面的文件按原路径发布） */
export const PUBLIC_DIR = 'docs/public'
/** 写作台上传的图片放在仓库的哪个文件夹 */
export const UPLOAD_DIR = 'docs/public/img/uploads'
/** 上传的图片在文章里写成什么路径 */
export const UPLOAD_PUBLIC = '/img/uploads'
/** 令牌存在浏览器 localStorage 里用的名字 */
export const TOKEN_STORAGE_KEY = 'blog-writer:token'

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
