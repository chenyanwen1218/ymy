import { defineLoader } from 'vitepress'
import type { MomentBrief } from './types'
import { readMoments, truncate } from './read'

declare const data: MomentBrief[]
export { data }

/**
 * 最近 5 条即刻，只有文字，给首页的滚动条用（MomentsTicker.vue）。
 * 和 moments.data.ts 分开：首页只带这几条，不带全部即刻的正文。
 */
export default defineLoader({
  watch: ['../../../../data/moments/**/*.md'],
  async load(files: string[]): Promise<MomentBrief[]> {
    const list = await readMoments(files, false)
    return list.slice(0, 5).map((m) => {
      const brief: MomentBrief = {
        id: m.id,
        date: m.date,
        timestamp: m.timestamp,
        text: truncate(m.text, 60),
        photos: m.images.length
      }
      if (m.location) brief.location = m.location
      return brief
    })
  }
})
