/*
 * 「用本地测试仓库」时，拿博客里现有的文章原文当模拟仓库的初始内容。
 * 这个文件只在本地模式下用动态 import 加载；每篇文章也是单独的块，打开写作台时不会下载它们。
 *
 * 只在开发服务器（npm run dev）里读文章原文。正式构建时这里是空的：
 * 否则每篇文章（包括 draft: true、本来不会发布的草稿）的原文都会变成网站上的一个文件，别人能翻到。
 * 所以用构建好的网站（vitepress preview）测试时，本地测试仓库是空的，从新建文章开始。
 */
import { POSTS_DIR } from '../constants'

const files: Record<string, () => Promise<string>> = import.meta.env.DEV
  ? import.meta.glob<string>('../../../../posts/**/*.md', { query: '?raw', import: 'default' })
  : {}

export async function loadLocalSeed(): Promise<{ path: string; text: string }[]> {
  return Promise.all(
    Object.entries(files).map(async ([key, load]) => ({
      path: `${POSTS_DIR}/${key.replace(/^.*?\/posts\//, '')}`,
      text: await load()
    }))
  )
}
