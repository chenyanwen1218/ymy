/*
 * 正文编辑器的 Markdown 往返测试。用法（在仓库根目录）：
 *   node scripts/writer-tests/editor/roundtrip.test.ts
 *
 * 对 scripts/writer-fixtures/ 和 scripts/writer-tests/editor/samples/ 下的每篇文章（去掉 front matter 后的正文）：
 * 1. 读进编辑器再原样导出（没改动时编辑器走的路线），必须和原文一字不差；
 * 2. 整篇重新排版导出（改动过的块走的路线），用 VitePress 自己的 Markdown 渲染比较 HTML，必须一致；
 *    文字上的格式差异逐条写到系统临时文件夹的 writer-editor-roundtrip.txt；
 * 3. 重新排版的结果再读一遍、再导出，必须不变（不会越存越乱）；
 * 4. 改动一个段落后导出，其他块必须保持原文，渲染结果要等于「原文里只改这一段」的渲染结果。
 * 另外还检查编辑器里新写的几种内容（中文标点旁的加粗、相邻列表等）写成 Markdown 后博客显示是否正确。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createMarkdownRenderer } from 'vitepress'
import { getMarkdownIO } from '../../../docs/.vitepress/theme/writer/editor/md/io.ts'

const root = path.resolve(import.meta.dirname, '../../..')
const listMd = (dir: string) =>
  fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => path.join(dir, f))
const files = [...listMd(path.join(root, 'scripts/writer-fixtures')), ...listMd(path.join(import.meta.dirname, 'samples'))]

/** 去掉开头的 front matter（第一个 --- 到第二个 --- 之间） */
function stripFrontMatter(text: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  return m ? text.slice(m[0].length) : text
}

const md = await createMarkdownRenderer(
  path.join(root, 'docs'),
  // 和 docs/.vitepress/config.mts 里的 markdown 设置一致
  { math: true, image: { lazyLoading: true }, theme: { light: 'github-light', dark: 'github-dark' } },
  '/',
  { warn: () => {} },
)
const render = (src: string) => md.render(src, { path: path.join(root, 'docs/posts/test.md'), relativePath: 'posts/test.md', cleanUrls: true })

const BLOCK_TAGS =
  'p|ul|ol|li|div|h[1-6]|table|thead|tbody|tr|th|td|pre|blockquote|details|summary|hr|nav|mjx-container|script|style|figure'
/**
 * 比较 HTML 时：忽略空白差异；code-group 的随机 id 换成固定的；
 * HTML 实体换成它代表的字符（VitePress 会把原文里的 &copy; 原样输出，和直接写 © 在浏览器里显示一样）。
 * & < > " ' 这几个字符的实体不换，免得把真正的标签和转义过的文字混为一谈
 */
function normHtml(html: string): string {
  return html
    .replace(/&(?:#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g, (e) => {
      const ch = md.utils.unescapeAll(e)
      return ch === e || /[&<>"']/.test(ch) ? e : ch
    })
    .replace(/group-[A-Za-z0-9_-]{5}\b/g, 'group-X')
    .replace(/tab-[A-Za-z0-9_-]{7}\b/g, 'tab-X')
    .replace(/\s+/g, ' ')
    .replace(new RegExp(`\\s*(</?(?:${BLOCK_TAGS})\\b[^>]*>)\\s*`, 'g'), '$1')
    .trim()
}

function firstDiff(a: string, b: string): string {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return `\n    原文渲染：…${a.slice(Math.max(0, i - 120), i + 200)}\n    导出渲染：…${b.slice(Math.max(0, i - 120), i + 200)}`
}

/** 按行比较，列出不同的地方 */
function lineDiff(a: string, b: string): string[] {
  const x = a.split('\n')
  const y = b.split('\n')
  const n = x.length
  const m = y.length
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const hunks: string[] = []
  let i = 0
  let j = 0
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) {
      i++
      j++
      continue
    }
    const si = i
    const sj = j
    while ((i < n || j < m) && !(i < n && j < m && x[i] === y[j])) {
      if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) j++
      else i++
    }
    const del = x.slice(si, i).map((l) => `  - ${JSON.stringify(l)}`)
    const add = y.slice(sj, j).map((l) => `  + ${JSON.stringify(l)}`)
    hunks.push([`第 ${si + 1} 行：`, ...del, ...add].join('\n'))
  }
  return hunks
}

const io = getMarkdownIO()
const report: string[] = []
let failed = 0
const fail = (msg: string) => {
  failed++
  console.log('  ✗ ' + msg)
}

for (const file of files) {
  const name = path.relative(root, file).replace(/\\/g, '/')
  // Windows 上 git 检出时可能把换行换成 CRLF；仓库里（写作台从 GitHub 读到的）是 LF，按 LF 测
  const body = stripFrontMatter(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
  console.log(`\n${name}（${body.split('\n').length} 行）`)
  const { doc, source } = io.parse(body)
  if (!source) fail('分块没对上，没法保留原文')

  // 1. 没改动时原样导出
  const exact = io.serialize(doc, source)
  if (exact === body) console.log('  ✓ 没改动时导出和原文完全一致')
  else fail('没改动时导出和原文不一致' + firstDiff(body, exact))

  // 2. 整篇重新排版
  const fresh = io.serialize(doc, null)
  const htmlOrig = normHtml(render(body))
  const htmlFresh = normHtml(render(fresh))
  const hunks = lineDiff(body, fresh)
  if (htmlFresh === htmlOrig) console.log(`  ✓ 重新排版后博客渲染结果一致（文字格式差异 ${hunks.length} 处）`)
  else fail('重新排版后博客渲染结果不一致' + firstDiff(htmlOrig, htmlFresh))
  report.push(`==== ${name}：重新排版后的格式差异 ${hunks.length} 处 ====`, ...hunks, '')

  // 3. 再读一遍再导出不变
  const again = io.serialize(io.parse(fresh).doc, null)
  if (again === fresh) console.log('  ✓ 重新排版的结果再读再写不变')
  else fail('重新排版的结果再读再写变了' + firstDiff(fresh, again))

  // 4. 改一个段落
  if (source) {
    const paraIndexes: number[] = []
    doc.forEach((n, _o, i) => {
      if (n.type.name === 'paragraph' && n.textContent.trim()) paraIndexes.push(i)
    })
    const picks = [paraIndexes[0], paraIndexes[Math.floor(paraIndexes.length / 2)], paraIndexes[paraIndexes.length - 1]].filter(
      (v, i, a) => v !== undefined && a.indexOf(v) === i,
    )
    let ok = true
    for (const k of picks) {
      const para = doc.child(k)
      const edited = para.copy(para.content.addToEnd(doc.type.schema.text('（改）')))
      const children: any[] = []
      doc.forEach((n, _o, i) => children.push(i === k ? edited : n))
      const newDoc = doc.type.create(doc.attrs, children)
      const out = io.serialize(newDoc, source)
      // 其他块保持原文，按顺序出现
      let at = 0
      for (let j = 0; j < source.raws.length; j++) {
        if (j === k || !source.raws[j]) continue
        const found = out.indexOf(source.raws[j]!, at)
        if (found === -1) {
          ok = false
          fail(`改第 ${k + 1} 块后，第 ${j + 1} 块没有保持原文`)
          break
        }
        at = found + source.raws[j]!.length
      }
      // 渲染结果等于「原文里只在这一段末尾加字」
      const editedOriginal = body.replace(source.raws[k]!, () => source.raws[k]! + '（改）')
      if (normHtml(render(out)) !== normHtml(render(editedOriginal))) {
        ok = false
        fail(`改第 ${k + 1} 块后渲染结果不对` + firstDiff(normHtml(render(editedOriginal)), normHtml(render(out))))
      }
    }
    if (ok) console.log(`  ✓ 改动一个段落后其他块保持原文（试了 ${picks.length} 处）`)
  }
}

/* 编辑器里新写的内容 */
console.log('\n编辑器里新写的内容')
const t = (text: string, marks: string[] = [], attrs: Record<string, any> = {}) => ({
  type: 'text',
  text,
  marks: marks.map((m) => ({ type: m, attrs: m === 'link' ? attrs : undefined })),
})
const p = (...content: any[]) => ({ type: 'paragraph', content })
const li = (...content: any[]) => ({ type: 'listItem', content })
const cases: {
  name: string
  /** 编辑器里的内容 */
  doc?: any[]
  /** 或者：一段 Markdown，读进来以后要带这些标记，重新写出来要和原来一样 */
  input?: string
  marks?: string[]
  html?: string[]
  md?: string[]
}[] = [
  { name: '中文标点旁的加粗', doc: [p(t('注意：', ['bold']), t('这里'))], html: ['<strong>注意：</strong>这里'] },
  { name: '普通加粗用 **', doc: [p(t('前'), t('粗体', ['bold']), t('后'))], md: ['前**粗体**后'], html: ['<strong>粗体</strong>'] },
  { name: '加粗末尾的空格移到外面', doc: [p(t('粗 ', ['bold']), t('后'))], md: ['**粗** 后'] },
  {
    name: '相邻两个无序列表不会合并',
    doc: [{ type: 'bulletList', content: [li(p(t('一')))] }, { type: 'bulletList', content: [li(p(t('二')))] }],
    html: ['</ul><ul>'],
  },
  {
    name: '相邻两个有序列表不会合并',
    doc: [{ type: 'orderedList', content: [li(p(t('一')))] }, { type: 'orderedList', content: [li(p(t('二')))] }],
    html: ['</ol><ol>'],
  },
  { name: '行首的「1. 」不会变成列表', doc: [p(t('1. 不是列表'))], html: ['<p>1. 不是列表</p>'] },
  { name: '行首的「# 」不会变成标题', doc: [p(t('# 不是标题'))], html: ['<p># 不是标题</p>'] },
  { name: '行首的「- 」「> 」', doc: [p(t('- 不是列表')), p(t('> 不是引用'))], html: ['<p>- 不是列表</p>', '<p>&gt; 不是引用</p>'] },
  { name: '文字里的 $ 不会变成公式', doc: [p(t('价格 $5 和 $6'))], html: ['价格 $5 和 $6'] },
  { name: '文字里的 * _ ` [ ] 原样显示', doc: [p(t('a*b*c _d_ `e` [f](g)'))], html: ['a*b*c _d_ `e` [f](g)'] },
  { name: 'snake_case 不加多余的反斜杠', doc: [p(t('snake_case 和 a_b_c'))], md: ['snake_case 和 a_b_c'] },
  {
    name: '链接里的行内代码',
    doc: [p(t('npm run dev', ['link', 'code'], { href: 'https://x.com' }))],
    html: ['<code>npm run dev</code></a>'],
  },
  {
    name: '表格里的竖线和换行',
    doc: [
      {
        type: 'table',
        content: [
          { type: 'tableRow', content: [{ type: 'tableHeader', content: [p(t('甲'))] }, { type: 'tableHeader', content: [p(t('乙'))] }] },
          {
            type: 'tableRow',
            content: [
              { type: 'tableCell', content: [p(t('a|b'), { type: 'hardBreak' }, t('c'))] },
              { type: 'tableCell', content: [p(t('x|y', ['code']))] },
            ],
          },
        ],
      },
    ],
    html: ['<td>a|b<br>c</td>', '<code>x|y</code>'],
  },
  {
    name: '提示块里套提示块',
    doc: [
      {
        type: 'callout',
        attrs: { kind: 'tip', title: '外' },
        content: [p(t('外层')), { type: 'callout', attrs: { kind: 'warning', title: '内' }, content: [p(t('内层'))] }, p(t('外层结尾'))],
      },
    ],
    html: ['<div class="warning custom-block"><p class="custom-block-title">内</p><p>内层</p></div><p>外层结尾</p></div>'],
  },
  {
    name: '折叠块',
    doc: [{ type: 'callout', attrs: { kind: 'details', title: '点我' }, content: [p(t('内容'))] }],
    html: ['<details class="details custom-block"><summary>点我</summary><p>内容</p></details>'],
  },
  { name: '标题末尾的 #', doc: [{ type: 'heading', attrs: { level: 2 }, content: [t('排名 #')] }], html: ['排名 #'] },
  {
    name: '公式',
    doc: [p(t('行内 '), { type: 'mathInline', attrs: { latex: 'x^2' } }, t(' 结束')), { type: 'mathBlock', attrs: { latex: '\\frac{1}{2}' } }],
    html: ['<mjx-container', 'display="true"'],
    md: ['$x^2$', '$$\n\\frac{1}{2}\n$$'],
  },
  // ** 紧挨着 $（标点）又紧跟汉字时不生效，要用 <strong>
  { name: '加粗的公式', doc: [p({ type: 'mathInline', attrs: { latex: 'x' }, marks: [{ type: 'bold' }] }, t('后'))], html: ['<strong><mjx-container'] },
  { name: '加粗的链接紧跟汉字', doc: [p(t('看'), t('文档', ['link', 'bold'], { href: 'https://x.com' }), t('吧'))], html: ['<strong>文档</strong></a>吧'] },
  { name: '又粗又斜', doc: [p(t('前'), t('粗斜', ['bold', 'italic']), t('后'))], md: ['前***粗斜***后'], html: ['<em><strong>粗斜</strong></em>'] },
  { name: '又粗又斜紧挨标点', doc: [p(t('前'), t('粗斜：', ['bold', 'italic']), t('后'))], html: ['<strong><em>粗斜：</em></strong>后'] },
  { name: '读回 <strong> 写法时是加粗', input: '看<strong>注意：</strong>后面\n', marks: ['bold'] },
  { name: '读回 ***又粗又斜***', input: '前***粗斜***后\n', marks: ['bold', 'italic'] },
  { name: '读回 <em> 和 <s>', input: '前<em>斜：</em>中<s>删：</s>后\n', marks: ['italic', 'strike'] },
  { name: '粗体后面紧跟斜体', doc: [p(t('粗', ['bold']), t('斜', ['italic']))], html: ['<strong>粗</strong><em>斜</em>'] },
  { name: '感叹号后面跟链接', doc: [p(t('好！'), t('链接', ['link'], { href: '/a' })), p(t('Hi!'), t('x', ['link'], { href: '/b' }))], html: ['好！<a href="/a">链接</a>', 'Hi!<a href="/b">x</a>'] },
  { name: '反斜杠后面跟加粗', doc: [p(t('C:\\'), t('粗', ['bold']))], html: ['C:\\<strong>粗</strong>'] },
  {
    name: '直接写的网址',
    doc: [p(t('看 '), t('https://x.com/a', ['link'], { href: 'https://x.com/a', autolink: 'bare' }), t(' 和'), t('https://y.com', ['link'], { href: 'https://y.com', autolink: 'bare' }), t('吧'))],
    md: ['看 https://x.com/a 和<https://y.com>吧'],
  },
  {
    name: '代码块里有 ```',
    doc: [{ type: 'codeBlock', attrs: { language: 'md' }, content: [t('```js\nx\n```')] }],
    md: ['````md\n```js\nx\n```\n````'],
  },
  {
    name: '从 3 开始的有序列表',
    doc: [{ type: 'orderedList', attrs: { start: 3 }, content: [li(p(t('三'))), li(p(t('四')))] }],
    html: ['<ol start="3">'],
  },
  { name: '摘要分隔', doc: [p(t('摘要')), { type: 'moreMarker' }, p(t('正文'))], md: ['摘要\n\n<!-- more -->\n\n正文'] },
  {
    name: '图片说明里有方括号',
    doc: [{ type: 'image', attrs: { src: '/img/a b.webp', alt: '图 [1]' } }],
    html: ['alt="图 [1]"', 'src="/img/a b.webp"'],
  },
  { name: '正在上传的图片不写进去', doc: [p(t('前')), { type: 'image', attrs: { src: 'blob:x', uploadId: 'u1' } }, p(t('后'))], md: ['前\n\n后\n'] },
]
for (const c of cases) {
  const doc = c.input ? io.parse(c.input).doc : io.schema.nodeFromJSON({ type: 'doc', content: c.doc })
  const out = io.serialize(doc, null)
  const html = normHtml(render(out))
  const problems: string[] = []
  if (c.input) {
    const found = new Set<string>()
    doc.descendants((node) => {
      node.marks.forEach((m) => found.add(m.type.name))
    })
    for (const m of c.marks ?? []) if (!found.has(m)) problems.push(`读进来没有 ${m} 标记`)
    if (out !== c.input) problems.push('重新写出来和原来不一样')
    if (html !== normHtml(render(c.input))) problems.push('渲染结果和原来不一样')
  }
  for (const s of c.md ?? []) if (!out.includes(s)) problems.push(`Markdown 里没有 ${JSON.stringify(s)}`)
  for (const s of c.html ?? []) if (!html.includes(normHtml(s))) problems.push(`渲染结果里没有 ${JSON.stringify(s)}`)
  if (problems.length) fail(`${c.name}：${problems.join('；')}\n    Markdown：${JSON.stringify(out)}\n    渲染：${html.slice(0, 400)}`)
  else console.log(`  ✓ ${c.name}`)
}

const reportFile = path.join(os.tmpdir(), 'writer-editor-roundtrip.txt')
fs.writeFileSync(reportFile, report.join('\n'))
console.log(`\n格式差异明细：${reportFile}`)
console.log(failed ? `\n有 ${failed} 项没通过` : '\n全部通过')
process.exit(failed ? 1 : 0)
