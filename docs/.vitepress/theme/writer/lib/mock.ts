/*
 * 在自己电脑上测试写作台用的模拟仓库：和 GitHub 版是同一个接口，不连 GitHub 也能把新建、编辑、发布、冲突都走一遍。
 * 数据存在浏览器 localStorage 里（图片转成 data URL 存）；没有 localStorage 时（Node 里跑测试）存在内存里。
 * localStorage 一般只能存 5 MB 左右，图片多了会存满，这时用 resetMockRepo() 清空重来。
 */
import type { CommitResult, DeployState, FileAddition, RemotePost, WriterBackend, WriterTarget, WriterViewer } from '../types'
import { WriterError } from '../types'
import { MOCK_STORAGE_KEY, POSTS_DIR, PUBLIC_DIR } from '../constants'
import { base64ToText, bytesToBase64 } from './base64'
import { randomHex } from './ids'
import { pathToSlug } from './paths'

interface MockFile {
  /** 文本文件的内容 */
  text?: string
  /** 二进制文件（图片）的 data URL */
  dataUrl?: string
  sha: string
}

interface MockCommit {
  oid: string
  message: string
  time: number
}

interface MockState {
  version: 1
  head: string
  files: Record<string, MockFile>
  commits: MockCommit[]
}

/** 只留最近的提交记录，部署进度要用到提交时间 */
const KEEP_COMMITS = 50

const CONFLICT_MESSAGE = '仓库在你读取之后被别处更新过（例如在另一台设备上发布过），这次没有提交。请刷新后再试。'

/** 没有 localStorage 时存在这里（存 JSON 文本，和 localStorage 一样每次读出来都是新的一份） */
let memory: string | null = null

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function load(): MockState | null {
  const s = storage()
  let raw: string | null
  try {
    raw = s ? s.getItem(MOCK_STORAGE_KEY) : memory
  } catch {
    raw = memory
  }
  if (!raw) return null
  try {
    const state = JSON.parse(raw) as MockState
    return state?.version === 1 && state.files && state.head ? state : null
  } catch {
    return null
  }
}

function save(state: MockState): void {
  const raw = JSON.stringify(state)
  const s = storage()
  if (!s) {
    memory = raw
    return
  }
  try {
    s.setItem(MOCK_STORAGE_KEY, raw)
  } catch {
    throw new WriterError('unknown', '模拟仓库存满了（浏览器本地存储一般只能存 5 MB 左右，图片占地方）。请清空模拟仓库后再试。')
  }
}

/** 对内容算一个 hash 当作文件的 sha（FNV-1a，两种初始值拼成 16 位十六进制） */
function hash(text: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193 ^ text.length
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 0x01000193) >>> 0
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

function emptyState(): MockState {
  return { version: 1, head: randomHex(), files: {}, commits: [] }
}

function ensureState(seed?: { path: string; text: string }[]): MockState {
  const state = load()
  const unused = state && !Object.keys(state.files).length && !state.commits.length
  if (state && !(unused && seed?.length)) return state
  const next = emptyState()
  for (const f of seed ?? []) next.files[f.path] = { text: f.text, sha: hash(f.text) }
  save(next)
  return next
}

function checkPath(path: string): void {
  if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').some((s) => s === '' || s === '.' || s === '..')) {
    throw new WriterError('invalid', `文件路径不对：${path}`)
  }
}

const MIME: Record<string, string> = {
  svg: 'image/svg+xml',
  md: 'text/markdown',
  txt: 'text/plain',
  json: 'application/json'
}

/** 本地开发服务器上网站的根路径（一般是 /） */
function siteBase(): string {
  const base = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL
  return typeof base === 'string' && base ? base.replace(/\/*$/, '/') : '/'
}

/** 模拟「别处改了这篇文章」（例如在另一台设备上发布过），用来测试冲突提示。text 为 null 时模拟别处删掉了它 */
export function simulateRemoteEdit(path: string, text: string | null): void {
  const state = load() ?? emptyState()
  if (text === null) delete state.files[path]
  else state.files[path] = { text, sha: hash(text) }
  const oid = randomHex()
  state.head = oid
  state.commits = [...state.commits, { oid, message: `别处的修改：${path}`, time: Date.now() }].slice(-KEEP_COMMITS)
  save(state)
}

/** 清空模拟仓库。下次使用时会重新用 seed 初始化 */
export function resetMockRepo(): void {
  memory = null
  try {
    storage()?.removeItem(MOCK_STORAGE_KEY)
  } catch {}
}

export function createMockBackend(target: WriterTarget, seed?: { path: string; text: string }[]): WriterBackend {
  ensureState(seed)
  const commitUrl = (oid: string) => `https://github.com/${target.owner}/${target.repo}/commit/${oid}`

  async function verify(): Promise<WriterViewer> {
    ensureState(seed)
    return { login: 'local-test', name: '本地测试', avatarUrl: '' }
  }

  async function listPosts(): Promise<RemotePost[]> {
    const state = ensureState(seed)
    return Object.entries(state.files)
      .filter(([path, f]) => path.startsWith(POSTS_DIR + '/') && path.endsWith('.md') && typeof f.text === 'string')
      .map(([path, f]) => ({ path, slug: pathToSlug(path), sha: f.sha, text: f.text as string }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  }

  async function readFile(path: string): Promise<{ text: string; sha: string } | null> {
    const f = ensureState(seed).files[path]
    if (!f) return null
    if (typeof f.text === 'string') return { text: f.text, sha: f.sha }
    return { text: base64ToText(f.dataUrl?.split(',')[1] ?? ''), sha: f.sha }
  }

  async function commit(input: {
    message: string
    additions: FileAddition[]
    deletions?: string[]
    expectedHeadOid?: string
  }): Promise<CommitResult> {
    // 先把图片转好，再一口气读、查、写，中间不 await，避免两次提交交错
    const files: [string, MockFile][] = []
    for (const a of input.additions) {
      checkPath(a.path)
      if (typeof a.content === 'string') {
        files.push([a.path, { text: a.content, sha: hash(a.content) }])
      } else {
        const b64 = bytesToBase64(new Uint8Array(await a.content.arrayBuffer()))
        files.push([a.path, { dataUrl: `data:${a.content.type || 'application/octet-stream'};base64,${b64}`, sha: hash(b64) }])
      }
    }
    const state = ensureState(seed)
    if (input.expectedHeadOid && input.expectedHeadOid !== state.head) throw new WriterError('conflict', CONFLICT_MESSAGE)
    for (const path of input.deletions ?? []) {
      if (!state.files[path]) throw new WriterError('not_found', `要删除的文件 ${path} 在仓库里已经不存在了。请刷新文章列表。`)
      delete state.files[path]
    }
    for (const [path, f] of files) state.files[path] = f
    const oid = randomHex()
    state.head = oid
    state.commits = [...state.commits, { oid, message: input.message, time: Date.now() }].slice(-KEEP_COMMITS)
    save(state)
    return { oid, url: commitUrl(oid) }
  }

  async function headOid(): Promise<string> {
    return ensureState(seed).head
  }

  /** 模拟部署进度：提交后 3 秒内排队，3 到 8 秒部署中，之后完成 */
  async function deployState(commitOid: string): Promise<DeployState> {
    if (!target.deploys) return 'none'
    const c = load()?.commits.find((x) => x.oid === commitOid)
    if (!c) return 'unknown'
    const elapsed = Date.now() - c.time
    return elapsed < 3000 ? 'pending' : elapsed < 8000 ? 'running' : 'success'
  }

  /**
   * 图片预览地址：模拟仓库里有这个文件就返回 data URL；
   * 没有就当它是网站本身的文件（docs/public 里的），返回本地开发服务器上的地址；docs/posts 下的附图返回 ''。
   */
  function rawUrl(repoPath: string): string {
    const f = load()?.files[repoPath]
    if (f?.dataUrl) return f.dataUrl
    if (typeof f?.text === 'string') {
      const ext = repoPath.split('.').pop()?.toLowerCase() ?? ''
      return `data:${MIME[ext] ?? 'text/plain'};charset=utf-8,${encodeURIComponent(f.text)}`
    }
    if (repoPath.startsWith(PUBLIC_DIR + '/')) return siteBase() + repoPath.slice(PUBLIC_DIR.length + 1)
    return ''
  }

  return { mode: 'mock', target, verify, listPosts, readFile, commit, headOid, deployState, rawUrl }
}
