/*
 * 手写笔记本的数据测试：读写 YAML、检查不合格的数据、页的顺序（网站上的页 + 还没发布的新页）、发布时怎么分批。
 * 运行：node --test "scripts/notebook-tests/*.test.ts"
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const DIR = new URL('../../docs/.vitepress/theme/components/notebooks/', import.meta.url)
const mod = (name: string) => new URL(`${name}.ts`, DIR).href

const nbMod: typeof import('../../docs/.vitepress/theme/components/notebooks/notebook.ts') = await import(mod('notebook'))
const yamlMod: typeof import('../../docs/.vitepress/theme/components/notebooks/notebookYaml.ts') = await import(mod('notebookYaml'))

const SAMPLE = new URL('../../docs/data/notebooks/sample-notebook.yml', import.meta.url)

test('示例笔记本的 YAML 读得出来，写回去一模一样', () => {
  // Windows 上 git 取出来的文件可能是 CRLF 换行，仓库里存的是 LF
  const text = fs.readFileSync(SAMPLE, 'utf8').replace(/\r\n/g, '\n')
  const warns: string[] = []
  const nb = yamlMod.parseNotebookYaml(text, 'sample-notebook', (m) => warns.push(m))
  assert.deepEqual(warns, [])
  assert.equal(nb.title, '示例笔记本')
  assert.equal(nb.example, true)
  assert.equal(nb.pages.length, 2)
  // 页的顺序是博主在 iPad 上调过的，会变：不看排第几，只看这两页都在、各自的文件和时间对得上
  const byId = new Map(nb.pages.map((p) => [p.id, p]))
  assert.equal(byId.get('k7q2m9xa')?.svg, '/ink/notebooks/sample-notebook/k7q2m9xa.svg')
  assert.equal(byId.get('k7q2m9xa')?.updated, '2026-12-07 10:30:00')
  assert.ok(byId.get('p3v8n1tc'), '另一页还在')
  // 写回去：开头的说明保留，内容不变
  assert.equal(yamlMod.notebookToYaml(nb, yamlMod.leadingComment(text)), text)
})

test('不合格的数据：去掉危险的地址、补上默认值、跳过坏页', () => {
  const warns: string[] = []
  const nb = nbMod.normalizeNotebook(
    {
      title: '  测试  ',
      cover: { color: 'red', style: 'unknown' },
      paper: { kind: 'lined', color: '#FDF6E6' },
      size: 'huge',
      created: '2026/1/5',
      pages: [
        { id: 'abc123', width: 1000, height: 1414, svg: '/ink/notebooks/t/abc123.svg', json: 'javascript:alert(1)', preview: '//evil.com/x.webp' },
        { id: 'abc123', svg: '/ink/notebooks/t/dup.svg' },
        { id: 'Bad-ID', svg: '/ink/notebooks/t/x.svg' },
        { id: 'p2', svg: '/ink/../secret.svg' },
        'nonsense'
      ]
    },
    't',
    (m) => warns.push(m)
  )
  assert.equal(nb.title, '测试')
  assert.deepEqual(nb.cover, nbMod.DEFAULT_COVER)
  assert.deepEqual(nb.paper, { kind: 'lined', color: '#fdf6e6' })
  assert.equal(nb.size, 'a4-portrait')
  assert.equal(nb.created, '2026-01-05')
  assert.equal(nb.updated, '2026-01-05', '没写 updated 时用 created')
  assert.equal(nb.example, false)
  assert.equal(nb.pages.length, 1)
  const p = nb.pages[0]
  assert.equal(p.json, '', 'javascript: 地址不要')
  assert.equal(p.preview, p.svg, '//evil.com 这种地址不要，用 svg 代替')
  assert.equal(p.thumb, p.svg)
  assert.ok(warns.length >= 4)
})

test('日期：只写日期的补上时间，显示时总写年份', () => {
  assert.equal(nbMod.normalizeStamp('2026-12-07'), '2026-12-07 00:00:00')
  assert.equal(nbMod.normalizeStamp('2026-12-07T09:05'), '2026-12-07 09:05:00')
  assert.equal(nbMod.normalizeStamp(new Date(Date.UTC(2026, 11, 7, 10, 30, 0))), '2026-12-07 10:30:00')
  assert.equal(nbMod.showDate('2026-12-07 10:30:00'), '2026 年 12 月 7 日')
  assert.equal(nbMod.versioned('/a.svg', '2026-12-07 10:30:00'), '/a.svg?v=20261207103000')
  assert.equal(nbMod.versioned('blob:http://x/1', '2026-12-07'), 'blob:http://x/1')
})

test('页的顺序：新页插在它记着的那一页后面，找不到就放最后', async () => {
  const page = (id: string) => ({ id, width: 1000, height: 1414, json: '', svg: `/${id}.svg`, preview: '', thumb: '', updated: '' })
  const draft = (pageId: string, after: string, seq: number, isNew = true) => ({
    slug: 's',
    pageId,
    isNew,
    after,
    seq,
    width: 1000,
    height: 1414,
    preview: '',
    empty: false,
    updatedAt: seq
  })
  const { mergePages } = (await import(mod('pages'))) as typeof import('../../docs/.vitepress/theme/components/notebooks/pages.ts')
  const list = mergePages([page('a'), page('b'), page('c')], [draft('x', 'a', 0), draft('y', '', 1), draft('z', 'gone', 2), draft('b', '', 0, false), draft('w', 'x', 3)])
  assert.deepEqual(
    list.map((p) => p.id),
    ['y', 'a', 'x', 'w', 'b', 'c', 'z']
  )
  assert.deepEqual(
    list.map((p) => p.n),
    [1, 2, 3, 4, 5, 6, 7]
  )
  assert.ok(list.find((p) => p.id === 'b')?.draft, '改过的网站上的页带着草稿')
  assert.equal(list.find((p) => p.id === 'x')?.page, null, '新页网站上还没有')
})

test('发布分批：每批不超过上限，一页就超过的单独一批，顺序不变', async () => {
  const { planBatches, BATCH_BYTES } = (await import(mod('pages'))) as typeof import('../../docs/.vitepress/theme/components/notebooks/pages.ts')
  assert.equal(BATCH_BYTES, 8 * 1024 * 1024)
  const MB = 1024 * 1024
  const items = [3, 3, 3, 9, 1, 1].map((n, i) => ({ i, bytes: n * MB }))
  const batches = planBatches(items)
  assert.deepEqual(
    batches.map((b) => b.map((x) => x.i)),
    [[0, 1], [2], [3], [4, 5]]
  )
  assert.deepEqual(planBatches([]), [])
  assert.deepEqual(
    planBatches(items.slice(0, 3), 4 * MB).map((b) => b.length),
    [1, 1, 1]
  )
})
