import fs from 'node:fs'
import { defineLoader } from 'vitepress'

declare const data: string
export { data }

/**
 * 网站构建时 docs/data/wishes.yml 的原文。只在博主模式下用（actions.ts 按需加载，访客不会下载）：
 * 仓库里还没有这个文件时（例如本地模拟仓库），拿它当底稿来改。
 */
export default defineLoader({
  watch: ['../../../../data/wishes.yml'],
  load([file]): string {
    return file ? fs.readFileSync(file, 'utf8') : ''
  }
})
