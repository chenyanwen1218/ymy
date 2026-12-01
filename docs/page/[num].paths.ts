/* 首页分页：第 2 页起是 /page/2、/page/3……第 1 页就是首页 */
import { fileURLToPath } from 'node:url'
import blog from '../../blog.config'
import { countPublishedPosts } from '../.vitepress/utils/posts'

const srcDir = fileURLToPath(new URL('..', import.meta.url))

export default {
  paths() {
    const pages = Math.ceil(countPublishedPosts(srcDir) / Math.max(1, blog.postsPerPage))
    return Array.from({ length: Math.max(0, pages - 1) }, (_, i) => ({ params: { num: String(i + 2) } }))
  }
}
