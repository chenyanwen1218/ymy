/* front matter 的读写。运行：node scripts/writer-tests/frontmatter.test.ts */
import { FIXTURES, lib } from './_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const fm: typeof import('../../docs/.vitepress/theme/writer/lib/frontmatter.ts') = await import(lib('frontmatter'))
const { WriterError }: typeof import('../../docs/.vitepress/theme/writer/types.ts') = await import(lib('../types'))
const { parsePost, serializePost, emptyMeta, normalizeDate } = fm

type Post = ReturnType<typeof parsePost>

const fixtures = fs
  .readdirSync(FIXTURES)
  .filter((f) => f.endsWith('.md'))
  .map((name) => ({ name, text: fs.readFileSync(new URL(name, FIXTURES), 'utf8').replace(/\r/g, '') }))
const fixture = (name: string) => fixtures.find((f) => f.name === name)!.text

const clone = (p: Post): Post => structuredClone(p)
const edit = (text: string, change: (p: Post) => void) => {
  const p = clone(parsePost(text))
  change(p)
  return serializePost(p, text)
}
/** 两段文字逐行比较：原文里没了的行、新文里多出来的行 */
function lineDiff(before: string, after: string) {
  const a = before.split('\n')
  const b = after.split('\n')
  const removed = a.filter((l) => !b.includes(l))
  const added = b.filter((l) => !a.includes(l))
  return { removed, added }
}
const frontOf = (text: string) => text.split('\n---\n')[0] + '\n---\n'
const bodyOf = (text: string) => text.slice(frontOf(text).length)

test('所有样本：serializePost(parsePost(text), text) 和原文完全一样', () => {
  assert.ok(fixtures.length >= 5)
  for (const { name, text } of fixtures) {
    assert.equal(serializePost(parsePost(text), text), text, name)
  }
})

test('解析样本：认识的字段进 meta，其他进 extra，正文不含 front matter', () => {
  const hw = parsePost(fixture('hello-world.md'))
  assert.deepEqual(hw.meta, {
    title: '你好，博客！写作说明',
    date: '2026-11-30 10:00:00',
    updated: '2026-11-30 12:00:00',
    tags: ['博客', '使用说明'],
    categories: ['随笔'],
    sticky: 1,
    draft: false,
    comments: true
  })
  assert.deepEqual(hw.extra, {})
  assert.ok(hw.body.startsWith('欢迎来到我的博客！'))
  assert.ok(hw.body.endsWith('学而不思则罔，思而不学则殆。'))

  const pe = parsePost(fixture('prompt-engineering.md'))
  assert.equal(pe.meta.title, '03、好 Prompt vs 烂 Prompt 写法对比')
  assert.equal(pe.meta.date, '')
  assert.deepEqual(Object.keys(pe.extra), ['handbook', 'source'])
  assert.deepEqual(pe.extra.handbook, { part: 'RAG 系列', chapter: '第一部分：大模型基础', order: 4 })
  assert.ok(pe.body.startsWith('上一篇咱们搞清楚了'))

  const about = parsePost(fixture('about.md'))
  assert.equal(about.meta.cover, '/img/covers/cover-6.webp')
  assert.equal(about.meta.date, '')
})

test('改标题：只有标题那一行变了', () => {
  const text = fixture('hello-world.md')
  const out = edit(text, (p) => (p.meta.title = '新的标题'))
  assert.deepEqual(lineDiff(text, out), { removed: ['title: 你好，博客！写作说明'], added: ['title: 新的标题'] })
  assert.equal(out.split('\n').length, text.split('\n').length)
})

test('改标题：原来带双引号的继续带双引号，嵌套的字段一字不差', () => {
  const text = fixture('prompt-engineering.md')
  const out = edit(text, (p) => (p.meta.title = '04、新标题'))
  assert.deepEqual(lineDiff(text, out), {
    removed: ['title: "03、好 Prompt vs 烂 Prompt 写法对比"'],
    added: ['title: "04、新标题"']
  })
})

test('加标签：行内数组里加一项', () => {
  const text = fixture('hello-world.md')
  const out = edit(text, (p) => p.meta.tags.push('新标签'))
  assert.deepEqual(lineDiff(text, out), { removed: ['tags: [博客, 使用说明]'], added: ['tags: [博客, 使用说明, 新标签]'] })
})

test('加标签：原来没有 tags 的，插在固定顺序的位置', () => {
  const text = fixture('prompt-engineering.md')
  const out = edit(text, (p) => (p.meta.tags = ['RAG', '提示词']))
  const lines = out.split('\n')
  assert.equal(lines[1], 'title: "03、好 Prompt vs 烂 Prompt 写法对比"')
  assert.equal(lines[2], 'tags: [RAG, 提示词]')
  assert.equal(lines[3], 'handbook:')
  assert.deepEqual(lineDiff(text, out), { removed: [], added: ['tags: [RAG, 提示词]'] })
})

test('清空 updated：那一行删掉，其他不变', () => {
  const text = fixture('hello-world.md')
  const out = edit(text, (p) => (p.meta.updated = undefined))
  assert.deepEqual(lineDiff(text, out), { removed: ['updated: 2026-11-30 12:00:00'], added: [] })
  assert.equal(out, text.replace('updated: 2026-11-30 12:00:00\n', ''))
  // 改成空字符串也一样
  assert.equal(edit(text, (p) => (p.meta.updated = '')), out)
})

test('加封面：插在 categories 后面、sticky 前面', () => {
  const text = fixture('hello-world.md')
  const out = edit(text, (p) => (p.meta.cover = '/img/uploads/2026/12/abc12345.webp'))
  assert.equal(out, text.replace('categories: [随笔]\n', 'categories: [随笔]\ncover: /img/uploads/2026/12/abc12345.webp\n'))
})

test('打开草稿：最后加一行 draft: true；关掉后又删掉', () => {
  const text = fixture('hello-world.md')
  const on = edit(text, (p) => (p.meta.draft = true))
  assert.equal(on, text.replace('sticky: 1\n', 'sticky: 1\ndraft: true\n'))
  const off = edit(on, (p) => (p.meta.draft = false))
  assert.equal(off, text)
})

test('一次改好几处：没改的字段和正文一字不差', () => {
  const text = fixture('hello-world.md')
  const out = edit(text, (p) => {
    p.meta.title = '新标题'
    p.meta.tags.push('新标签')
    p.meta.updated = undefined
    p.meta.cover = '/img/uploads/2026/12/abc12345.webp'
    p.meta.draft = true
  })
  assert.equal(
    frontOf(out),
    [
      '---',
      'title: 新标题',
      'date: 2026-11-30 10:00:00',
      'tags: [博客, 使用说明, 新标签]',
      'categories: [随笔]',
      'cover: /img/uploads/2026/12/abc12345.webp',
      'sticky: 1',
      'draft: true',
      '---',
      ''
    ].join('\n')
  )
  assert.equal(bodyOf(out), bodyOf(text))
})

test('原来就有的 draft: false、comments: true 这类写法，没改就保持不动', () => {
  const text = '---\ntitle: 甲\ndraft: false\ncomments: true\nsticky: 0\n---\n\n正文\n'
  assert.equal(serializePost(parsePost(text), text), text)
  const out = edit(text, (p) => (p.meta.title = '乙'))
  assert.equal(out, text.replace('title: 甲', 'title: 乙'))
  // 改成非默认值就写上，改回默认值就删掉
  assert.equal(edit(text, (p) => (p.meta.comments = false)), text.replace('comments: true', 'comments: false'))
  const closed = '---\ntitle: 甲\ncomments: false\n---\n\n正文\n'
  assert.equal(edit(closed, (p) => (p.meta.comments = true)), '---\ntitle: 甲\n---\n\n正文\n')
})

test('行尾注释、冒号后的空格、空行、注释行都保持原样', () => {
  const text = [
    '---',
    '# 文章信息',
    'title:   带注释的文章',
    'date: 2026-11-30 10:00:00   # 发布时间',
    '',
    '# 下面是分类',
    'categories:',
    '- 随笔',
    '- 杂谈',
    'sticky: 1 # 置顶',
    '---',
    '',
    '正文',
    ''
  ].join('\n')
  assert.equal(serializePost(parsePost(text), text), text)
  const out = edit(text, (p) => {
    p.meta.date = '2026-12-01T08:30'
    p.meta.categories.push('新分类')
    p.meta.sticky = undefined
  })
  assert.equal(
    out,
    [
      '---',
      '# 文章信息',
      'title:   带注释的文章',
      'date: 2026-12-01 08:30:00   # 发布时间',
      '',
      '# 下面是分类',
      'categories:',
      '- 随笔',
      '- 杂谈',
      '- 新分类',
      '---',
      '',
      '正文',
      ''
    ].join('\n')
  )
})

test('npm run new 的模板：tags: [] 加标签，description: \'\' 没改就不动', () => {
  const text = "---\ntitle: '我的第一篇笔记'\ndate: 2026-12-03 10:00:00\ntags: []\ncategories: []\ndescription: ''\n---\n\n在这里开始写正文\n"
  assert.equal(serializePost(parsePost(text), text), text)
  const out = edit(text, (p) => {
    p.meta.tags = ['Vue']
    p.meta.title = "我的 'Vue' 笔记"
  })
  assert.equal(out, text.replace('tags: []', 'tags: [Vue]').replace("title: '我的第一篇笔记'", "title: '我的 ''Vue'' 笔记'"))
})

test('分类写成单数 category：读得出来，改的时候改原来那个键', () => {
  const text = '---\ntitle: 甲\ncategory: 随笔\n---\n\n正文\n'
  const p = parsePost(text)
  assert.deepEqual(p.meta.categories, ['随笔'])
  assert.deepEqual(p.extra, {})
  assert.equal(edit(text, (x) => (x.meta.categories = ['笔记'])), text.replace('category: 随笔', 'category: 笔记'))
  assert.equal(edit(text, (x) => (x.meta.categories = ['随笔', '笔记'])), text.replace('category: 随笔', 'category: [随笔, 笔记]'))
})

test('tags 写成单个字符串也认识', () => {
  const p = parsePost('---\ntitle: 甲\ntags: 前端\n---\n正文')
  assert.deepEqual(p.meta.tags, ['前端'])
})

test('extra 字段：改一个只动那几行，删掉的去掉，新加的放最后', () => {
  const text = fixture('prompt-engineering.md')
  const changed = edit(text, (p) => ((p.extra.handbook as Record<string, unknown>).order = 5))
  assert.deepEqual(lineDiff(text, changed), { removed: ['  order: 4'], added: ['  order: 5'] })
  const removed = edit(text, (p) => delete p.extra.source)
  assert.equal(frontOf(removed), frontOf(text).replace(/source:\n(?: .*\n)+/, ''))
  const added = edit(text, (p) => (p.extra.aliases = ['a', 'b']))
  assert.equal(frontOf(added), frontOf(text).replace(/\n---\n$/, '\naliases:\n  - a\n  - b\n---\n'))
  // 4 个空格缩进的嵌套对象，改了以后还是 4 个空格
  const four = '---\ntitle: 甲\nhandbook:\n    part: "RAG 系列"\n    order: 4\n---\n\n正文\n'
  const out4 = edit(four, (p) => ((p.extra.handbook as Record<string, unknown>).order = 5))
  assert.equal(out4, four.replace('order: 4', 'order: 5'))
})

test('新文章：生成的格式和示例文章一样', () => {
  for (const name of ['hello-world.md', 'javascript-closure.md']) {
    const text = fixture(name)
    assert.equal(serializePost(parsePost(text)), text, name)
  }
  const post: Post = {
    meta: { ...emptyMeta(new Date(2026, 11, 3, 10, 0, 0)), title: 'Vue 3 入门', tags: ['Vue', '前端'], categories: ['学习笔记'] },
    extra: {},
    body: '\n\n## 开始\n\n正文\n\n\n'
  }
  assert.equal(
    serializePost(post),
    '---\ntitle: Vue 3 入门\ndate: 2026-12-03 10:00:00\ntags: [Vue, 前端]\ncategories: [学习笔记]\n---\n\n## 开始\n\n正文\n'
  )
})

test('新文章：所有字段的顺序，默认值和空值不写', () => {
  const post: Post = {
    meta: {
      title: '甲',
      date: '2026-12-03 10:00:00',
      updated: '2026-12-04 11:00:00',
      tags: ['a'],
      categories: ['b'],
      cover: '/img/x.webp',
      description: '一句话简介',
      sticky: 2,
      draft: true,
      comments: false
    },
    extra: { license: 'CC BY 4.0' },
    body: '正文'
  }
  assert.equal(
    serializePost(post),
    '---\ntitle: 甲\ndate: 2026-12-03 10:00:00\nupdated: 2026-12-04 11:00:00\ntags: [a]\ncategories: [b]\ncover: /img/x.webp\ndescription: 一句话简介\nsticky: 2\ndraft: true\ncomments: false\nlicense: CC BY 4.0\n---\n\n正文\n'
  )
  const plain: Post = { meta: { ...post.meta, updated: '', cover: '', description: '', sticky: 0, draft: false, comments: true, tags: [], categories: [] }, extra: {}, body: '正文' }
  assert.equal(serializePost(plain), '---\ntitle: 甲\ndate: 2026-12-03 10:00:00\n---\n\n正文\n')
})

test('需要引号的值会加引号；长简介不折行', () => {
  const long = 'This is a long English description that goes well past eighty characters so yaml would normally fold it.'
  const post: Post = {
    meta: { ...emptyMeta(new Date(2026, 11, 3, 10, 0, 0)), title: '标题: 带冒号 #号', tags: ['2026-12-03', 'a, b', '123'], description: long },
    extra: {},
    body: '正文'
  }
  const out = serializePost(post)
  assert.match(out, /^title: "标题: 带冒号 #号"$/m)
  assert.match(out, /^tags: \["2026-12-03", "a, b", "123"\]$/m)
  assert.match(out, new RegExp(`^description: ${long}$`, 'm'))
  assert.deepEqual(parsePost(out).meta.tags, ['2026-12-03', 'a, b', '123'])
})

test('Windows 换行 \\r\\n 的输入', () => {
  const text = fixture('hello-world.md')
  const crlf = text.replace(/\n/g, '\r\n')
  const p = parsePost(crlf)
  assert.equal(p.meta.title, '你好，博客！写作说明')
  assert.equal(p.meta.date, '2026-11-30 10:00:00')
  assert.ok(!p.body.includes('\r'))
  assert.equal(serializePost(p, crlf), text)
  const out = edit(crlf, (x) => (x.meta.title = '新标题'))
  assert.equal(out, text.replace('title: 你好，博客！写作说明', 'title: 新标题'))
})

test('没有 front matter 的输入：meta 用默认值，正文是全文', () => {
  const text = '## 小标题\n\n只有正文，没有开头的信息。\n'
  const p = parsePost(text)
  assert.equal(p.body, '## 小标题\n\n只有正文，没有开头的信息。')
  assert.equal(p.meta.title, '')
  assert.match(p.meta.date, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  assert.deepEqual([p.meta.tags, p.meta.categories, p.meta.draft, p.meta.comments], [[], [], false, true])
  assert.deepEqual(p.extra, {})
  p.meta.title = '补上标题'
  p.meta.date = '2026-12-03 10:00:00'
  assert.equal(serializePost(p, text), '---\ntitle: 补上标题\ndate: 2026-12-03 10:00:00\n---\n\n## 小标题\n\n只有正文，没有开头的信息。\n')
  // 正文里的 --- 分隔线不会被当成 front matter
  const hr = parsePost('正文\n\n---\n\n后半段\n')
  assert.equal(hr.body, '正文\n\n---\n\n后半段')
})

test('正文改了：front matter 后面空一行，文件以一个换行结尾；原来紧挨着的继续紧挨着', () => {
  const text = fixture('hello-world.md')
  const out = edit(text, (p) => (p.body = '\n\n\n新的正文\n\n\n\n'))
  assert.equal(bodyOf(out), '\n新的正文\n')
  const pe = fixture('prompt-engineering.md')
  const out2 = edit(pe, (p) => (p.body = '新的正文'))
  assert.ok(out2.endsWith('\n---\n新的正文\n'))
})

test('改过一次再按同样的内容保存，结果不变', () => {
  for (const { name, text } of fixtures) {
    const p = clone(parsePost(text))
    p.meta.title = '改过的标题'
    p.meta.tags = [...p.meta.tags, '新标签']
    p.meta.draft = true
    const once = serializePost(p, text)
    assert.equal(serializePost(p, once), once, name)
    assert.deepEqual(parsePost(once).meta, { ...p.meta }, name)
  }
})

test('少见的写法（整段写成 {...}）退回整段重写，内容仍然正确', () => {
  const text = '---\n{title: 甲, date: 2026-11-30 10:00:00, tags: [a]}\n---\n\n正文\n'
  assert.equal(serializePost(parsePost(text), text), text)
  const out = edit(text, (p) => {
    p.meta.title = '乙'
    p.meta.cover = '/img/c.webp'
  })
  const back = parsePost(out)
  assert.equal(back.meta.title, '乙')
  assert.equal(back.meta.cover, '/img/c.webp')
  assert.equal(back.meta.date, '2026-11-30 10:00:00')
  assert.deepEqual(back.meta.tags, ['a'])
  assert.equal(back.body, '正文')
})

test('front matter 写错时抛 WriterError', () => {
  assert.throws(() => parsePost('---\ntitle: [没关上\n---\n正文'), (e: unknown) => e instanceof WriterError && /front matter/.test(e.message))
  assert.throws(() => parsePost('---\n- 列表\n---\n正文'), WriterError)
})

test('日期：各种写法统一成 YYYY-MM-DD HH:mm:ss，不做时区换算', () => {
  assert.equal(normalizeDate('2026-11-30 10:00'), '2026-11-30 10:00:00')
  assert.equal(normalizeDate('2026-12-03T10:05'), '2026-12-03 10:05:00')
  assert.equal(normalizeDate('2026/1/2'), '2026-01-02 00:00:00')
  assert.equal(normalizeDate('2026-11-30 10:00:00+08:00'), '2026-11-30 10:00:00')
  assert.equal(normalizeDate(new Date(Date.UTC(2026, 10, 30, 10, 0, 0))), '2026-11-30 10:00:00')
  assert.equal(normalizeDate(''), undefined)
  assert.equal(normalizeDate('昨天'), '昨天')
  assert.equal(emptyMeta(new Date(2026, 0, 2, 3, 4, 5)).date, '2026-01-02 03:04:05')
  // 原文写的 10:00（没有秒），没改就保持原样
  const text = '---\ntitle: 甲\ndate: 2026-11-30 10:00\n---\n\n正文\n'
  assert.equal(parsePost(text).meta.date, '2026-11-30 10:00:00')
  assert.equal(serializePost(parsePost(text), text), text)
  // YAML 里带引号的日期，改的时候保留引号
  const quoted = '---\ndate: "2026-11-30 10:00:00"\n---\n\n正文\n'
  assert.equal(edit(quoted, (p) => (p.meta.date = '2026-12-01 09:00:00')), quoted.replace('2026-11-30 10:00:00', '2026-12-01 09:00:00'))
})
