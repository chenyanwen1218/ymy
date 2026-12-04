import { defineLoader } from 'vitepress'
import type { MomentData } from './types'
import { readMoments } from './read'

declare const data: MomentData[]
export { data }

/** 全部即刻（docs/data/moments 下的 .md），按时间从新到旧。文件格式见 read.ts 开头 */
export default defineLoader({
  watch: ['../../../../data/moments/**/*.md'],
  async load(files: string[]): Promise<MomentData[]> {
    // 纯文字只有首页滚动条用，这里不带，页面上少下载一点
    return (await readMoments(files)).map(({ text: _text, ...m }) => m)
  }
})
