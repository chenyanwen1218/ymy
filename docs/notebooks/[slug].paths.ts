/*
 * 每本手写笔记本一个页面：/notebooks/<网址名>，数据来自 docs/data/notebooks/<网址名>.yml。
 * params.notebook 是整本（页面列表只放在这本自己的页面里），params.title 是笔记本的名字。
 */
import { fileURLToPath } from 'node:url'
import { readNotebooksDir } from '../.vitepress/theme/components/notebooks/readNotebooks'

const dir = fileURLToPath(new URL('../data/notebooks', import.meta.url))

export default {
  paths() {
    return readNotebooksDir(dir).map((notebook) => ({ params: { slug: notebook.slug, title: notebook.title, notebook } }))
  }
}
