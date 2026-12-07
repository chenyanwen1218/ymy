/*
 * 发布：把一篇稿子（文章 + 正文里用到的图片）一次提交到仓库，成功后删掉本地的稿子。
 * 提交前检查文章在开始编辑之后有没有被别处改过，改过就不提交，免得覆盖那边的修改。
 */
import type { CommitResult, FileAddition, LocalDraft, WriterBackend, WriterTarget } from '../types'
import { WriterError } from '../types'
import { POSTS_DIR } from '../constants'
import { deleteDraft, deleteImages, getDraft, getImage } from './drafts'
import { drawingFiles, drawingRefs, isDrawingImageId } from './drawings'
import { serializePost } from './frontmatter'
import { SLUG_PATTERN, pathToSlug, slugToPath } from './paths'

function commitUrl(target: WriterTarget, oid: string) {
  return `https://github.com/${target.owner}/${target.repo}/commit/${oid}`
}

/** 只允许改 docs/posts 下的 .md，界面传错了也不会写到别的地方 */
function checkPostPath(path: string): void {
  const ok =
    path.startsWith(POSTS_DIR + '/') &&
    path.endsWith('.md') &&
    !path.includes('\\') &&
    !path.split('/').some((s) => s === '' || s === '.' || s === '..')
  if (!ok) throw new WriterError('invalid', `文章路径不对：${path}。只能发布 ${POSTS_DIR} 文件夹里的 .md 文件。`)
}

/**
 * 稿子里还用到的图片（正文、封面或其他字段里出现了它的地址），删掉了的不上传。
 * 图片带着一起上传的文件（手写页的 JSON、SVG 和里面插的图片）跟着它一起提交
 */
async function usedImages(draft: LocalDraft, text: string): Promise<FileAddition[]> {
  const out: FileAddition[] = []
  const seen = new Set<string>()
  for (const id of new Set(draft.imageIds ?? [])) {
    const img = await getImage(id)
    if (!img || seen.has(img.repoPath) || !text.includes(img.src)) continue
    seen.add(img.repoPath)
    out.push({ path: img.repoPath, content: img.blob })
    for (const c of img.companions ?? []) {
      if (seen.has(c.repoPath)) continue
      seen.add(c.repoPath)
      out.push({ path: c.repoPath, content: c.blob })
    }
  }
  return out
}

/**
 * 原来的文章里有、现在没有了的手写页（删掉了，或者重新画过换了名字）：删掉它在仓库里的 JSON、SVG 和位图。
 * 只删仓库里确实有的（提交里删一个不存在的文件会整个失败）；这次要上传的不删。
 * 手写页里插的图片不删：新画的那一页可能还用着。
 * 每次插入的手写页名字都不一样，正常只有这一篇文章用它；但复制到别的文章里的也可能有，
 * 所以删之前把别的文章都查一遍，还有文章用着的不删。查不了（网络不好）就这次先不删：多留几个文件没关系，删错了那边就显示不出来
 */
async function staleDrawingFiles(
  backend: WriterBackend,
  path: string,
  original: string,
  text: string,
  adding: Set<string>
): Promise<string[]> {
  const still = new Set(drawingRefs(text).map((r) => r.id))
  let gone = drawingRefs(original).filter((r) => !still.has(r.id))
  if (!gone.length) return []
  try {
    const usedElsewhere = new Set(
      (await backend.listPosts()).filter((p) => p.path !== path).flatMap((p) => drawingRefs(p.text).map((r) => r.id))
    )
    gone = gone.filter((r) => !usedElsewhere.has(r.id))
  } catch {
    return []
  }
  const paths = [...new Set(gone.flatMap(drawingFiles))].filter((p) => !adding.has(p))
  const exists = await Promise.all(paths.map((p) => backend.readFile(p).then((f) => !!f, () => false)))
  return paths.filter((_, i) => exists[i])
}

/**
 * 发布成功后清掉本地的稿子和图片。提交已经成功了，这里出错也不影响结果。
 * 本机记着的这篇稿子的手写页也一起删掉：用到的刚上传了，没用到的（插进去又删掉、重新画过被换掉的）不要了
 */
async function cleanup(draft: LocalDraft): Promise<void> {
  let saved: string[] = []
  try {
    saved = ((await getDraft(draft.key))?.imageIds ?? []).filter(isDrawingImageId)
  } catch {}
  try {
    await deleteDraft(draft.key)
  } catch {}
  try {
    await deleteImages([...new Set([...(draft.imageIds ?? []), ...saved])])
  } catch {}
}

/**
 * 发布一篇稿子：文章和用到的图片一次提交。
 * - 新文章（baseSha 为 null）：路径是 slugToPath(slug)，网址名字不合格或者已经有文章用了就报错
 * - 已有文章：仓库里现在的版本和开始编辑时（baseSha）不一样，就报 conflict
 * 成功后删掉本地的稿子和它的图片，返回这次提交。
 */
export async function publishDraft(backend: WriterBackend, draft: LocalDraft): Promise<CommitResult> {
  const isNew = draft.baseSha === null
  const title = String(draft.post?.meta?.title ?? '').trim()
  // 先记下分支现在的位置，提交时带上：读完文章到提交之间要是有别的提交，GitHub 会拒绝，不会盖掉别人的修改
  const head = await backend.headOid()
  let path: string
  let original: string | undefined

  if (isNew) {
    if (!title) throw new WriterError('invalid', '还没写标题。写好标题再发布。')
    if (!SLUG_PATTERN.test(draft.slug ?? '')) {
      throw new WriterError(
        'invalid',
        '网址名字只能用小写英文字母、数字和短横线（-），例如 my-first-note；要放进子文件夹用 / 隔开，例如 notes/vue-basics。请改一下再发布。'
      )
    }
    path = slugToPath(draft.slug)
    const existing = await backend.readFile(path)
    if (existing) {
      // 上次发布其实已经成功了（比如提交完网络断了，没收到回复），这次就不用再提交
      if (existing.text === serializePost(draft.post)) {
        await cleanup(draft)
        return { oid: head, url: commitUrl(backend.target, head) }
      }
      throw new WriterError('invalid', `网址 ${draft.slug} 已经被另一篇文章用了，换一个网址名字再发布。`)
    }
  } else {
    path = draft.key
    checkPostPath(path)
    const remote = await backend.readFile(path)
    if (!remote) {
      throw new WriterError('not_found', '仓库里找不到这篇文章了，可能在别处被删掉或改了名字。你的稿子还保存在这个浏览器里，可以把正文复制到一篇新文章里发布。')
    }
    if (remote.sha !== draft.baseSha) {
      if (serializePost(draft.post, remote.text) === remote.text) {
        await cleanup(draft)
        return { oid: head, url: commitUrl(backend.target, head) }
      }
      throw new WriterError(
        'conflict',
        '这篇文章在你开始编辑之后被别处改过（比如在另一台设备上发布过），为了不覆盖那边的修改，这次没有发布。你的稿子还保存在这个浏览器里。'
      )
    }
    original = remote.text
  }

  const text = serializePost(draft.post, original)
  const additions: FileAddition[] = [{ path, content: text }, ...(await usedImages(draft, text))]
  const deletions = original === undefined ? [] : await staleDrawingFiles(backend, path, original, text, new Set(additions.map((a) => a.path)))
  const result = await backend.commit({
    message: `${isNew ? '发布文章' : '更新文章'}：${title || pathToSlug(path)}`,
    additions,
    ...(deletions.length ? { deletions } : {}),
    expectedHeadOid: head
  })
  await cleanup(draft)
  return result
}

/** 删除一篇文章（一次提交），顺便删掉这篇文章在本地没发布的稿子和图片 */
export async function deletePost(backend: WriterBackend, path: string, title: string): Promise<CommitResult> {
  checkPostPath(path)
  const result = await backend.commit({
    message: `删除文章：${String(title ?? '').trim() || pathToSlug(path)}`,
    additions: [],
    deletions: [path]
  })
  try {
    const draft = await getDraft(path)
    if (draft) await cleanup(draft)
  } catch {}
  return result
}
