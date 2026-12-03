/*
 * GitHub 版后端。不连真的 GitHub：把 globalThis.fetch 换成假的，检查请求的地址、请求头、GraphQL 的结构、
 * 提交内容的 base64（中文和二进制），以及出错时转成的错误码。
 * 运行：node scripts/writer-tests/github.test.ts
 */
import { lib } from './_setup.ts'
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'

const { createGitHubBackend }: typeof import('../../docs/.vitepress/theme/writer/lib/github.ts') = await import(lib('github'))
const { WriterError }: typeof import('../../docs/.vitepress/theme/writer/types.ts') = await import(lib('../types'))

const TOKEN = 'github_pat_11ABCDEF0123456789_secretPart'
const target = {
  owner: 'chenyanwen1218',
  repo: 'ymy',
  branch: 'writer-test',
  siteUrl: 'https://chenyanwen1218.github.io/ymy/',
  deploys: false
}
const REPO = 'https://api.github.com/repos/chenyanwen1218/ymy'

interface Call {
  url: string
  method: string
  headers: Record<string, string>
  body: any
  cache?: string
}
type Handler = (call: Call) => Response | Promise<Response>

const realFetch = globalThis.fetch
let calls: Call[] = []

/** 换上假的 fetch：按顺序记下每次请求，交给 handler 回复 */
function fakeFetch(handler: Handler) {
  calls = []
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const call: Call = {
      url: String(input),
      method: init.method ?? 'GET',
      headers: { ...(init.headers as Record<string, string>) },
      body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
      cache: init.cache
    }
    calls.push(call)
    return handler(call)
  }) as typeof fetch
}
afterEach(() => {
  globalThis.fetch = realFetch
})

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64')
/** GitHub 返回的 base64 每 60 个字符换一行 */
const wrapped = (s: string) => s.replace(/.{60}/g, '$&\n')

/** 每个请求都要带的请求头，令牌不能出现在地址里 */
function checkCommon() {
  assert.ok(calls.length > 0)
  for (const c of calls) {
    assert.ok(c.url.startsWith('https://api.github.com/'), c.url)
    assert.ok(!c.url.includes(TOKEN), '令牌不能出现在地址里')
    assert.equal(c.headers.Authorization, `Bearer ${TOKEN}`)
    assert.equal(c.headers.Accept, 'application/vnd.github+json')
    assert.equal(c.headers['X-GitHub-Api-Version'], '2022-11-28')
    assert.equal(c.cache, 'no-store')
  }
}

async function rejects(p: Promise<unknown>, code: string, pattern?: RegExp) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof WriterError, `应该是 WriterError，实际是 ${e}`)
    assert.equal(e.code, code, e.message)
    if (pattern) assert.match(e.message, pattern)
    assert.ok(!e.message.includes(TOKEN), '错误信息里不能有令牌')
    return true
  })
}

test('verify：用户、仓库写权限、分支都正常', async () => {
  fakeFetch(({ url }) => {
    if (url === 'https://api.github.com/user') return json(200, { login: 'chenyanwen1218', name: '陈', avatar_url: 'https://avatars/x.png' })
    if (url === REPO) return json(200, { permissions: { push: true }, default_branch: 'main' })
    if (url === `${REPO}/branches/writer-test`) return json(200, { name: 'writer-test' })
    return json(500, {})
  })
  const viewer = await createGitHubBackend(target, `  ${TOKEN}\n`).verify()
  assert.deepEqual(viewer, { login: 'chenyanwen1218', name: '陈', avatarUrl: 'https://avatars/x.png' })
  assert.deepEqual(
    calls.map((c) => c.url),
    ['https://api.github.com/user', REPO, `${REPO}/branches/writer-test`]
  )
  checkCommon()
})

test('verify：试用分支不存在时，从 main 的最新提交建一个', async () => {
  fakeFetch(({ url, method }) => {
    if (url.endsWith('/user')) return json(200, { login: 'u', name: null, avatar_url: '' })
    if (url === REPO) return json(200, { permissions: { push: true } })
    if (url === `${REPO}/branches/writer-test`) return json(404, { message: 'Branch not found' })
    if (url === `${REPO}/git/ref/heads/main`) return json(200, { object: { sha: 'mainsha123' } })
    if (url === `${REPO}/git/refs` && method === 'POST') return json(201, { ref: 'refs/heads/writer-test' })
    return json(500, {})
  })
  const viewer = await createGitHubBackend(target, TOKEN).verify()
  assert.equal(viewer.name, null)
  const post = calls.find((c) => c.method === 'POST')!
  assert.deepEqual(post.body, { ref: 'refs/heads/writer-test', sha: 'mainsha123' })
  assert.equal(post.headers['Content-Type'], 'application/json')
  checkCommon()
})

test('verify：main 分支不存在报 not_found；建分支没权限报 forbidden', async () => {
  fakeFetch(({ url }) => {
    if (url.endsWith('/user')) return json(200, { login: 'u' })
    if (url === REPO) return json(200, { permissions: { push: true } })
    return json(404, { message: 'Branch not found' })
  })
  await rejects(createGitHubBackend({ ...target, branch: 'main' }, TOKEN).verify(), 'not_found', /main/)

  fakeFetch(({ url }) => {
    if (url.endsWith('/user')) return json(200, { login: 'u' })
    if (url === REPO) return json(200, { permissions: { push: true } })
    if (url.endsWith('/git/ref/heads/main')) return json(200, { object: { sha: 'abc' } })
    if (url.endsWith('/git/refs')) return json(403, { message: 'Resource not accessible by personal access token' })
    return json(404, {})
  })
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'forbidden', /Contents/)
})

test('verify：各种出错转成对应的错误码', async () => {
  const user = () => json(200, { login: 'u' })
  fakeFetch(() => json(401, { message: 'Bad credentials' }))
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'unauthorized', /重新/)

  fakeFetch(({ url }) => (url.endsWith('/user') ? user() : json(404, { message: 'Not Found' })))
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'forbidden', /ymy.*Contents.*Read and write/s)

  fakeFetch(({ url }) => (url.endsWith('/user') ? user() : json(403, { message: 'Resource not accessible' })))
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'forbidden', /Contents/)

  fakeFetch(({ url }) => (url.endsWith('/user') ? user() : json(200, { permissions: { push: false, pull: true } })))
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'forbidden', /写权限/)

  fakeFetch(() => json(403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 600) }))
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'rate_limited', /10 分钟/)

  fakeFetch(() => {
    throw new TypeError('Failed to fetch')
  })
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'network', /网络/)

  fakeFetch(() => json(500, {}))
  await rejects(createGitHubBackend(target, TOKEN).verify(), 'unknown', /过一会儿/)
})

test('令牌里有空格、换行或中文：直接报 unauthorized，不发请求', async () => {
  fakeFetch(() => json(200, {}))
  await rejects(createGitHubBackend(target, 'github_pat_ab cd').verify(), 'unauthorized', /令牌格式/)
  await rejects(createGitHubBackend(target, 'github_pat_中文').readFile('docs/posts/a.md'), 'unauthorized')
  await rejects(createGitHubBackend(target, '').headOid(), 'unauthorized')
  assert.equal(calls.length, 0)
})

test('readFile：base64 按 UTF-8 解码，不存在返回 null', async () => {
  const text = '---\ntitle: 你好，博客！\n---\n\n中文正文 😀\n'.repeat(5)
  fakeFetch(({ url }) => {
    if (url === `${REPO}/contents/docs/posts/hello-world.md?ref=writer-test`) {
      return json(200, { type: 'file', sha: 'sha1', encoding: 'base64', content: wrapped(b64(text)) })
    }
    if (url === `${REPO}/contents/docs/posts/%E7%AC%94%E8%AE%B0/a%20b.md?ref=writer-test`) {
      return json(200, { type: 'file', sha: 'sha2', encoding: 'base64', content: b64('子文件夹') })
    }
    return json(404, { message: 'Not Found' })
  })
  const gh = createGitHubBackend(target, TOKEN)
  assert.deepEqual(await gh.readFile('docs/posts/hello-world.md'), { text, sha: 'sha1' })
  assert.deepEqual(await gh.readFile('docs/posts/笔记/a b.md'), { text: '子文件夹', sha: 'sha2' })
  assert.equal(await gh.readFile('docs/posts/none.md'), null)
  checkCommon()
})

test('readFile：超过 1 MB 的文件改从 blob 接口取', async () => {
  fakeFetch(({ url }) => {
    if (url.includes('/contents/')) return json(200, { type: 'file', sha: 'bigsha', encoding: 'none', content: '' })
    if (url === `${REPO}/git/blobs/bigsha`) return json(200, { encoding: 'base64', content: wrapped(b64('很大的文件')) })
    return json(404, {})
  })
  assert.deepEqual(await createGitHubBackend(target, TOKEN).readFile('docs/posts/big.md'), { text: '很大的文件', sha: 'bigsha' })
})

test('listPosts：GraphQL 一次拿全，只要 .md；text 为空或被截断时退回 REST', async () => {
  const blob = (oid: string, text: string | null, extra = {}) => ({ oid, text, isBinary: false, isTruncated: false, ...extra })
  const queries: any[] = []
  fakeFetch(({ url, method, body }) => {
    if (url === 'https://api.github.com/graphql' && method === 'POST') {
      queries.push(body)
      if (body.variables.expression === 'writer-test:docs/posts') {
        return json(200, {
          data: {
            repository: {
              object: {
                entries: [
                  { name: 'hello-world.md', type: 'blob', object: blob('oid-hw', '你好') },
                  { name: 'cover.webp', type: 'blob', object: { oid: 'oid-img', text: null, isBinary: true, isTruncated: false } },
                  {
                    name: 'notes',
                    type: 'tree',
                    object: {
                      entries: [
                        { name: 'vue.md', type: 'blob', object: blob('oid-vue', 'Vue 笔记') },
                        { name: 'big.md', type: 'blob', object: blob('oid-big', '截断了…', { isTruncated: true }) },
                        {
                          name: 'deep',
                          type: 'tree',
                          object: {
                            entries: [
                              { name: 'x.md', type: 'blob', object: blob('oid-x', null) },
                              { name: 'more', type: 'tree', object: {} }
                            ]
                          }
                        }
                      ]
                    }
                  }
                ]
              }
            }
          }
        })
      }
      if (body.variables.expression === 'writer-test:docs/posts/notes/deep/more') {
        return json(200, { data: { repository: { object: { entries: [{ name: 'z.md', type: 'blob', object: blob('oid-z', '第四层') }] } } } })
      }
    }
    if (url === `${REPO}/contents/docs/posts/notes/big.md?ref=writer-test`) return json(200, { type: 'file', sha: 'oid-big', encoding: 'base64', content: b64('完整的大文件') })
    if (url === `${REPO}/contents/docs/posts/notes/deep/x.md?ref=writer-test`) return json(200, { type: 'file', sha: 'oid-x', encoding: 'base64', content: b64('REST 取的') })
    return json(404, {})
  })
  const posts = await createGitHubBackend(target, TOKEN).listPosts()
  assert.deepEqual(posts, [
    { path: 'docs/posts/hello-world.md', slug: 'hello-world', sha: 'oid-hw', text: '你好' },
    { path: 'docs/posts/notes/big.md', slug: 'notes/big', sha: 'oid-big', text: '完整的大文件' },
    { path: 'docs/posts/notes/deep/more/z.md', slug: 'notes/deep/more/z', sha: 'oid-z', text: '第四层' },
    { path: 'docs/posts/notes/deep/x.md', slug: 'notes/deep/x', sha: 'oid-x', text: 'REST 取的' },
    { path: 'docs/posts/notes/vue.md', slug: 'notes/vue', sha: 'oid-vue', text: 'Vue 笔记' }
  ])
  assert.deepEqual(queries[0].variables, { owner: 'chenyanwen1218', name: 'ymy', expression: 'writer-test:docs/posts' })
  assert.match(queries[0].query, /repository\(owner: \$owner, name: \$name\)/)
  assert.match(queries[0].query, /object\(expression: \$expression\)/)
  assert.match(queries[0].query, /on Blob \{ oid text isBinary isTruncated \}/)
  assert.match(queries[0].query, /on Tree \{ entries \{ name type object/)
  checkCommon()
})

test('listPosts：docs/posts 不存在时返回空列表；GraphQL 报错转成错误码', async () => {
  fakeFetch(() => json(200, { data: { repository: { object: null } } }))
  assert.deepEqual(await createGitHubBackend(target, TOKEN).listPosts(), [])
  fakeFetch(() => json(200, { data: null, errors: [{ type: 'NOT_FOUND', message: "Could not resolve to a Repository with the name 'x/y'." }] }))
  await rejects(createGitHubBackend(target, TOKEN).listPosts(), 'not_found')
  fakeFetch(() => json(200, { errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible by personal access token' }] }))
  await rejects(createGitHubBackend(target, TOKEN).listPosts(), 'forbidden')
  fakeFetch(() => json(200, { errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }))
  await rejects(createGitHubBackend(target, TOKEN).listPosts(), 'rate_limited')
  fakeFetch(() => json(401, { message: 'Bad credentials' }))
  await rejects(createGitHubBackend(target, TOKEN).listPosts(), 'unauthorized')
})

test('commit：先取 headOid，再用 createCommitOnBranch 一次提交；文本和二进制的 base64 都对', async () => {
  const text = '---\ntitle: 中文标题\n---\n\n正文：你好，世界 😀\n'
  const allBytes = new Uint8Array(256).map((_, i) => i)
  const big = new Uint8Array(300_000).map((_, i) => (i * 7919) % 256) // 比 String.fromCharCode 一次能吃下的多得多
  let mutation: any
  fakeFetch(({ url, body }) => {
    if (url === `${REPO}/git/ref/heads/writer-test`) return json(200, { object: { sha: 'head-oid-1' } })
    if (url === 'https://api.github.com/graphql') {
      mutation = body
      return json(200, { data: { createCommitOnBranch: { commit: { oid: 'new-oid', url: 'https://github.com/chenyanwen1218/ymy/commit/new-oid' } } } })
    }
    return json(404, {})
  })
  const result = await createGitHubBackend(target, TOKEN).commit({
    message: '发布文章：中文标题\n\n第二行是说明',
    additions: [
      { path: 'docs/posts/a.md', content: text },
      { path: 'docs/public/img/uploads/2026/12/aaaaaaaa.webp', content: new Blob([allBytes], { type: 'image/webp' }) },
      { path: 'docs/public/img/uploads/2026/12/bbbbbbbb.webp', content: new Blob([big]) }
    ],
    deletions: ['docs/posts/old.md']
  })
  assert.deepEqual(result, { oid: 'new-oid', url: 'https://github.com/chenyanwen1218/ymy/commit/new-oid' })
  assert.equal(calls[0].url, `${REPO}/git/ref/heads/writer-test`)
  assert.match(mutation.query, /mutation\s+\w*\(\$input: CreateCommitOnBranchInput!\)/)
  assert.match(mutation.query, /createCommitOnBranch\(input: \$input\)\s*\{\s*commit\s*\{\s*oid url\s*\}/)
  const input = mutation.variables.input
  assert.deepEqual(input.branch, { repositoryNameWithOwner: 'chenyanwen1218/ymy', branchName: 'writer-test' })
  assert.equal(input.expectedHeadOid, 'head-oid-1')
  assert.deepEqual(input.message, { headline: '发布文章：中文标题', body: '第二行是说明' })
  assert.deepEqual(input.fileChanges.deletions, [{ path: 'docs/posts/old.md' }])
  const [a, b, c] = input.fileChanges.additions
  assert.equal(a.path, 'docs/posts/a.md')
  assert.equal(Buffer.from(a.contents, 'base64').toString('utf8'), text)
  assert.equal(a.contents, b64(text))
  assert.deepEqual(new Uint8Array(Buffer.from(b.contents, 'base64')), allBytes)
  assert.deepEqual(new Uint8Array(Buffer.from(c.contents, 'base64')), big)
  checkCommon()
})

test('commit：调用方给了 expectedHeadOid 就用它，不再去取', async () => {
  let input: any
  fakeFetch(({ url, body }) => {
    if (url.endsWith('/graphql')) {
      input = body.variables.input
      return json(200, { data: { createCommitOnBranch: { commit: { oid: 'o2', url: '' } } } })
    }
    return json(500, {})
  })
  const result = await createGitHubBackend(target, TOKEN).commit({ message: '删除文章：甲', additions: [], deletions: ['docs/posts/a.md'], expectedHeadOid: 'given' })
  assert.equal(calls.length, 1)
  assert.equal(input.expectedHeadOid, 'given')
  assert.deepEqual(input.message, { headline: '删除文章：甲' })
  assert.deepEqual(input.fileChanges, { additions: [], deletions: [{ path: 'docs/posts/a.md' }] })
  assert.equal(result.url, 'https://github.com/chenyanwen1218/ymy/commit/o2')
})

test('commit：分支被别处改过转成 conflict；其他错误也有对应的码', async () => {
  const commitWith = (reply: () => Response) => {
    fakeFetch(({ url }) => (url.endsWith('/graphql') ? reply() : json(200, { object: { sha: 'h' } })))
    return createGitHubBackend(target, TOKEN).commit({ message: 'x', additions: [{ path: 'docs/posts/a.md', content: 'a' }] })
  }
  const stale = 'Expected branch to point to "1111111111111111111111111111111111111111" but it did not. Pull and try again.'
  await rejects(commitWith(() => json(200, { data: { createCommitOnBranch: null }, errors: [{ type: 'STALE_DATA', message: stale }] })), 'conflict', /别处/)
  await rejects(commitWith(() => json(200, { data: null, errors: [{ message: stale }] })), 'conflict')
  await rejects(commitWith(() => json(200, { errors: [{ type: 'FORBIDDEN', message: 'Resource not accessible by personal access token' }] })), 'forbidden')
  await rejects(commitWith(() => json(200, { errors: [{ message: 'A path was requested for deletion which does not exist as of commit oid `abc`' }] })), 'not_found')
  await rejects(commitWith(() => json(403, { message: 'You have exceeded a secondary rate limit' }, { 'retry-after': '60' })), 'rate_limited', /1 分钟/)
  await rejects(
    commitWith(() => {
      throw new TypeError('network down')
    }),
    'network',
    /不确定这次有没有提交成功/
  )
})

test('headOid：取分支最新提交；分支不存在报 not_found 并说明怎么办', async () => {
  fakeFetch(({ url }) => (url === `${REPO}/git/ref/heads/writer-test` ? json(200, { object: { sha: 'abc123' } }) : json(404, {})))
  assert.equal(await createGitHubBackend(target, TOKEN).headOid(), 'abc123')
  fakeFetch(() => json(404, { message: 'Not Found' }))
  await rejects(createGitHubBackend(target, TOKEN).headOid(), 'not_found', /重新登录/)
})

test('deployState：不部署的分支是 none；按 Actions 运行的状态换算；查不到不抛错', async () => {
  fakeFetch(() => json(500, {}))
  assert.equal(await createGitHubBackend(target, TOKEN).deployState('abc'), 'none')
  assert.equal(calls.length, 0)

  const main = { ...target, branch: 'main', deploys: true }
  const state = async (reply: () => Response) => {
    fakeFetch(reply)
    return createGitHubBackend(main, TOKEN).deployState('commit-1')
  }
  const runs = (...list: object[]) => () => json(200, { total_count: list.length, workflow_runs: list })
  const run = (status: string, conclusion: string | null = null, name = '部署到 GitHub Pages') => ({ name, event: 'push', status, conclusion })

  assert.equal(await state(runs()), 'pending')
  assert.equal(calls[0].url, `${REPO}/actions/runs?head_sha=commit-1&per_page=5`)
  checkCommon()
  for (const s of ['queued', 'waiting', 'requested', 'pending']) assert.equal(await state(runs(run(s))), 'pending', s)
  assert.equal(await state(runs(run('in_progress'))), 'running')
  assert.equal(await state(runs(run('completed', 'success'))), 'success')
  assert.equal(await state(runs(run('completed', 'failure'))), 'failure')
  assert.equal(await state(runs(run('completed', 'cancelled'))), 'failure')
  // 有好几个运行时，挑名字里有「部署」的那个
  assert.equal(
    await state(runs({ name: 'CodeQL', event: 'dynamic', status: 'completed', conclusion: 'failure' }, run('in_progress'))),
    'running'
  )
  assert.equal(await state(runs({ name: 'build', event: 'push', status: 'completed', conclusion: 'success' })), 'success')
  // 令牌没有 Actions 读权限、网络出错：unknown
  assert.equal(await state(() => json(403, { message: 'Resource not accessible by personal access token' })), 'unknown')
  assert.equal(await state(() => json(404, { message: 'Not Found' })), 'unknown')
  assert.equal(
    await state(() => {
      throw new TypeError('offline')
    }),
    'unknown'
  )
})

test('rawUrl：raw.githubusercontent.com 地址，路径每段编码，不带令牌', () => {
  const gh = createGitHubBackend(target, TOKEN)
  assert.equal(
    gh.rawUrl('docs/public/img/uploads/2026/12/abc12345.webp'),
    'https://raw.githubusercontent.com/chenyanwen1218/ymy/writer-test/docs/public/img/uploads/2026/12/abc12345.webp'
  )
  assert.equal(
    gh.rawUrl('docs/posts/assets/作用域 链.svg'),
    'https://raw.githubusercontent.com/chenyanwen1218/ymy/writer-test/docs/posts/assets/%E4%BD%9C%E7%94%A8%E5%9F%9F%20%E9%93%BE.svg'
  )
  assert.equal(gh.mode, 'github')
  assert.equal(gh.target, target)
})
