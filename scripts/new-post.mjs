/*
 * 新建文章：npm run new 文章标题
 * 在 docs/posts/ 下新建一个 .md 文件，里面写好 front matter 模板。已有的文件不会被覆盖。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const postsDir = path.join(root, 'docs', 'posts')

const title = process.argv.slice(2).join(' ').trim()
if (!title) {
  console.log('用法：npm run new 文章标题')
  console.log('例如：npm run new 我的第一篇笔记')
  process.exit(1)
}

const pad = (n) => String(n).padStart(2, '0')
const now = new Date()
const ymd = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
const hms = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`

// 文件名就是网址，只用英文和数字：标题里有英文单词（至少两个字母）就用它们，否则用日期时间
const words = title.match(/[A-Za-z0-9]+/g) ?? []
const slug = words.some((w) => /[A-Za-z]{2,}/.test(w))
  ? words.join('-').toLowerCase().slice(0, 60).replace(/-+$/, '')
  : `post-${ymd.replace(/-/g, '')}-${pad(now.getHours())}${pad(now.getMinutes())}`

const content = `---
title: '${title.replace(/'/g, "''")}'
date: ${ymd} ${hms}
tags: []
categories: []
description: ''
---

在这里开始写正文
`

fs.mkdirSync(postsDir, { recursive: true })
let file
for (let n = 1; ; n++) {
  file = path.join(postsDir, `${slug}${n > 1 ? `-${n}` : ''}.md`)
  try {
    // wx：文件已存在时报错，绝不覆盖
    fs.writeFileSync(file, content, { flag: 'wx' })
    break
  } catch (err) {
    if (err.code !== 'EEXIST') throw err
  }
}

const rel = path.relative(root, file).split(path.sep).join('/')
console.log(`已新建文章：${rel}`)
console.log('打开这个文件写正文，运行 npm run dev 可以边写边预览。')
