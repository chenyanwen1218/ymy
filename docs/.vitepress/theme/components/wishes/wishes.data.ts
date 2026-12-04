import fs from 'node:fs'
import { defineLoader } from 'vitepress'
import type { Wish } from './wishes'
import { parseWishes, toWish } from './wishesYaml'

declare const data: Wish[]
export { data }

/** 网站构建时读 docs/data/wishes.yml，顺序和文件里一样。没有这个文件时是空的清单 */
export default defineLoader({
  watch: ['../../../../data/wishes.yml'],
  load([file]): Wish[] {
    if (!file) return []
    try {
      return parseWishes(fs.readFileSync(file, 'utf8')).map(toWish)
    } catch (e) {
      throw new Error(`docs/data/wishes.yml ${(e as Error).message}`)
    }
  }
})
