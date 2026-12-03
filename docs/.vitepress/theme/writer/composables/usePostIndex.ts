/* 文章列表的数据（仓库里的文章 + 本地稿子）。列表页和编辑页共用，切换页面时不用每次重新读 */
import { computed, reactive } from 'vue'
import type { LocalDraft, PostMeta, RemotePost, WriterBackend } from '../types'
import { parsePost } from '../lib/frontmatter'
import { listDrafts } from '../lib/drafts'
import { pathToSlug } from '../lib/paths'
import { dateSortKey, errorCode, errorText } from './utils'
import { waitForSaves } from './useAutosave'

export interface PostEntry {
  path: string
  slug: string
  sha: string
  meta: PostMeta
  /** 文章开头的信息（front matter）写错了，读不出属性；点进去会看到原因 */
  broken?: boolean
}

interface IndexState {
  /** 仓库里的文章，按发布时间从新到旧；还没读过是 null */
  posts: PostEntry[] | null
  /** 本地的稿子（自动保存的、还没发布的修改和新文章） */
  drafts: LocalDraft[]
  loading: boolean
  error: string
  /** 出错时 WriterError 的 code（unauthorized 时要重新登录） */
  errorCode: string
  loadedAt: number
}

export const postIndex = reactive<IndexState>({
  posts: null,
  drafts: [],
  loading: false,
  error: '',
  errorCode: '',
  loadedAt: 0
})

let inflight: Promise<void> | null = null
/** 正在读的时候又要求重新读（force）：等这次读完再读一次 */
let queued: Promise<void> | null = null
/** 退出登录时加一，之前还没回来的请求结果就不要了 */
let generation = 0

function toEntry(p: RemotePost): PostEntry {
  const base = { path: p.path, slug: p.slug || pathToSlug(p.path), sha: p.sha }
  try {
    return { ...base, meta: parsePost(p.text).meta }
  } catch {
    // front matter 写坏了的文章也列出来，至少能点进去看原因
    return { ...base, broken: true, meta: { title: '', date: '', tags: [], categories: [], draft: false, comments: true } }
  }
}

/** 读仓库里的文章。30 秒内读过就不再读，除非 force */
export function loadPosts(backend: WriterBackend, opts: { force?: boolean } = {}): Promise<void> {
  if (inflight) {
    if (!opts.force) return inflight
    // 正在读的那次可能是发布、删除之前开始的，结果是旧的
    queued ??= inflight.then(() => {
      queued = null
      return loadPosts(backend, { force: true })
    })
    return queued
  }
  if (!opts.force && postIndex.posts && Date.now() - postIndex.loadedAt < 30_000) return Promise.resolve()
  const gen = generation
  postIndex.loading = true
  postIndex.error = ''
  postIndex.errorCode = ''
  const task = (async () => {
    try {
      const remote = await backend.listPosts()
      if (gen !== generation) return
      postIndex.posts = remote.map(toEntry).sort((a, b) => dateSortKey(b.meta.date) - dateSortKey(a.meta.date))
      postIndex.loadedAt = Date.now()
    } catch (err) {
      if (gen === generation) {
        postIndex.error = errorText(err)
        postIndex.errorCode = errorCode(err) ?? ''
      }
    } finally {
      if (gen === generation) postIndex.loading = false
      if (inflight === task) inflight = null
    }
  })()
  inflight = task
  return task
}

/** 读本地稿子。先等正在进行的自动保存写完，免得刚离开编辑页时漏掉最新的稿子 */
export async function loadDrafts() {
  const gen = generation
  await waitForSaves()
  try {
    const drafts = await listDrafts()
    if (gen === generation) postIndex.drafts = drafts
  } catch {
    // 读不到本地稿子（例如浏览器禁用了存储）不影响文章列表
  }
}

/** 下次打开列表时重新读 */
export function invalidatePosts() {
  postIndex.loadedAt = 0
}

export function resetPostIndex() {
  generation++
  inflight = null
  queued = null
  Object.assign(postIndex, { posts: null, drafts: [], loading: false, error: '', errorCode: '', loadedAt: 0 })
}

function collect(key: 'tags' | 'categories') {
  const count = new Map<string, number>()
  for (const p of postIndex.posts ?? []) {
    for (const t of p.meta[key] ?? []) count.set(t, (count.get(t) ?? 0) + 1)
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN')).map(([name]) => name)
}

/** 仓库里已有的标签、分类（用得多的排前面），编辑页输入时做提示 */
export const knownTags = computed(() => collect('tags'))
export const knownCategories = computed(() => collect('categories'))
