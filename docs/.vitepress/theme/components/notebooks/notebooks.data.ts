/*
 * 笔记本首页用的数据：每本的名字、封面、页数、日期。
 * 每个页面都会带上这份数据，所以不放页面列表；一本笔记本的页由 docs/notebooks/[slug].paths.ts 放进它自己的页面。
 */
import { readNotebookFiles } from './readNotebooks'
import { summarize, type NotebookIndexData } from './notebook'

declare const data: NotebookIndexData
export { data }

export default {
  // 相对这个文件：docs/data/notebooks/*.yml
  watch: ['../../../../data/notebooks/*.yml'],
  load(files: string[]): NotebookIndexData {
    return { notebooks: readNotebookFiles([...files].sort()).map(summarize) }
  }
}
