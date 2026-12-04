/*
 * 博主改相册：新建、上传照片、改说明、换封面、删照片、删相册。每件事是一次提交（照片多时分几次）。
 *
 * 改之前先读仓库里这个相册最新的数据（不是网站构建时的版本），提交时带上读的时候分支的位置（expectedHeadOid）：
 * 这期间别处（例如另一台手机）改过就不提交、提示刷新，不会盖掉那边的修改。
 * 自己刚提交过、分支也没再动过时，直接用刚提交的内容，不再读一遍。
 * 本地测试（?owner=mock）的模拟仓库一开始是空的，读不到相册文件时用网站构建时的数据。
 * 出错时抛 WriterError，message 可以直接给用户看。
 */
import type { useOwner } from '../../../composables/useOwner'
import type { FileAddition } from '../../../writer/types'
import { WriterError } from '../../../writer/types'
import { errorCode } from '../../../writer/composables/utils'
import { randomName } from '../../../writer/lib/ids'
import {
  CAPTION_MAX,
  DESCRIPTION_MAX,
  SLUG_MAX,
  SLUG_RE,
  TITLE_MAX,
  albumDataPath,
  isOwnFile,
  normalizeDate,
  photoPublicPath,
  publicToRepoPath,
  today,
  type Album,
  type AlbumPhoto
} from '../album'
import { DEFAULT_HEADER, albumToYaml, leadingComment, parseAlbumYaml } from '../albumYaml'
import { deletedAlbums, localImages, sessionAlbums } from '../store'
import type { PreparedPhoto } from './images'

type Owner = ReturnType<typeof useOwner>

/**
 * 一次提交最多带这么多字节的照片（一张处理好的手机照片大约 0.5 MB，一批十几张）。
 * GitHub 的提交接口用 base64 传，会多三分之一；一次提交最多等两分钟，
 * 8 MB 在上行只有 1 Mbps 的慢网络下也传得完。照片多时分成几次提交。
 */
export const BATCH_BYTES = 8 * 1024 * 1024

interface Snapshot {
  album: Album
  /** 文件开头的注释，写回去时保留 */
  header: string
  /** 读的时候分支的位置 */
  oid: string
}

/** 这个标签页里每个相册最后一次提交后的样子 */
const lastCommit = new Map<string, Snapshot>()

/** 复制一份普通对象（页面上的数据是 Vue 的响应式对象） */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 改完后给用户的一句话：什么时候能在网站上看到。live 是会更新网站时说的话 */
export function afterCommitHint(owner: Owner, live = '网站大约一分钟后更新。'): string {
  if (owner.mode.value === 'mock') return '本地测试：只改了这个浏览器里的模拟仓库。'
  if (!owner.target.value.deploys) return `提交到了 ${owner.target.value.branch} 分支，网站不会更新。`
  return live
}

async function readLatest(owner: Owner, slug: string, fallback: Album | null): Promise<Snapshot> {
  const oid = await owner.headOid()
  const mine = lastCommit.get(slug)
  if (mine && mine.oid === oid) return clone(mine)
  const file = await owner.readFile(albumDataPath(slug))
  if (!file) {
    if (owner.mode.value === 'mock' && fallback) return { album: clone(fallback), header: DEFAULT_HEADER, oid }
    throw new WriterError('not_found', '仓库里找不到这个相册了（可能在别的设备上删掉了）。刷新页面看看。')
  }
  try {
    return { album: parseAlbumYaml(file.text, slug), header: leadingComment(file.text) || DEFAULT_HEADER, oid }
  } catch {
    throw new WriterError('invalid', `仓库里这个相册的数据文件写得不对，没法自动修改。请先在 GitHub 上把 ${albumDataPath(slug)} 改好。`)
  }
}

/**
 * 读最新的、改、提交，整个过程 job 做。提交时正好别处也提交了（冲突），就重新读一遍、再做一次：
 * 每次都是在最新的内容上改，不会盖掉那边的修改。连着两次都冲突才告诉用户。
 */
async function retryOnConflict<T>(job: () => Promise<T>): Promise<T> {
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
    // 一次查几个，照片多的相册不会一下子发出几百个请求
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

/** 把改好的相册写回仓库，成功后页面上马上换成新的样子 */
async function save(owner: Owner, snap: Snapshot, message: string, files: { additions?: FileAddition[]; deletions?: string[] } = {}) {
  const slug = snap.album.slug
  const yaml = albumToYaml(snap.album, snap.header)
  let oid: string
  try {
    ;({ oid } = await commitTolerant(owner, {
      message,
      additions: [{ path: albumDataPath(slug), content: yaml }, ...(files.additions ?? [])],
      deletions: files.deletions ?? [],
      expectedHeadOid: snap.oid
    }))
  } catch (e) {
    if (errorCode(e) !== 'network') throw e
    // 网络断了，不确定提交了没有：仓库里的文件已经是这次要写的样子，就是提交成功了
    const now = await owner.readFile(albumDataPath(slug)).catch(() => undefined)
    if (now === undefined) throw networkError(true)
    if (now?.text !== yaml) throw networkError(false)
    // 查不到分支位置也不要紧：下次改的时候会重新读
    oid = await owner.headOid().catch(() => '')
  }
  lastCommit.set(slug, { album: clone(snap.album), header: snap.header, oid })
  sessionAlbums.set(slug, clone(snap.album))
  deletedAlbums.delete(slug)
  return snap.album
}

function cleanText(value: string, max: number) {
  return value.replace(/\s+/g, (s) => (s.includes('\n') ? '\n' : ' ')).trim().slice(0, max)
}

export function slugProblem(slug: string, taken: string[] = []): string {
  if (!slug) return '写一个网址名'
  if (slug.length > SLUG_MAX) return `网址名最多 ${SLUG_MAX} 个字符`
  if (!SLUG_RE.test(slug)) return '只能用小写字母、数字和 -（不能在开头结尾），例如 kyoto-2026'
  if (taken.includes(slug)) return '这个网址名已经有相册在用了，换一个吧'
  return ''
}

export async function createAlbum(
  owner: Owner,
  input: { slug: string; title: string; description: string; date: string },
  taken: string[]
): Promise<Album> {
  const slug = input.slug.trim()
  const title = cleanText(input.title, TITLE_MAX)
  const problem = slugProblem(slug, taken)
  if (problem) throw new WriterError('invalid', problem)
  if (!title) throw new WriterError('invalid', '给相册起个名字吧')
  return retryOnConflict(async () => {
    const oid = await owner.headOid()
    if (await owner.readFile(albumDataPath(slug))) {
      throw new WriterError('invalid', `网址名「${slug}」已经有相册在用了（可能是刚在别的设备上建的），换一个吧。`)
    }
    const album: Album = {
      slug,
      title,
      description: cleanText(input.description, DESCRIPTION_MAX),
      date: normalizeDate(input.date) || today(),
      cover: '',
      photos: []
    }
    return save(owner, { album, header: DEFAULT_HEADER, oid }, `新建相册「${title}」`)
  })
}

/** 新照片的 id：字母开头的 8 位小写字母和数字，不和已有的重复 */
function newPhotoId(taken: Set<string>): string {
  for (;;) {
    const id = 'abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 26)] + randomName(7)
    if (!taken.has(id)) return id
  }
}

/** 按顺序分批，每批的照片加起来不超过 BATCH_BYTES（一张就超过的单独一批） */
export function planBatches(sizes: number[]): number[][] {
  const batches: number[][] = []
  let current: number[] = []
  let bytes = 0
  sizes.forEach((size, i) => {
    if (current.length && bytes + size > BATCH_BYTES) {
      batches.push(current)
      current = []
      bytes = 0
    }
    current.push(i)
    bytes += size
  })
  if (current.length) batches.push(current)
  return batches
}

export interface UploadItem {
  photo: PreparedPhoto
  caption?: string
}

export interface UploadProgress {
  /** 正在传第几批（从 1 开始）、一共几批 */
  batch: number
  batches: number
  /** 已经传好几张、一共几张 */
  done: number
  total: number
}

const itemBytes = (it: UploadItem) => it.photo.full.size + (it.photo.thumb === it.photo.full ? 0 : it.photo.thumb.size)

/**
 * 上传照片，接在相册最后面。照片多时分几批提交，每批都会同时更新相册文件。
 * 返回传好了几张（总是前面那几张）；中途出错时 error 是出错的原因，已经传好的不会撤回。
 */
export async function uploadPhotos(
  owner: Owner,
  current: Album,
  items: UploadItem[],
  onProgress: (p: UploadProgress) => void
): Promise<{ uploaded: number; error?: unknown }> {
  const slug = current.slug
  const batches = planBatches(items.map(itemBytes))
  let uploaded = 0
  for (let b = 0; b < batches.length; b++) {
    onProgress({ batch: b + 1, batches: batches.length, done: uploaded, total: items.length })
    try {
      const added = await retryOnConflict(async () => {
        const snap = await readLatest(owner, slug, current)
        const taken = new Set(snap.album.photos.map((p) => p.id))
        const additions: FileAddition[] = []
        const list: AlbumPhoto[] = []
        for (const i of batches[b]) {
          const { photo, caption } = items[i]
          const id = newPhotoId(taken)
          taken.add(id)
          const src = photoPublicPath(slug, id, 'full', photo.ext)
          const thumb = photo.thumb === photo.full ? src : photoPublicPath(slug, id, 'thumb', photo.ext)
          additions.push({ path: publicToRepoPath(src), content: photo.full })
          if (thumb !== src) additions.push({ path: publicToRepoPath(thumb), content: photo.thumb })
          const text = cleanText(caption ?? '', CAPTION_MAX)
          list.push({
            id,
            src,
            thumb,
            width: photo.width,
            height: photo.height,
            ...(text ? { caption: text } : {}),
            ...(photo.date ? { date: photo.date } : {})
          })
        }
        snap.album.photos.push(...list)
        if (!snap.album.photos.some((p) => p.id === snap.album.cover)) snap.album.cover = snap.album.photos[0].id
        const part = batches.length > 1 ? `（第 ${b + 1} 批，共 ${batches.length} 批）` : ''
        await save(owner, snap, `相册「${snap.album.title}」：上传 ${list.length} 张照片${part}`, { additions })
        return list
      })
      // 网站上还没有这些文件，先用浏览器里的图片显示
      batches[b].forEach((i, k) => {
        const { photo } = items[i]
        localImages.set(added[k].src, URL.createObjectURL(photo.full))
        if (added[k].thumb !== added[k].src) localImages.set(added[k].thumb, URL.createObjectURL(photo.thumb))
      })
      uploaded += added.length
    } catch (error) {
      return { uploaded, error }
    }
  }
  onProgress({ batch: batches.length, batches: batches.length, done: uploaded, total: items.length })
  return { uploaded }
}

function changePhoto(owner: Owner, current: Album, id: string, change: (album: Album, photo: AlbumPhoto) => void, message: string) {
  return retryOnConflict(async () => {
    const snap = await readLatest(owner, current.slug, current)
    const photo = snap.album.photos.find((p) => p.id === id)
    if (!photo) throw new WriterError('not_found', '仓库里已经没有这张照片了（可能在别的设备上删掉了）。刷新页面看看。')
    change(snap.album, photo)
    return save(owner, snap, `相册「${snap.album.title}」：${message}`)
  })
}

/** 改照片说明和拍摄日期（空的就去掉） */
export function updatePhoto(owner: Owner, current: Album, id: string, input: { caption: string; date: string }) {
  return changePhoto(
    owner,
    current,
    id,
    (_album, photo) => {
      const caption = cleanText(input.caption, CAPTION_MAX)
      const date = normalizeDate(input.date)
      if (caption) photo.caption = caption
      else delete photo.caption
      if (date) photo.date = date
      else delete photo.date
    },
    '改照片说明'
  )
}

export function setCover(owner: Owner, current: Album, id: string) {
  return changePhoto(owner, current, id, (album) => void (album.cover = id), '换封面')
}

export function deletePhoto(owner: Owner, current: Album, id: string) {
  return retryOnConflict(async () => {
    const snap = await readLatest(owner, current.slug, current)
    const album = snap.album
    const index = album.photos.findIndex((p) => p.id === id)
    if (index < 0) throw new WriterError('not_found', '仓库里已经没有这张照片了（可能在别的设备上删掉了）。刷新页面看看。')
    const [photo] = album.photos.splice(index, 1)
    if (album.cover === id || !album.photos.some((p) => p.id === album.cover)) album.cover = album.photos[0]?.id ?? ''
    // 只删这个相册文件夹里的文件；还有别的照片用着同一个文件时也不删
    const inUse = new Set(album.photos.flatMap((p) => [p.src, p.thumb]))
    const deletions = [...new Set([photo.src, photo.thumb])].filter((p) => isOwnFile(album.slug, p) && !inUse.has(p)).map(publicToRepoPath)
    return save(owner, snap, `相册「${album.title}」：删除 1 张照片`, { deletions })
  })
}

/** 删除整个相册：数据文件和它文件夹里的照片（仓库的提交记录里还能找回来） */
export async function deleteAlbum(owner: Owner, current: Album): Promise<void> {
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
    const files = new Set<string>([albumDataPath(slug)])
    for (const p of snap.album.photos) {
      for (const path of [p.src, p.thumb]) if (isOwnFile(slug, path)) files.add(publicToRepoPath(path))
    }
    try {
      await commitTolerant(owner, { message: `删除相册「${snap.album.title}」`, additions: [], deletions: [...files], expectedHeadOid: snap.oid })
    } catch (e) {
      if (errorCode(e) !== 'network') throw e
      // 网络断了，不确定提交了没有：相册文件已经不在了，就是删好了
      const now = await owner.readFile(albumDataPath(slug)).catch(() => undefined)
      if (now === undefined) throw networkError(true)
      if (now !== null) throw networkError(false)
    }
  })
  lastCommit.delete(slug)
  sessionAlbums.delete(slug)
  deletedAlbums.add(slug)
}
