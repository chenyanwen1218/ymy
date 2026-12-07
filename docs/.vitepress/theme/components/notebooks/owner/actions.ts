/*
 * 博主改笔记本：新建、改信息、删除，删一页、调页的顺序，发布写好的页。每件事是一次提交（发布的页多时分几次）。
 *
 * 改之前先读仓库里这本最新的数据（不是网站构建时的版本），提交时带上读的时候分支的位置（expectedHeadOid）：
 * 这期间别处（例如另一台设备）提交过就不会盖掉那边的修改，而是重新读一遍、再做一次；连着两次都碰上才告诉博主。
 * 自己刚提交过、分支也没再动过时，直接用刚提交的内容，不再读一遍。
 * 本地测试（?owner=mock）的模拟仓库一开始是空的，读不到笔记本文件时用网站构建时的数据。
 * 出错时抛 WriterError，message 可以直接给博主看。
 */
import type { useOwner } from '../../../composables/useOwner'
import type { FileAddition } from '../../../writer/types'
import { WriterError } from '../../../writer/types'
import { errorCode } from '../../../writer/composables/utils'
import { inkRepoPath, type PageSizeKind, type Paper } from '../../../ink/types'
import {
  DESCRIPTION_MAX,
  SLUG_MAX,
  SLUG_RE,
  TITLE_MAX,
  isOwnFile,
  notebookDataPath,
  pageFiles,
  today,
  type Notebook,
  type NotebookCover
} from '../notebook'
import { DEFAULT_HEADER, leadingComment, notebookToYaml, parseNotebookYaml } from '../notebookYaml'
import { deletedNotebooks, sessionNotebooks } from '../store'

export type Owner = ReturnType<typeof useOwner>

export interface Snapshot {
  nb: Notebook
  /** 文件开头的注释，写回去时保留 */
  header: string
  /** 读的时候分支的位置 */
  oid: string
}

/** 这个标签页里每本笔记本最后一次提交后的样子 */
const lastCommit = new Map<string, Snapshot>()

/** 复制一份普通对象（页面上的数据是 Vue 的响应式对象） */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 改完后给博主的一句话：什么时候能在网站上看到。live 是会更新网站时说的话 */
export function afterCommitHint(owner: Owner, live = '网站大约一分钟后更新。'): string {
  if (owner.mode.value === 'mock') return '本地测试：只改了这个浏览器里的模拟仓库。'
  if (!owner.target.value.deploys) return `提交到了 ${owner.target.value.branch} 分支，网站不会更新。`
  return live
}

export async function readLatest(owner: Owner, slug: string, fallback: Notebook | null): Promise<Snapshot> {
  const oid = await owner.headOid()
  const mine = lastCommit.get(slug)
  if (mine && mine.oid === oid) return clone(mine)
  const file = await owner.readFile(notebookDataPath(slug))
  if (!file) {
    if (owner.mode.value === 'mock' && fallback) return { nb: clone(fallback), header: DEFAULT_HEADER, oid }
    throw new WriterError('not_found', '仓库里找不到这本笔记本了（可能在别的设备上删掉了）。刷新页面看看。')
  }
  try {
    return { nb: parseNotebookYaml(file.text, slug), header: leadingComment(file.text) || DEFAULT_HEADER, oid }
  } catch {
    throw new WriterError('invalid', `仓库里这本笔记本的数据文件写得不对，没法自动修改。请先在 GitHub 上把 ${notebookDataPath(slug)} 改好。`)
  }
}

/**
 * 读最新的、改、提交，整个过程 job 做。提交时正好别处也提交了（冲突），就重新读一遍、再做一次：
 * 每次都是在最新的内容上改，不会盖掉那边的修改。连着两次都冲突才告诉博主。
 */
export async function retryOnConflict<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job()
  } catch (e) {
    if (errorCode(e) !== 'conflict') throw e
  }
  try {
    return await job()
  } catch (e) {
    if (errorCode(e) !== 'conflict') throw e
    throw new WriterError('conflict', '仓库刚好在这时被别处更新了（例如另一台设备刚发布过），这次没有提交。再点一次试试：会先读最新的内容，不会盖掉那边的修改。')
  }
}

/** 网络断了的说明。unsure：连有没有提交上去都查不了 */
function networkError(unsure: boolean) {
  return new WriterError(
    'network',
    unsure
      ? '网络断了，不确定这次有没有提交上去。等网络好了刷新页面看看，没有的话再做一次。'
      : '网络断了，这次没有提交上去。检查一下网络再试一次。'
  )
}

/** 提交；要删的文件有的已经不在了（手动删过，或者本地测试的模拟仓库里本来就没有）时，只删还在的再提交一次 */
async function commitTolerant(owner: Owner, input: Parameters<Owner['commit']>[0]): Promise<{ oid: string }> {
  try {
    return await owner.commit(input)
  } catch (e) {
    if (errorCode(e) !== 'not_found' || !input.deletions?.length) throw e
    // 一次查几个，页多的笔记本不会一下子发出几百个请求
    const exists: boolean[] = []
    for (let i = 0; i < input.deletions.length; i += 6) {
      const part = input.deletions.slice(i, i + 6)
      exists.push(...(await Promise.all(part.map(async (path) => (await owner.readFile(path)) !== null))))
    }
    const deletions = input.deletions.filter((_, i) => exists[i])
    if (!deletions.length && !input.additions.length) return { oid: input.expectedHeadOid || (await owner.headOid()) }
    return await owner.commit({ ...input, deletions })
  }
}

/** 把改好的笔记本（和要一起提交的文件）写回仓库，成功后页面上马上换成新的样子 */
export async function save(
  owner: Owner,
  snap: Snapshot,
  message: string,
  files: { additions?: FileAddition[]; deletions?: string[] } = {}
): Promise<Notebook> {
  const slug = snap.nb.slug
  const yaml = notebookToYaml(snap.nb, snap.header)
  let oid: string
  try {
    ;({ oid } = await commitTolerant(owner, {
      message,
      additions: [{ path: notebookDataPath(slug), content: yaml }, ...(files.additions ?? [])],
      deletions: files.deletions ?? [],
      expectedHeadOid: snap.oid
    }))
  } catch (e) {
    if (errorCode(e) !== 'network') throw e
    // 网络断了，不确定提交了没有：仓库里的文件已经是这次要写的样子，就是提交成功了
    const now = await owner.readFile(notebookDataPath(slug)).catch(() => undefined)
    if (now === undefined) throw networkError(true)
    if (now?.text !== yaml) throw networkError(false)
    // 查不到分支位置也不要紧：下次改的时候会重新读
    oid = await owner.headOid().catch(() => '')
  }
  lastCommit.set(slug, { nb: clone(snap.nb), header: snap.header, oid })
  sessionNotebooks.set(slug, clone(snap.nb))
  deletedNotebooks.delete(slug)
  return snap.nb
}

export function cleanText(value: string, max: number) {
  return value.replace(/\s+/g, (s) => (s.includes('\n') ? '\n' : ' ')).trim().slice(0, max)
}

export function slugProblem(slug: string, taken: string[] = []): string {
  if (!slug) return '写一个网址名'
  if (slug.length > SLUG_MAX) return `网址名最多 ${SLUG_MAX} 个字符`
  if (!SLUG_RE.test(slug)) return '只能用小写字母、数字和 -（不能在开头结尾），例如 js-notes'
  if (taken.includes(slug)) return '这个网址名已经有笔记本在用了，换一个吧'
  return ''
}

export interface NotebookInput {
  title: string
  description: string
  cover: NotebookCover
  paper: Paper
  size: PageSizeKind
}

function applyInput(nb: Notebook, input: NotebookInput) {
  nb.title = cleanText(input.title, TITLE_MAX)
  nb.description = cleanText(input.description, DESCRIPTION_MAX)
  nb.cover = { color: input.cover.color, style: input.cover.style }
  nb.paper = { kind: input.paper.kind, color: input.paper.color }
  nb.size = input.size
}

export async function createNotebook(owner: Owner, input: NotebookInput & { slug: string }, taken: string[]): Promise<Notebook> {
  const slug = input.slug.trim()
  const problem = slugProblem(slug, taken)
  if (problem) throw new WriterError('invalid', problem)
  if (!cleanText(input.title, TITLE_MAX)) throw new WriterError('invalid', '给笔记本起个名字吧')
  return retryOnConflict(async () => {
    const oid = await owner.headOid()
    if (await owner.readFile(notebookDataPath(slug))) {
      throw new WriterError('invalid', `网址名「${slug}」已经有笔记本在用了（可能是刚在别的设备上建的），换一个吧。`)
    }
    const date = today()
    const nb: Notebook = {
      slug,
      title: '',
      description: '',
      cover: input.cover,
      paper: input.paper,
      size: input.size,
      created: date,
      updated: date,
      example: false,
      pages: []
    }
    applyInput(nb, input)
    return save(owner, { nb, header: DEFAULT_HEADER, oid }, `新建手写笔记本「${nb.title}」`)
  })
}

/** 改名字、介绍、封面、纸和页面大小（纸和大小只管以后新加的页） */
export function updateNotebook(owner: Owner, current: Notebook, input: NotebookInput) {
  if (!cleanText(input.title, TITLE_MAX)) return Promise.reject(new WriterError('invalid', '给笔记本起个名字吧'))
  return retryOnConflict(async () => {
    const snap = await readLatest(owner, current.slug, current)
    applyInput(snap.nb, input)
    // 不再是示例了：博主改过名字，就当是自己的笔记本
    if (snap.nb.example && snap.nb.title !== current.title) snap.nb.example = false
    return save(owner, snap, `手写笔记本「${snap.nb.title}」：改信息`)
  })
}

/** 删一页：从数据文件里去掉，再删掉它的文件（只删这本自己文件夹里的） */
export function deletePage(owner: Owner, current: Notebook, pageId: string) {
  return retryOnConflict(async () => {
    const snap = await readLatest(owner, current.slug, current)
    const nb = snap.nb
    const index = nb.pages.findIndex((p) => p.id === pageId)
    if (index < 0) throw new WriterError('not_found', '仓库里已经没有这一页了（可能在别的设备上删掉了）。刷新页面看看。')
    const [page] = nb.pages.splice(index, 1)
    nb.updated = today()
    const deletions = pageFiles(page).filter((p) => isOwnFile(nb.slug, p)).map(inkRepoPath)
    return save(owner, snap, `手写笔记本「${nb.title}」：删除第 ${index + 1} 页`, { deletions })
  })
}

/** 按 order（页 id）排网站上的页；order 里没有的（例如别的设备刚加的）排在最后，顺序不变 */
export function reorderPages(owner: Owner, current: Notebook, order: string[]) {
  return retryOnConflict(async () => {
    const snap = await readLatest(owner, current.slug, current)
    const nb = snap.nb
    const byId = new Map(nb.pages.map((p) => [p.id, p]))
    const next = order.filter((id) => byId.has(id)).map((id) => byId.get(id)!)
    for (const p of nb.pages) if (!order.includes(p.id)) next.push(p)
    if (next.every((p, i) => p.id === nb.pages[i]?.id)) return nb
    nb.pages = next
    return save(owner, snap, `手写笔记本「${nb.title}」：调整页的顺序`)
  })
}

/** 删除整本：数据文件和每一页的文件（仓库的提交记录里还能找回来） */
export async function deleteNotebook(owner: Owner, current: Notebook): Promise<void> {
  const slug = current.slug
  await retryOnConflict(async () => {
    let snap: Snapshot
    try {
      snap = await readLatest(owner, slug, current)
    } catch (e) {
      // 仓库里已经没有了，就当删好了
      if (errorCode(e) === 'not_found') return
      throw e
    }
    const files = new Set<string>([notebookDataPath(slug)])
    for (const p of snap.nb.pages) for (const path of pageFiles(p)) if (isOwnFile(slug, path)) files.add(inkRepoPath(path))
    try {
      await commitTolerant(owner, { message: `删除手写笔记本「${snap.nb.title}」`, additions: [], deletions: [...files], expectedHeadOid: snap.oid })
    } catch (e) {
      if (errorCode(e) !== 'network') throw e
      // 网络断了，不确定提交了没有：数据文件已经不在了，就是删好了
      const now = await owner.readFile(notebookDataPath(slug)).catch(() => undefined)
      if (now === undefined) throw networkError(true)
      if (now !== null) throw networkError(false)
    }
  })
  lastCommit.delete(slug)
  sessionNotebooks.delete(slug)
  deletedNotebooks.add(slug)
}
