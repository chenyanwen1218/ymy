/* 每个分类一个页面：/categories/<名字>。params.slug 用在网址里，params.name 是原来的名字 */
import { fileURLToPath } from 'node:url'
import { collectTerms } from '../.vitepress/utils/posts'
import { termSlug } from '../.vitepress/theme/types'

const srcDir = fileURLToPath(new URL('..', import.meta.url))

export default {
  paths() {
    const seen = new Set<string>()
    return collectTerms(srcDir, 'categories')
      .map((name) => ({ params: { slug: termSlug(name), name } }))
      .filter(({ params }) => !seen.has(params.slug) && seen.add(params.slug))
  }
}
