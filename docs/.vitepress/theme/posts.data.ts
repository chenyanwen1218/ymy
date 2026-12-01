import { createContentLoader } from 'vitepress'
import type { PostData } from './types'
import { transformPosts } from '../utils/posts'

declare const data: PostData[]
export { data }

/** 所有文章的元数据（不含正文），按发布时间从新到旧排序 */
export default createContentLoader('posts/**/*.md', {
  includeSrc: true,
  transform: transformPosts
})
