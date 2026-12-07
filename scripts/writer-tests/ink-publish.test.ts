/*
 * 文章里插的手写页（写作台的「手写」）：待上传的图片带着一起上传的文件（companions），
 * 存进本机、发布时一起提交，重新画过或者删掉的手写页发布时删掉仓库里的旧文件。
 * 用模拟仓库在 Node 里走一遍（稿子和图片存在内存里；存进 IndexedDB 那一段用 fake-browser.ts 的假数据库）。
 * 运行：node scripts/writer-tests/ink-publish.test.ts
 */
import { FIXTURES, lib } from './_setup.ts'
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createFakeIndexedDB } from './fake-browser.ts'

const mock: typeof import('../../docs/.vitepress/theme/writer/lib/mock.ts') = await import(lib('mock'))
const publish: typeof import('../../docs/.vitepress/theme/writer/lib/publish.ts') = await import(lib('publish'))
const drafts: typeof import('../../docs/.vitepress/theme/writer/lib/drafts.ts') = await import(lib('drafts'))
const drawings: typeof import('../../docs/.vitepress/theme/writer/lib/drawings.ts') = await import(lib('drawings'))
const images: typeof import('../../docs/.vitepress/theme/writer/lib/images.ts') = await import(lib('images'))
const fm: typeof import('../../docs/.vitepress/theme/writer/lib/frontmatter.ts') = await import(lib('frontmatter'))
type Backend = import('../../docs/.vitepress/theme/writer/types.ts').WriterBackend
type Draft = import('../../docs/.vitepress/theme/writer/types.ts').LocalDraft
type Pending = import('../../docs/.vitepress/theme/writer/types.ts').PendingImage
type CommitInput = Parameters<Backend['commit']>[0]
type Drafts = typeof drafts

const read = (name: string) => fs.readFileSync(new URL(name, FIXTURES), 'utf8').replace(/\r/g, '')
const seed = [{ path: 'docs/posts/hello-world.md', text: read('hello-world.md') }]
const target = { owner: 'chenyanwen1218', repo: 'ymy', branch: 'writer-test', siteUrl: 'https://chenyanwen1218.github.io/ymy/', deploys: false }

function spy(backend: Backend) {
  const commits: CommitInput[] = []
  const wrapped: Backend = {
    ...backend,
    commit: (input) => {
      commits.push(input)
      return backend.commit(input)
    }
  }
  return { backend: wrapped, commits }
}

const bytes = (...b: number[]) => new Uint8Array(b)
const bytesOf = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())]

/** 一张画好的手写页：位图 + JSON + SVG，可以再带几张手写页里插的、还没上传的图片 */
function drawing(id: string, opts: { ext?: string; inkImages?: string[] } = {}): Pending {
  const ext = opts.ext ?? 'webp'
  const base = `docs/public/ink/drawings/${id}`
  return {
    id: drawings.drawingImageId(id),
    blob: new Blob([bytes(1, 2, 3, id.length)], { type: ext === 'jpg' ? 'image/jpeg' : 'image/webp' }),
    repoPath: `${base}.${ext}`,
    src: `/ink/drawings/${id}.${ext}`,
    createdAt: 1,
    companions: [
      { repoPath: `${base}.json`, blob: new Blob([JSON.stringify({ version: 1, id })], { type: 'application/json' }) },
      { repoPath: `${base}.svg`, blob: new Blob([`<svg xmlns="http://www.w3.org/2000/svg"><title>${id}</title></svg>`], { type: 'image/svg+xml' }) },
      ...(opts.inkImages ?? []).map((name, i) => ({ repoPath: `docs/public/ink/images/${name}`, blob: new Blob([bytes(9, 9, i)], { type: 'image/webp' }) }))
    ]
  }
}

const gif = () => new Blob([bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0x3b)], { type: 'image/gif' })

async function newDraft(d: Drafts, slug: string, body: string, imageIds: string[] = []): Promise<Draft> {
  const draft: Draft = {
    key: `new:${slug}`,
    slug,
    baseSha: null,
    post: { meta: { ...fm.emptyMeta(new Date(2026, 11, 7, 10, 0, 0)), title: '手写测试', tags: ['测试'] }, extra: {}, body },
    imageIds,
    updatedAt: Date.now()
  }
  await d.saveDraft(draft)
  return draft
}

/** 发布以后再改这篇：按仓库里现在的版本开始一份稿子 */
async function editDraft(backend: Backend, path: string, edit: (body: string) => string, imageIds: string[] = []): Promise<Draft> {
  const file = (await backend.readFile(path))!
  const post = fm.parsePost(file.text)
  post.body = edit(post.body)
  const draft: Draft = { key: path, slug: path.replace(/^docs\/posts\/|\.md$/g, ''), baseSha: file.sha, post, imageIds, updatedAt: Date.now() }
  await drafts.saveDraft(draft)
  return draft
}

const g = globalThis as any
beforeEach(() => mock.resetMockRepo())
afterEach(() => {
  delete g.indexedDB
})

/* ---------------- 地址的约定 ---------------- */

test('认出文章里的手写页地址；找出一段文字里用到的手写页', () => {
  assert.deepEqual(drawings.parseDrawingSrc('/ink/drawings/k3j9x2ab.webp'), { id: 'k3j9x2ab', ext: 'webp' })
  assert.deepEqual(drawings.parseDrawingSrc('/ink/drawings/k3j9x2ab.jpg'), { id: 'k3j9x2ab', ext: 'jpg' })
  for (const bad of ['/ink/drawings/k3j9x2ab.svg', '/ink/drawings/k3j9x2ab.json', '/ink/images/k3j9x2ab.webp', '/ink/drawings/../x.webp', 'https://x.com/ink/drawings/a.webp', '/img/a.webp', '']) {
    assert.equal(drawings.parseDrawingSrc(bad), null, bad)
  }
  const text = '开头\n\n![手写](/ink/drawings/aaaa1111.webp)\n\n![第二页](/ink/drawings/bbbb2222.jpg "标题")\n\n又一次 ![手写](/ink/drawings/aaaa1111.webp)\n\n![](/ink/drawings/cccc3333.webpx)'
  assert.deepEqual(drawings.drawingRefs(text), [
    { id: 'aaaa1111', ext: 'webp' },
    { id: 'bbbb2222', ext: 'jpg' }
  ])
  assert.deepEqual(drawings.drawingFiles({ id: 'aaaa1111', ext: 'webp' }), [
    'docs/public/ink/drawings/aaaa1111.json',
    'docs/public/ink/drawings/aaaa1111.svg',
    'docs/public/ink/drawings/aaaa1111.webp'
  ])
})

/* ---------------- 存在本机 ---------------- */

test('IndexedDB：一起上传的文件存成 ArrayBuffer，读出来还是 Blob，内容和类型都对', async () => {
  const idb = createFakeIndexedDB()
  g.indexedDB = idb
  const d: Drafts = await import(lib('drafts') + '?case=idb')
  const img = drawing('idbtest1', { inkImages: ['pic00001.webp'] })
  await d.putImage(img)
  const row = idb.databases.get('blog-writer')!.stores.get('images')!.rows.get(img.id) as { data: unknown; companions: { data: unknown; type: string; repoPath: string }[] }
  assert.ok(row.data instanceof ArrayBuffer)
  assert.equal(row.companions.length, 3)
  assert.ok(row.companions.every((c) => c.data instanceof ArrayBuffer), '一起上传的文件也存成 ArrayBuffer（旧版 Safari 存 Blob 会读不出来）')
  const back = (await d.getImage(img.id))!
  assert.equal(back.src, img.src)
  assert.deepEqual(await bytesOf(back.blob), await bytesOf(img.blob))
  assert.equal(back.companions!.length, 3)
  for (const [i, c] of back.companions!.entries()) {
    assert.ok(c.blob instanceof Blob)
    assert.equal(c.repoPath, img.companions![i].repoPath)
    assert.equal(c.blob.type, img.companions![i].blob.type)
    assert.deepEqual(await bytesOf(c.blob), await bytesOf(img.companions![i].blob))
  }
  assert.equal(await back.companions![0].blob.text(), JSON.stringify({ version: 1, id: 'idbtest1' }))
  // 普通图片没有 companions，存进去读出来也没有
  const plain = await images.prepareImage(gif())
  await d.putImage(plain)
  assert.equal((await d.getImage(plain.id))!.companions, undefined)
  assert.equal('companions' in (idb.databases.get('blog-writer')!.stores.get('images')!.rows.get(plain.id) as object), false)
})

test('没有 IndexedDB（存在内存里）：companions 也在，读出来是一份拷贝', async () => {
  const img = drawing('memtest1')
  await drafts.putImage(img)
  const a = (await drafts.getImage(img.id))!
  a.companions!.pop()
  assert.equal((await drafts.getImage(img.id))!.companions!.length, 2)
  await drafts.deleteImages([img.id])
  assert.equal(await drafts.getImage(img.id), undefined)
})

test('保存稿子时把正文里的手写页记进 imageIds；记过的不会丢（发布、丢弃稿子时一起清掉）', async () => {
  const draft = await newDraft(drafts, 'ink-ids', '![手写](/ink/drawings/aaaa1111.webp)', ['plain-1'])
  assert.deepEqual((await drafts.getDraft(draft.key))!.imageIds, ['plain-1', 'ink-drawing:aaaa1111'])
  // 重新画过：正文里换成了新的那一页，旧的那一页也还记着
  draft.post.body = '![手写](/ink/drawings/bbbb2222.webp)'
  await drafts.saveDraft(draft)
  assert.deepEqual((await drafts.getDraft(draft.key))!.imageIds, ['plain-1', 'ink-drawing:bbbb2222', 'ink-drawing:aaaa1111'])
  // 没有手写页的稿子不变
  const other = await newDraft(drafts, 'no-ink', '正文', ['x'])
  assert.deepEqual((await drafts.getDraft(other.key))!.imageIds, ['x'])
})

/* ---------------- 发布 ---------------- */

test('新文章里的手写页：位图、JSON、SVG 和手写页里插的图片一起提交；普通图片照旧；发布后本机的都删掉', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const ink = drawing('newpost1', { inkImages: ['pic00001.webp'] })
  const photo = await images.prepareImage(gif())
  await drafts.putImage(ink)
  await drafts.putImage(photo)
  // 编辑器里插的手写页不在界面的 imageIds 里（编辑页的 referenced() 会补上；这里按发布时传进来的样子）
  const draft = await newDraft(drafts, 'ink-post', `开头\n\n![手写](${ink.src})\n\n![图](${photo.src})`, [photo.id, ink.id])

  await publish.publishDraft(backend, draft)
  assert.equal(commits.length, 1)
  // 按 imageIds 的顺序；每张图片后面紧跟着它带着的文件
  assert.deepEqual(commits[0].additions.map((a) => a.path), [
    'docs/posts/ink-post.md',
    photo.repoPath,
    ink.repoPath,
    'docs/public/ink/drawings/newpost1.json',
    'docs/public/ink/drawings/newpost1.svg',
    'docs/public/ink/images/pic00001.webp'
  ])
  assert.equal(commits[0].deletions, undefined, '新文章没有要删的')
  assert.equal((await backend.readFile('docs/public/ink/drawings/newpost1.json'))?.text, JSON.stringify({ version: 1, id: 'newpost1' }))
  assert.match((await backend.readFile('docs/public/ink/drawings/newpost1.svg'))!.text, /<title>newpost1<\/title>/)
  assert.ok(backend.rawUrl(ink.repoPath).startsWith('data:image/webp;base64,'))
  assert.ok(backend.rawUrl('docs/public/ink/images/pic00001.webp').startsWith('data:image/webp;base64,'))
  assert.equal(await drafts.getImage(ink.id), undefined)
  assert.equal(await drafts.getImage(photo.id), undefined)
  assert.equal(await drafts.getDraft(draft.key), undefined)
})

test('插进去又删掉的手写页不上传；本机记着的（不在发布的 imageIds 里）发布后也清掉', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const gone = drawing('gone0001')
  await drafts.putImage(gone)
  const draft = await newDraft(drafts, 'ink-gone', `![手写](${gone.src})`)
  draft.post.body = '后来删掉了'
  await drafts.saveDraft(draft)
  // 发布时编辑页只传正文里还用到的
  await publish.publishDraft(backend, { ...draft, imageIds: [] })
  assert.deepEqual(commits[0].additions.map((a) => a.path), ['docs/posts/ink-gone.md'])
  assert.equal(await drafts.getImage(gone.id), undefined, '本机的也删掉了')
})

test('重新画过（换了名字）：发布时删掉旧的那一页的 JSON、SVG 和位图，提交新的', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const first = drawing('first001', { ext: 'jpg' })
  await drafts.putImage(first)
  await publish.publishDraft(backend, await newDraft(drafts, 'ink-redo', `开头\n\n![我的笔记](${first.src})`, [first.id]))
  assert.ok(await backend.readFile('docs/public/ink/drawings/first001.jpg'))

  const second = drawing('second01')
  await drafts.putImage(second)
  const draft = await editDraft(backend, 'docs/posts/ink-redo.md', (b) => b.replace(first.src, second.src), [second.id])
  await publish.publishDraft(backend, draft)
  const c = commits[1]
  assert.equal(c.message, '更新文章：手写测试')
  assert.deepEqual(c.additions.map((a) => a.path), [
    'docs/posts/ink-redo.md',
    'docs/public/ink/drawings/second01.webp',
    'docs/public/ink/drawings/second01.json',
    'docs/public/ink/drawings/second01.svg'
  ])
  assert.deepEqual(c.deletions, [
    'docs/public/ink/drawings/first001.json',
    'docs/public/ink/drawings/first001.svg',
    'docs/public/ink/drawings/first001.jpg'
  ])
  for (const p of c.deletions!) assert.equal(await backend.readFile(p), null)
  assert.match((await backend.readFile('docs/posts/ink-redo.md'))!.text, /!\[我的笔记\]\(\/ink\/drawings\/second01\.webp\)/)
})

test('删掉手写页：只删原来文章里有、现在没有的；还在用的、仓库里本来就没有的文件不删（不然提交会失败）', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const keep = drawing('keep0001')
  const drop = drawing('drop0001')
  for (const d of [keep, drop]) await drafts.putImage(d)
  await publish.publishDraft(backend, await newDraft(drafts, 'ink-del', `![甲](${keep.src})\n\n![乙](${drop.src})`, [keep.id, drop.id]))
  // 仓库里的 drop0001.svg 被别处删掉了；文章里还有一张手写页只写了地址、仓库里根本没有文件
  await backend.commit({ message: '别处删的', additions: [], deletions: ['docs/public/ink/drawings/drop0001.svg'] })
  await backend.commit({
    message: '手写的引用',
    additions: [{ path: 'docs/posts/ink-del.md', content: (await backend.readFile('docs/posts/ink-del.md'))!.text + '\n![丙](/ink/drawings/ghost001.webp)\n' }]
  })

  const draft = await editDraft(backend, 'docs/posts/ink-del.md', (b) => b.replace(`![乙](${drop.src})`, '').replace('![丙](/ink/drawings/ghost001.webp)', ''))
  await publish.publishDraft(backend, draft)
  const c = commits.at(-1)!
  assert.deepEqual(c.additions.map((a) => a.path), ['docs/posts/ink-del.md'])
  assert.deepEqual(c.deletions, ['docs/public/ink/drawings/drop0001.json', 'docs/public/ink/drawings/drop0001.webp'])
  assert.ok(await backend.readFile('docs/public/ink/drawings/keep0001.json'), '还在用的不删')
  assert.ok(await backend.readFile('docs/public/ink/drawings/keep0001.webp'))
})

test('手写页复制到了别的文章里：这篇删掉它时，那边还用着，文件不删', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const ink = drawing('copy0001')
  await drafts.putImage(ink)
  await publish.publishDraft(backend, await newDraft(drafts, 'ink-orig', `![手写](${ink.src})`, [ink.id]))
  // 另一篇文章里贴了同一张手写页的地址
  await backend.commit({
    message: '另一篇文章',
    additions: [{ path: 'docs/posts/ink-copy.md', content: `---\ntitle: 复制过去的\ndate: 2026-12-07 10:00:00\n---\n\n![手写](${ink.src})\n` }]
  })
  const draft = await editDraft(backend, 'docs/posts/ink-orig.md', (b) => b.replace(`![手写](${ink.src})`, '这页不要了'))
  await publish.publishDraft(backend, draft)
  assert.equal(commits.at(-1)!.deletions, undefined, '别的文章还在用，不删')
  for (const ext of ['json', 'svg', 'webp']) assert.ok(await backend.readFile(`docs/public/ink/drawings/copy0001.${ext}`))
})

test('查不了别的文章（网络不好）：这次先不删旧的手写页，文章照常发布', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const ink = drawing('flaky001')
  await drafts.putImage(ink)
  await publish.publishDraft(backend, await newDraft(drafts, 'ink-flaky', `![手写](${ink.src})`, [ink.id]))
  const draft = await editDraft(backend, 'docs/posts/ink-flaky.md', (b) => b.replace(`![手写](${ink.src})`, '删掉了'))
  const broken = { ...backend, listPosts: async () => Promise.reject(new Error('断网')) }
  await publish.publishDraft(broken, draft)
  assert.equal(commits.at(-1)!.deletions, undefined)
  assert.match((await backend.readFile('docs/posts/ink-flaky.md'))!.text, /删掉了/)
})

test('没动手写页的更新：不删任何文件，和以前一样', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const ink = drawing('stay0001')
  await drafts.putImage(ink)
  await publish.publishDraft(backend, await newDraft(drafts, 'ink-stay', `![手写](${ink.src})`, [ink.id]))
  const draft = await editDraft(backend, 'docs/posts/ink-stay.md', (b) => b + '\n\n加一段文字。')
  await publish.publishDraft(backend, draft)
  assert.equal(commits.at(-1)!.deletions, undefined)
  assert.deepEqual(commits.at(-1)!.additions.map((a) => a.path), ['docs/posts/ink-stay.md'])
})

test('两张图片（或两张手写页）带着同一个文件：只提交一次', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const a = drawing('share001', { inkImages: ['same0001.webp'] })
  const b = drawing('share002', { inkImages: ['same0001.webp'] })
  for (const d of [a, b]) await drafts.putImage(d)
  await publish.publishDraft(backend, await newDraft(drafts, 'ink-share', `![甲](${a.src})\n\n![乙](${b.src})`, [a.id, b.id]))
  const paths = commits[0].additions.map((x) => x.path)
  assert.equal(paths.filter((p) => p === 'docs/public/ink/images/same0001.webp').length, 1)
  assert.equal(paths.length, new Set(paths).size)
})
