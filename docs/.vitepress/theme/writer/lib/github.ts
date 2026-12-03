/*
 * 用 GitHub 接口读写仓库。直接用 fetch，只连 api.github.com：
 * - REST：登录检查、读单个文件、查分支、查部署进度
 * - GraphQL：一次拿到所有文章的全文；一次提交多个文件（createCommitOnBranch，要么全成功要么全不生效）
 * 令牌只放在请求头 Authorization 里，不进地址、不打印。
 */
import type { CommitResult, DeployState, FileAddition, RemotePost, WriterBackend, WriterTarget, WriterViewer } from '../types'
import { WriterError } from '../types'
import { POSTS_DIR } from '../constants'
import { base64ToText, contentToBase64 } from './base64'
import { pathToSlug } from './paths'

const API = 'https://api.github.com'
const GRAPHQL = 'https://api.github.com/graphql'
/** 普通请求等 30 秒；提交可能带好几张图片，等 2 分钟 */
const TIMEOUT = 30_000
const COMMIT_TIMEOUT = 120_000

const TOKEN_HELP =
  '请到 GitHub 的 Settings → Developer settings → Personal access tokens → Fine-grained tokens 新建一个令牌：Repository access 选 ymy 仓库，Permissions 里把 Contents 设成 Read and write，然后用新令牌重新登录。'

/** 路径每一段分别编码，/ 保留 */
const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/')

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined
}

async function errorMessage(res: Response): Promise<string> {
  try {
    const data = await res.clone().json()
    return typeof data?.message === 'string' ? data.message : ''
  } catch {
    return ''
  }
}

function rateLimitError(res: Response): WriterError {
  const reset = Number(res.headers.get('x-ratelimit-reset'))
  const retry = Number(res.headers.get('retry-after'))
  const seconds = retry > 0 ? retry : reset > 0 ? reset - Date.now() / 1000 : 0
  const minutes = Math.max(1, Math.ceil(seconds / 60))
  return new WriterError('rate_limited', `请求太频繁，GitHub 暂时限制了访问。请等 ${minutes} 分钟左右再试。`)
}

function isRateLimited(res: Response, message: string): boolean {
  if (res.status !== 403 && res.status !== 429) return false
  return res.status === 429 || res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(message)
}

/** 把 GitHub 的出错响应换成给用户看的 WriterError。what：在找什么（404 时用） */
async function httpError(res: Response, what: string): Promise<WriterError> {
  const message = await errorMessage(res)
  const detail = message ? `（GitHub 的原话：${message}）` : ''
  if (isRateLimited(res, message)) return rateLimitError(res)
  if (res.status === 401) return new WriterError('unauthorized', `令牌无效或已经过期。${TOKEN_HELP}`)
  if (res.status === 403) return new WriterError('forbidden', `令牌没有权限做这件事${detail}。${TOKEN_HELP}`)
  if (res.status === 404) return new WriterError('not_found', `找不到${/^[\w-]/.test(what) ? ' ' : ''}${what}${detail}。`)
  if (res.status === 409) return new WriterError('conflict', `仓库在这期间被别处更新过${detail}。请刷新后再试。`)
  if (res.status >= 500) return new WriterError('unknown', `GitHub 暂时出了问题（${res.status}），请过一会儿再试。`)
  return new WriterError('unknown', `GitHub 拒绝了这次请求（${res.status}）${detail}。`)
}

interface GraphQLError {
  type?: string
  message?: string
}

function graphqlError(errors: GraphQLError[]): WriterError {
  const message = errors.map((e) => e.message).filter(Boolean).join('；')
  const types = errors.map((e) => e.type)
  if (/expected branch to point to/i.test(message) || types.includes('STALE_DATA')) {
    return new WriterError('conflict', '仓库在你读取之后被别处更新过（例如在另一台设备上发布过），这次没有提交。请刷新后再试。')
  }
  if (types.includes('RATE_LIMITED') || /rate limit/i.test(message)) {
    return new WriterError('rate_limited', '请求太频繁，GitHub 暂时限制了访问。请等几分钟再试。')
  }
  if (types.includes('FORBIDDEN') || /not accessible|permission/i.test(message)) {
    return new WriterError('forbidden', `令牌没有权限做这件事（GitHub 的原话：${message}）。${TOKEN_HELP}`)
  }
  if (types.includes('NOT_FOUND') || /does not exist|could not resolve/i.test(message)) {
    return new WriterError('not_found', `仓库、分支或文件不存在（GitHub 的原话：${message}）。`)
  }
  return new WriterError('unknown', `GitHub 返回了错误：${message || '没有说明'}。`)
}

interface TreeEntry {
  name: string
  type: string
  object?: {
    oid?: string
    text?: string | null
    isBinary?: boolean | null
    isTruncated?: boolean
    entries?: TreeEntry[]
  } | null
}

/**
 * docs/posts 下面三层：文件夹本身、子文件夹、子文件夹的子文件夹。再深的文件夹另外查一次。
 * Blob.text 对大文件会被截断（isTruncated）、对二进制是 null，这两种情况改用 REST 读。
 */
const LIST_QUERY = `
fragment PostFile on Blob { oid text isBinary isTruncated }
fragment Dir2 on Tree { entries { name type object { ...PostFile } } }
fragment Dir1 on Tree { entries { name type object { ...PostFile ...Dir2 } } }
fragment Dir0 on Tree { entries { name type object { ...PostFile ...Dir1 } } }
query ListPosts($owner: String!, $name: String!, $expression: String!) {
  repository(owner: $owner, name: $name) {
    object(expression: $expression) { ...Dir0 }
  }
}`

const COMMIT_MUTATION = `
mutation CommitOnBranch($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input: $input) {
    commit { oid url }
  }
}`

interface RepoInfo {
  permissions?: { push?: boolean }
}

export function createGitHubBackend(target: WriterTarget, token: string): WriterBackend {
  const auth = String(token ?? '').trim()
  const { owner, repo, branch } = target
  const repoApi = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`

  async function send(url: string, init: { method?: string; body?: string; timeout?: number } = {}): Promise<Response> {
    // 请求头只能放可见的英文字符；复制时带进来中文、空格或换行，fetch 会直接报错，这里先说清楚
    if (!/^[\x21-\x7e]+$/.test(auth)) {
      throw new WriterError('unauthorized', '令牌格式不对：里面不能有空格、换行或中文。请重新复制 GitHub 上显示的令牌（一般以 github_pat_ 开头）。')
    }
    const headers: Record<string, string> = {
      Authorization: `Bearer ${auth}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
    if (init.body !== undefined) headers['Content-Type'] = 'application/json'
    try {
      // no-store：浏览器默认会把 GitHub 的回复缓存 60 秒，刚提交完再读会读到旧内容
      return await fetch(url, {
        method: init.method ?? 'GET',
        headers,
        body: init.body,
        cache: 'no-store',
        signal: timeoutSignal(init.timeout ?? TIMEOUT)
      })
    } catch (e) {
      const name = (e as Error)?.name
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new WriterError('network', 'GitHub 很久没有回应，请检查网络后再试。')
      }
      throw new WriterError('network', '连不上 GitHub，请检查网络后再试。')
    }
  }

  /** GET 一个 REST 接口，返回 JSON。what：在找什么，出错信息里用 */
  async function getJson<T>(url: string, what: string): Promise<T> {
    const res = await send(url)
    if (!res.ok) throw await httpError(res, what)
    return (await res.json()) as T
  }

  async function graphql<T>(query: string, variables: Record<string, unknown>, timeout?: number): Promise<T> {
    const res = await send(GRAPHQL, { method: 'POST', body: JSON.stringify({ query, variables }), timeout })
    if (!res.ok) throw await httpError(res, '仓库')
    let json: { data?: T; errors?: GraphQLError[] }
    try {
      json = await res.json()
    } catch {
      throw new WriterError('unknown', 'GitHub 返回的内容读不懂，请过一会儿再试。')
    }
    if (json.errors?.length) throw graphqlError(json.errors)
    return json.data as T
  }

  async function headOid(): Promise<string> {
    try {
      const ref = await getJson<{ object: { sha: string } }>(`${repoApi}/git/ref/heads/${encPath(branch)}`, `${branch} 分支`)
      return ref.object.sha
    } catch (e) {
      if (e instanceof WriterError && e.code === 'not_found' && branch !== 'main') {
        throw new WriterError('not_found', `仓库里没有 ${branch} 分支。请退出后重新登录一次，登录时会自动建好这个分支。`)
      }
      throw e
    }
  }

  /** 试用分支不存在时，从 main 的最新提交建一个 */
  async function createBranch(): Promise<void> {
    const main = await getJson<{ object: { sha: string } }>(`${repoApi}/git/ref/heads/main`, `${owner}/${repo} 仓库的 main 分支，没法从它建试用分支`)
    const res = await send(`${repoApi}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: main.object.sha })
    })
    // 422：分支已经有了（比如另一个页面刚建好），当作成功
    if (!res.ok && res.status !== 422) {
      const err = await httpError(res, `${branch} 分支`)
      if (err.code === 'forbidden') {
        throw new WriterError('forbidden', `令牌不能在仓库里新建 ${branch} 分支，说明它没有写权限。${TOKEN_HELP}`)
      }
      throw err
    }
  }

  async function verify(): Promise<WriterViewer> {
    const user = await getJson<{ login: string; name?: string | null; avatar_url?: string }>(`${API}/user`, '登录的用户')

    const repoRes = await send(repoApi)
    if (repoRes.status === 404 || (repoRes.status === 403 && !isRateLimited(repoRes, await errorMessage(repoRes)))) {
      throw new WriterError('forbidden', `找不到 ${owner}/${repo} 仓库，或者这个令牌没有它的权限。${TOKEN_HELP}`)
    }
    if (!repoRes.ok) throw await httpError(repoRes, `${owner}/${repo} 仓库`)
    const info = (await repoRes.json()) as RepoInfo
    if (info.permissions?.push !== true) {
      throw new WriterError('forbidden', `登录的账号 ${user.login} 没有 ${owner}/${repo} 仓库的写权限，发布不了文章。${TOKEN_HELP}`)
    }

    const branchRes = await send(`${repoApi}/branches/${encPath(branch)}`)
    if (branchRes.status === 404) {
      if (branch === 'main') throw new WriterError('not_found', `${owner}/${repo} 仓库里没有 main 分支，请检查仓库设置。`)
      await createBranch()
    } else if (!branchRes.ok) {
      throw await httpError(branchRes, `${branch} 分支`)
    }
    return { login: user.login, name: user.name ?? null, avatarUrl: user.avatar_url ?? '' }
  }

  async function readFile(path: string): Promise<{ text: string; sha: string } | null> {
    const res = await send(`${repoApi}/contents/${encPath(path)}?ref=${encodeURIComponent(branch)}`)
    if (res.status === 404) return null
    if (!res.ok) throw await httpError(res, path)
    const data = (await res.json()) as { type?: string; sha: string; content?: string; encoding?: string }
    if (Array.isArray(data) || data.type !== 'file') return null
    let content = data.content ?? ''
    if (data.encoding !== 'base64') {
      // 超过 1 MB 的文件 contents 接口不带内容，改从 blob 接口取
      const blob = await getJson<{ content: string; encoding: string }>(`${repoApi}/git/blobs/${data.sha}`, path)
      content = blob.content
    }
    return { text: base64ToText(content), sha: data.sha }
  }

  async function listDir(dir: string): Promise<RemotePost[]> {
    const data = await graphql<{ repository: { object: { entries?: TreeEntry[] } | null } | null }>(LIST_QUERY, {
      owner,
      name: repo,
      expression: `${branch}:${dir}`
    })
    const posts: RemotePost[] = []
    const pending: Promise<void>[] = []
    const walk = (entries: TreeEntry[] | undefined, prefix: string, depth: number) => {
      for (const entry of entries ?? []) {
        const path = `${prefix}/${entry.name}`
        const obj = entry.object
        if (entry.type === 'tree') {
          if (depth < 2) walk(obj?.entries, path, depth + 1)
          else pending.push(listDir(path).then((more) => void posts.push(...more)))
        } else if (entry.type === 'blob' && entry.name.endsWith('.md') && obj?.oid) {
          if (typeof obj.text === 'string' && !obj.isTruncated && !obj.isBinary) {
            posts.push({ path, slug: pathToSlug(path), sha: obj.oid, text: obj.text })
          } else {
            pending.push(
              readFile(path).then((file) => {
                if (file) posts.push({ path, slug: pathToSlug(path), sha: file.sha, text: file.text })
              })
            )
          }
        }
      }
    }
    walk(data.repository?.object?.entries, dir, 0)
    await Promise.all(pending)
    return posts
  }

  async function listPosts(): Promise<RemotePost[]> {
    const posts = await listDir(POSTS_DIR)
    return posts.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  }

  async function commit(input: {
    message: string
    additions: FileAddition[]
    deletions?: string[]
    expectedHeadOid?: string
  }): Promise<CommitResult> {
    const expectedHeadOid = input.expectedHeadOid || (await headOid())
    const [headline, ...rest] = input.message.trim().split('\n')
    const body = rest.join('\n').trim()
    const additions = await Promise.all(
      input.additions.map(async (a) => ({ path: a.path, contents: await contentToBase64(a.content) }))
    )
    const variables = {
      input: {
        branch: { repositoryNameWithOwner: `${owner}/${repo}`, branchName: branch },
        message: body ? { headline, body } : { headline },
        expectedHeadOid,
        fileChanges: { additions, deletions: (input.deletions ?? []).map((path) => ({ path })) }
      }
    }
    let data: { createCommitOnBranch?: { commit?: { oid: string; url?: string } | null } | null }
    try {
      data = await graphql(COMMIT_MUTATION, variables, COMMIT_TIMEOUT)
    } catch (e) {
      if (e instanceof WriterError && e.code === 'network') {
        throw new WriterError('network', '网络断了，不确定这次有没有提交成功。请检查网络后刷新文章列表看看，没发出去的话再发布一次。')
      }
      throw e
    }
    const c = data?.createCommitOnBranch?.commit
    if (!c?.oid) throw new WriterError('unknown', 'GitHub 没有返回新提交的信息。请刷新文章列表看看有没有发布成功。')
    return { oid: c.oid, url: c.url || `https://github.com/${owner}/${repo}/commit/${c.oid}` }
  }

  async function deployState(commitOid: string): Promise<DeployState> {
    if (!target.deploys) return 'none'
    try {
      const res = await send(`${repoApi}/actions/runs?head_sha=${encodeURIComponent(commitOid)}&per_page=5`)
      // 令牌可能没有 Actions 的读权限（403/404），这时查不到，不算出错
      if (!res.ok) return 'unknown'
      const data = (await res.json()) as { workflow_runs?: { name?: string; event?: string; status?: string; conclusion?: string | null }[] }
      const runs = data.workflow_runs ?? []
      const run = runs.find((r) => String(r.name ?? '').includes('部署')) ?? runs.find((r) => r.event === 'push')
      // 刚提交时运行记录还没出现
      if (!run) return 'pending'
      if (run.status === 'completed') return run.conclusion === 'success' ? 'success' : 'failure'
      if (run.status === 'in_progress') return 'running'
      return 'pending'
    } catch {
      return 'unknown'
    }
  }

  function rawUrl(repoPath: string): string {
    // 仓库是公开的，raw 地址不用令牌也能打开
    return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encPath(branch)}/${encPath(repoPath)}`
  }

  return { mode: 'github', target, verify, listPosts, readFile, commit, headOid, deployState, rawUrl }
}
