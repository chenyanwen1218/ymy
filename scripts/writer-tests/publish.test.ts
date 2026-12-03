/*
 * 发布流程：用模拟仓库在 Node 里从头走一遍（Node 里没有 localStorage 和 IndexedDB，模拟仓库和稿子都存在内存里）。
 * 运行：node scripts/writer-tests/publish.test.ts
 */
import { FIXTURES, lib } from './_setup.ts'
import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const mock: typeof import('../../docs/.vitepress/theme/writer/lib/mock.ts') = await import(lib('mock'))
const publish: typeof import('../../docs/.vitepress/theme/writer/lib/publish.ts') = await import(lib('publish'))
const drafts: typeof import('../../docs/.vitepress/theme/writer/lib/drafts.ts') = await import(lib('drafts'))
const images: typeof import('../../docs/.vitepress/theme/writer/lib/images.ts') = await import(lib('images'))
const fm: typeof import('../../docs/.vitepress/theme/writer/lib/frontmatter.ts') = await import(lib('frontmatter'))
const { WriterError }: typeof import('../../docs/.vitepress/theme/writer/types.ts') = await import(lib('../types'))
type Backend = import('../../docs/.vitepress/theme/writer/types.ts').WriterBackend
type Draft = import('../../docs/.vitepress/theme/writer/types.ts').LocalDraft
type CommitInput = Parameters<Backend['commit']>[0]

const read = (name: string) => fs.readFileSync(new URL(name, FIXTURES), 'utf8').replace(/\r/g, '')
const seed = [
  { path: 'docs/posts/hello-world.md', text: read('hello-world.md') },
  { path: 'docs/posts/javascript-closure.md', text: read('javascript-closure.md') }
]
const target = { owner: 'chenyanwen1218', repo: 'ymy', branch: 'writer-test', siteUrl: 'https://chenyanwen1218.github.io/ymy/', deploys: false }

/** 套一层，记下每次 commit 的参数 */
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

/** 一张很小的 GIF（GIF 不压缩，Node 里也能走完整个流程） */
const gif = () => new Blob([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0x3b])], { type: 'image/gif' })

async function newDraft(slug: string, title: string, body: string, imageIds: string[] = []): Promise<Draft> {
  const draft: Draft = {
    key: `new:${slug}-${Math.random().toString(36).slice(2)}`,
    slug,
    baseSha: null,
    post: { meta: { ...fm.emptyMeta(new Date(2026, 11, 3, 10, 0, 0)), title, tags: ['测试'] }, extra: {}, body },
    imageIds,
    updatedAt: Date.now()
  }
  await drafts.saveDraft(draft)
  return draft
}

async function rejects(p: Promise<unknown>, code: string, pattern?: RegExp) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof WriterError, `应该是 WriterError，实际是 ${e}`)
    assert.equal(e.code, code, e.message)
    if (pattern) assert.match(e.message, pattern)
    return true
  })
}

beforeEach(() => mock.resetMockRepo())

test('模拟仓库：用 seed 初始化，假用户，列出文章', async () => {
  const backend = mock.createMockBackend(target, seed)
  assert.equal(backend.mode, 'mock')
  assert.deepEqual(await backend.verify(), { login: 'local-test', name: '本地测试', avatarUrl: '' })
  const posts = await backend.listPosts()
  assert.deepEqual(posts.map((p) => p.slug), ['hello-world', 'javascript-closure'])
  assert.equal(posts[0].text, seed[0].text)
  assert.match(posts[0].sha, /^[0-9a-f]{16}$/)
  assert.deepEqual(await backend.readFile('docs/posts/hello-world.md'), { text: seed[0].text, sha: posts[0].sha })
  assert.equal(await backend.readFile('docs/posts/none.md'), null)
  // 已经有数据了，再给 seed 不会覆盖
  await backend.commit({ message: 'x', additions: [{ path: 'docs/posts/x.md', content: 'x' }] })
  const again = mock.createMockBackend(target, [{ path: 'docs/posts/other.md', text: 'o' }])
  assert.deepEqual((await again.listPosts()).map((p) => p.slug), ['hello-world', 'javascript-closure', 'x'])
})

test('新文章发布：文章和用到的图片一次提交，没用到的图片不上传，成功后删掉本地稿子', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const used = await images.prepareImage(gif())
  const unused = await images.prepareImage(gif())
  const cover = await images.prepareImage(gif())
  for (const img of [used, unused, cover]) await drafts.putImage(img)
  const draft = await newDraft('notes/my-first-note', '我的第一篇笔记', `开头\n\n![图](${used.src})\n\n结尾`, [used.id, unused.id, cover.id])
  draft.post.meta.cover = cover.src
  await drafts.saveDraft(draft)

  const head = await backend.headOid()
  const result = await publish.publishDraft(backend, draft)
  assert.equal(result.oid, await backend.headOid())
  assert.equal(result.url, `https://github.com/chenyanwen1218/ymy/commit/${result.oid}`)

  assert.equal(commits.length, 1)
  assert.equal(commits[0].message, '发布文章：我的第一篇笔记')
  assert.equal(commits[0].expectedHeadOid, head)
  assert.deepEqual(
    commits[0].additions.map((a) => a.path),
    ['docs/posts/notes/my-first-note.md', used.repoPath, cover.repoPath]
  )
  const file = await backend.readFile('docs/posts/notes/my-first-note.md')
  assert.equal(
    file?.text,
    `---\ntitle: 我的第一篇笔记\ndate: 2026-12-03 10:00:00\ntags: [测试]\ncover: ${cover.src}\n---\n\n开头\n\n![图](${used.src})\n\n结尾\n`
  )
  assert.ok((await backend.listPosts()).some((p) => p.slug === 'notes/my-first-note'))
  assert.ok(backend.rawUrl(used.repoPath).startsWith('data:image/gif;base64,R0lGODlh'))
  assert.equal(await backend.readFile(unused.repoPath), null)

  assert.equal(await drafts.getDraft(draft.key), undefined)
  for (const img of [used, unused, cover]) assert.equal(await drafts.getImage(img.id), undefined)
})

test('已有文章更新：只改动的那一行变了，提交信息是「更新文章」', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const hw = (await backend.listPosts()).find((p) => p.slug === 'hello-world')!
  const post = fm.parsePost(hw.text)
  post.meta.title = '你好，博客！（新版）'
  const draft: Draft = { key: hw.path, slug: hw.slug, baseSha: hw.sha, post, imageIds: [], updatedAt: Date.now() }
  await drafts.saveDraft(draft)

  await publish.publishDraft(backend, draft)
  assert.equal(commits[0].message, '更新文章：你好，博客！（新版）')
  assert.deepEqual(commits[0].additions.map((a) => a.path), ['docs/posts/hello-world.md'])
  const now = await backend.readFile(hw.path)
  assert.equal(now?.text, hw.text.replace('title: 你好，博客！写作说明', 'title: 你好，博客！（新版）'))
  assert.notEqual(now?.sha, hw.sha)
  assert.equal(await drafts.getDraft(hw.path), undefined)
})

test('新文章的网址已经被别的文章用了：报错，不提交', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const draft = await newDraft('hello-world', '撞名的文章', '正文')
  await rejects(publish.publishDraft(backend, draft), 'invalid', /已经被另一篇文章用了，换一个/)
  assert.equal(commits.length, 0)
  assert.ok(await drafts.getDraft(draft.key), '稿子还在')
})

test('网址名字不合格、没写标题：报错，不提交', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  for (const slug of ['Hello World', '中文', 'a--b', '/abs', 'a/', '']) {
    await rejects(publish.publishDraft(backend, await newDraft(slug, '标题', '正文')), 'invalid', /网址名字/)
  }
  await rejects(publish.publishDraft(backend, await newDraft('ok-slug', '  ', '正文')), 'invalid', /标题/)
  assert.equal(commits.length, 0)
})

test('开始编辑之后别处改过这篇文章：报 conflict，不提交，稿子留着', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const js = (await backend.listPosts()).find((p) => p.slug === 'javascript-closure')!
  const post = fm.parsePost(js.text)
  post.body += '\n\n我加的一段。'
  const draft: Draft = { key: js.path, slug: js.slug, baseSha: js.sha, post, imageIds: [], updatedAt: Date.now() }
  await drafts.saveDraft(draft)

  mock.simulateRemoteEdit(js.path, js.text + '\n别处加的一段。\n')
  await rejects(publish.publishDraft(backend, draft), 'conflict', /在你开始编辑之后被别处改过/)
  assert.equal(commits.length, 0)
  assert.ok(await drafts.getDraft(js.path), '稿子还在')
  assert.ok((await backend.readFile(js.path))?.text.includes('别处加的一段'), '别处的修改没被覆盖')

  // 别处删掉了这篇文章
  mock.simulateRemoteEdit(js.path, null)
  await rejects(publish.publishDraft(backend, draft), 'not_found', /找不到这篇文章/)
})

test('分支在读完文章之后、提交之前动过：模拟仓库按 expectedHeadOid 报 conflict', async () => {
  const backend = mock.createMockBackend(target, seed)
  const head = await backend.headOid()
  mock.simulateRemoteEdit('docs/posts/other.md', '别处新建的文章')
  await rejects(
    backend.commit({ message: 'x', additions: [{ path: 'docs/posts/a.md', content: 'a' }], expectedHeadOid: head }),
    'conflict'
  )
  assert.equal(await backend.readFile('docs/posts/a.md'), null)
})

test('上次发布其实成功了但没收到回复，再点一次发布：不重复提交，当作成功', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const draft = await newDraft('retry-post', '重试的文章', '正文')
  await publish.publishDraft(backend, draft)
  const head = await backend.headOid()
  await drafts.saveDraft(draft)
  const again = await publish.publishDraft(backend, draft)
  assert.equal(commits.length, 1)
  assert.equal(again.oid, head)
  assert.equal(await drafts.getDraft(draft.key), undefined)

  // 已有文章也一样：内容已经是稿子里的了，sha 对不上也不报冲突
  const hw = (await backend.listPosts()).find((p) => p.slug === 'hello-world')!
  const post = fm.parsePost(hw.text)
  post.meta.tags = [...post.meta.tags, '新标签']
  const edit: Draft = { key: hw.path, slug: hw.slug, baseSha: hw.sha, post, imageIds: [], updatedAt: Date.now() }
  await publish.publishDraft(backend, edit)
  await publish.publishDraft(backend, edit)
  assert.equal(commits.length, 2)
})

test('删除文章：一次提交删掉，提交信息「删除文章：标题」，本地稿子也删掉', async () => {
  const { backend, commits } = spy(mock.createMockBackend(target, seed))
  const js = (await backend.listPosts()).find((p) => p.slug === 'javascript-closure')!
  const img = await images.prepareImage(gif())
  await drafts.putImage(img)
  await drafts.saveDraft({ key: js.path, slug: js.slug, baseSha: js.sha, post: fm.parsePost(js.text), imageIds: [img.id], updatedAt: 1 })

  await publish.deletePost(backend, js.path, 'JavaScript 闭包学习笔记')
  assert.equal(commits[0].message, '删除文章：JavaScript 闭包学习笔记')
  assert.deepEqual(commits[0].deletions, [js.path])
  assert.deepEqual(commits[0].additions, [])
  assert.equal(await backend.readFile(js.path), null)
  assert.equal(await drafts.getDraft(js.path), undefined)
  assert.equal(await drafts.getImage(img.id), undefined)
  // 再删一次：文件已经不在了
  await rejects(publish.deletePost(backend, js.path, '甲'), 'not_found')
  // 只能删 docs/posts 下的 .md
  await rejects(publish.deletePost(backend, 'docs/index.md', '首页'), 'invalid', /文章路径不对/)
  await rejects(publish.deletePost(backend, 'docs/posts/../index.md', '首页'), 'invalid', /文章路径不对/)
})

test('模拟仓库的部署进度：前 3 秒排队，3 到 8 秒部署中，之后完成', async () => {
  const backend = mock.createMockBackend({ ...target, branch: 'main', deploys: true }, seed)
  const { oid } = await backend.commit({ message: 'x', additions: [{ path: 'docs/posts/a.md', content: 'a' }] })
  const realNow = Date.now
  const start = realNow()
  try {
    Date.now = () => start + 1000
    assert.equal(await backend.deployState(oid), 'pending')
    Date.now = () => start + 4000
    assert.equal(await backend.deployState(oid), 'running')
    Date.now = () => start + 9000
    assert.equal(await backend.deployState(oid), 'success')
  } finally {
    Date.now = realNow
  }
  assert.equal(await backend.deployState('no-such-commit'), 'unknown')
  assert.equal(await mock.createMockBackend(target).deployState(oid), 'none')
})

test('模拟仓库的 rawUrl：仓库里有就给 data URL，网站 public 里的给本地地址，文章附图给空', async () => {
  const backend = mock.createMockBackend(target, seed)
  assert.equal(backend.rawUrl('docs/public/img/covers/cover-1.webp'), '/img/covers/cover-1.webp')
  assert.equal(backend.rawUrl('docs/posts/assets/scope-chain.svg'), '')
  await backend.commit({ message: 'svg', additions: [{ path: 'docs/posts/assets/a.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' }] })
  assert.match(backend.rawUrl('docs/posts/assets/a.svg'), /^data:image\/svg\+xml;charset=utf-8,%3Csvg/)
})
