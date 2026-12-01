/*
 * 把 nageoffer/ai-handbook 的文章导入到「AI 手册」栏目（docs/handbook/）。
 *
 * 用法（在项目根目录运行）：
 *   git clone --depth 1 https://github.com/nageoffer/ai-handbook.git ../ai-handbook
 *   node scripts/import-handbook.mjs ../ai-handbook
 *
 * 做的事情：
 * - 按原仓库 README 的目录确定每篇文章的标题、分组和顺序；
 * - 给每篇加上文章信息（front matter），写明出处、许可协议和这次做了哪些改动；
 * - 去掉正文开头和标题重复的一级标题；
 * - 把代码块以外会被当成网页标签的文字（比如 <relevant>）改成普通文字，否则构建会失败，
 *   也避免原文里的 <script> 之类的内容在你的网站上运行；
 * - 复制原仓库的 LICENSE，并写一份说明 docs/handbook/README.md。
 *
 * 注意：重新导入会覆盖 docs/handbook/ 里同名的文件，你在这些文件里做的修改会丢失。
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const REPO = 'nageoffer/ai-handbook'
const REPO_URL = `https://github.com/${REPO}`

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'docs', 'handbook')

const src = process.argv[2] && path.resolve(process.argv[2])
if (!src || !fs.existsSync(path.join(src, 'README.md')) || !fs.existsSync(path.join(src, 'docs'))) {
  console.log('用法：node scripts/import-handbook.mjs <ai-handbook 仓库所在的文件夹>')
  console.log(`先下载：git clone --depth 1 ${REPO_URL}.git ../ai-handbook`)
  process.exit(1)
}

/* ---------- 1. 读 README 的目录：分组、章节、标题、顺序 ---------- */
const PARTS = [
  { match: /入门导航/, name: '入门' },
  { match: /RAG 系列/, name: 'RAG 系列' },
  { match: /Agent 系列/, name: 'Agent 系列' },
  { match: /面试题库/, name: '面试题库' }
]

const readme = fs.readFileSync(path.join(src, 'README.md'), 'utf-8')
const toc = []
let part = null
let chapter = ''
for (const line of readme.split(/\r?\n/)) {
  const heading = line.match(/^#{2,3}\s+(.+)$/)
  if (heading) {
    const found = PARTS.find((p) => p.match.test(heading[1]))
    if (found) {
      part = found.name
      chapter = ''
    } else if (/^##\s/.test(line)) {
      part = null // 进入了「项目结构」「贡献」之类和文章无关的章节
    }
    continue
  }
  if (!part || !line.startsWith('|')) continue
  const chapterRow = line.match(/^\|\s*\*\*(.+?)\*\*\s*\|/)
  if (chapterRow) {
    chapter = chapterRow[1].trim()
    continue
  }
  const article = line.match(/^\|\s*\[([^\]]+)\]\(\.?\/?docs\/([^)]+\.md)\)/)
  if (article) toc.push({ title: article[1].trim(), file: article[2], part, chapter })
}

/* ---------- 2. 列出原仓库 docs/ 下所有文章 ---------- */
const srcDocs = path.join(src, 'docs')
const allFiles = fs
  .readdirSync(srcDocs, { recursive: true })
  .map((f) => String(f).split(path.sep).join('/'))
  .filter((f) => f.endsWith('.md'))

// 目录里没有列出的文章（比如面试题库的首页），放在同一个文件夹里已列出的文章前面
const ordered = [...toc]
for (const file of allFiles.sort()) {
  if (ordered.some((t) => t.file === file)) continue
  const dir = path.posix.dirname(file)
  const idx = ordered.findIndex((t) => path.posix.dirname(t.file) === dir)
  const sibling = ordered[idx]
  const entry = { title: '', file, part: sibling?.part ?? '其他', chapter: sibling?.chapter ?? '' }
  if (idx > -1) ordered.splice(idx, 0, entry)
  else ordered.push(entry)
}

/* ---------- 3. 正文处理 ---------- */
/** 逐行处理，跳过围栏代码块；行内代码原样保留，只处理普通文字 */
function transformText(md, fn) {
  const lines = md.split('\n')
  let fence = null
  return lines
    .map((line) => {
      if (fence) {
        const close = line.match(/^\s*(`{3,}|~{3,})\s*$/)
        if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null
        return line
      }
      const open = line.match(/^\s*(`{3,}|~{3,})/)
      if (open) {
        fence = open[1]
        return line
      }
      // 缩进 4 格的代码块也不动
      if (/^( {4}|\t)/.test(line) && !/^\s*([-*+]|\d+\.)\s/.test(line)) return line
      return line
        .split(/(`+[^`]*?`+)/)
        .map((part, i) => (i % 2 ? part : fn(part)))
        .join('')
    })
    .join('\n')
}

function escapeTags(md) {
  let count = 0
  const out = transformText(md, (text) =>
    text.replace(/<(\/?)([A-Za-z][A-Za-z0-9-]*)([^<>\n]*)>/g, (whole, slash, name, rest) => {
      // 保留 Markdown 自动链接 <https://...> 和 <someone@example.com>
      if (!slash && (rest.startsWith(':') || (/@/.test(name + rest) && !/\s/.test(rest)))) return whole
      count++
      return `&lt;${slash}${name}${rest}&gt;`
    })
  )
  return { md: out, count }
}

function hasMustache(md) {
  let found = false
  transformText(md, (text) => {
    if (text.includes('{{')) found = true
    return text
  })
  return found
}

function wordCount(md) {
  return md.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1\s*$/gm, '').length
}

/* ---------- 4. 写文件 ---------- */
let commit = ''
try {
  commit = execFileSync('git', ['-C', src, 'rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim()
} catch {}

fs.mkdirSync(outDir, { recursive: true })
const written = new Set()
const report = []

ordered.forEach((entry, i) => {
  let body = fs.readFileSync(path.join(srcDocs, entry.file), 'utf-8').replace(/\r\n/g, '\n')
  const changes = ['添加了文章开头的信息（标题、所属分组、出处）']

  // 原文开头的一级标题和页面标题重复，去掉
  const h1 = body.match(/^\s*#\s+(.+?)\s*#*\s*\n/)
  if (h1) {
    body = body.slice(h1[0].length)
    changes.push('去掉了正文开头和标题重复的一级标题')
  }
  const title = entry.title || h1?.[1] || path.posix.basename(entry.file, '.md')

  const escaped = escapeTags(body)
  body = escaped.md
  if (escaped.count) changes.push(`把 ${escaped.count} 处会被当成网页标签的文字改成了普通文字`)
  if (hasMustache(body)) console.warn(`注意：${entry.file} 的正文里有 {{，构建可能会失败，需要手动处理`)

  const fm = [
    '---',
    `title: ${JSON.stringify(title)}`,
    'handbook:',
    `  part: ${JSON.stringify(entry.part)}`,
    `  chapter: ${JSON.stringify(entry.chapter)}`,
    `  order: ${i + 1}`,
    'source:',
    `  name: ${JSON.stringify(REPO)}`,
    `  url: ${JSON.stringify(`${REPO_URL}/blob/main/docs/${entry.file}`)}`,
    '  license: "Apache-2.0"',
    '  changes:',
    ...changes.map((c) => `    - ${JSON.stringify(c)}`),
    '---',
    ''
  ].join('\n')

  const target = path.join(outDir, ...entry.file.split('/'))
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, fm + body.replace(/^\n+/, ''))
  written.add(entry.file)
  report.push({ file: entry.file, title, chars: wordCount(body), escaped: escaped.count })
})

// 复制许可协议，写一份说明（README.md 不会生成网页）
fs.copyFileSync(path.join(src, 'LICENSE'), path.join(outDir, 'LICENSE'))
const today = new Date().toISOString().slice(0, 10)
fs.writeFileSync(
  path.join(outDir, 'README.md'),
  `# AI 手册（转载）

这个文件夹里的文章转载自 [${REPO}](${REPO_URL})，原作者是 ${REPO} 的贡献者。
原文按 [Apache License 2.0](./LICENSE) 发布，许可协议全文见同一文件夹里的 LICENSE 文件。

- 导入日期：${today}
- 导入时原仓库的提交：${commit || '未知'}
- 共 ${written.size} 篇

## 转载时做的改动

每篇文章开头的 front matter 里，\`source.changes\` 列出了这篇文章具体改了什么，网页上每篇文章的开头也会显示。
所有文章都做了这件事：添加了文章开头的信息（标题、所属分组、出处）。部分文章还去掉了正文开头和标题重复的一级标题，
或者把代码块以外会被当成网页标签的文字改成了普通文字。正文内容没有改写。

## 同步原作者的更新

\`\`\`bash
git clone --depth 1 ${REPO_URL}.git ../ai-handbook
node scripts/import-handbook.mjs ../ai-handbook
\`\`\`

重新导入会覆盖这里同名的文件。原仓库删掉的文章不会自动删除，脚本会列出来。
`
)

// 以前导入过、但这次原仓库里已经没有的文章
const stale = []
for (const f of fs.readdirSync(outDir, { recursive: true }).map((f) => String(f).split(path.sep).join('/'))) {
  if (!f.endsWith('.md') || f === 'README.md' || written.has(f)) continue
  const text = fs.readFileSync(path.join(outDir, f), 'utf-8')
  if (text.includes(`name: ${JSON.stringify(REPO)}`)) stale.push(f)
}

console.log(`已导入 ${written.size} 篇到 docs/handbook/（原仓库提交 ${commit.slice(0, 7) || '未知'}）`)
for (const r of report) {
  console.log(`  ${String(r.chars).padStart(6)} 字符  ${r.escaped ? `转义 ${r.escaped} 处  ` : ''}${r.title}`)
}
if (stale.length) {
  console.log('下面这些文章原仓库里已经没有了，需要的话手动删除：')
  for (const f of stale) console.log('  docs/handbook/' + f)
}
