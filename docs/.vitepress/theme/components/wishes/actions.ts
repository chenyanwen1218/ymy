/*
 * 博主在心愿清单上的改动：读仓库里最新的 wishes.yml → 改 → 提交。只在博主模式下按需加载，访客不会下载。
 *
 * 不会盖掉别处的修改：
 * - 每次保存先记下分支的位置（headOid）再读文件，提交时带上这个位置；这期间分支动过（例如另一台设备刚改过）就不提交
 * - 要改的那个心愿和打开弹窗时看到的不一样了（别处改过），也先不提交，换成最新的内容让博主再确认一次
 * 连着改好几次时，接着自己上一次提交后的内容改，不会用回网站构建时的旧数据。
 */
import type { useOwner } from '../../composables/useOwner'
import { WriterError } from '../../writer/types'
import { errorCode } from '../../writer/composables/utils'
import { WISHES_PATH, sameWish, today, type Wish, type WishCategory } from './wishes'
import { WishFileError, parseWishes, toWish, writeWishes, type WishRecord } from './wishesYaml'
import { data as builtText } from './wishesSource.data'

type Owner = ReturnType<typeof useOwner>

export type WishChange =
  | { type: 'add'; title: string; category: WishCategory; note: string }
  | {
      type: 'edit'
      base: Wish
      title: string
      category: WishCategory
      note: string
      link: string
      /** 已经做到的心愿才有 */
      doneAt?: string
      doneNote?: string
    }
  | { type: 'done'; base: Wish; doneAt: string; doneNote: string; link: string }
  | { type: 'undone'; base: Wish }
  | { type: 'remove'; base: Wish }

/** 弹窗是哪一种：许愿、修改、完成、改回还没做到、删除 */
export type EditorMode = WishChange['type']

export interface ChangeResult {
  /** 改完以后的整个清单 */
  list: Wish[]
  /** 改的那个心愿（删除时是删掉的那个） */
  wish: Wish
  /** 内容和仓库里的一样，没有提交 */
  unchanged?: boolean
}

/**
 * 这次没保存，因为仓库在别处改过。已经读到了最新的清单（list）；
 * latest 是要改的那个心愿现在的样子，已经不在了是 null，新许的心愿是 undefined。
 */
export class WishConflict extends Error {
  readonly list: Wish[]
  readonly latest: Wish | null | undefined
  constructor(message: string, list: Wish[], latest: Wish | null | undefined) {
    super(message)
    this.name = 'WishConflict'
    this.list = list
    this.latest = latest
  }
}

interface Latest {
  head: string
  /** 仓库里的原文；仓库和网站构建时都没有这个文件时是 null */
  text: string | null
  records: WishRecord[]
}

/** 这个标签页里上一次成功提交后，分支的位置（和它的上一个位置）以及文件内容 */
let memo: { head: string; parent: string; text: string } | null = null

function parse(text: string | null): WishRecord[] {
  try {
    return text ? parseWishes(text) : []
  } catch (e) {
    if (e instanceof WishFileError) {
      throw new WriterError('invalid', `仓库里的 ${WISHES_PATH} ${e.message}，网页上没法改。请在 GitHub 上打开这个文件改好再试。`)
    }
    throw e
  }
}

async function readLatest(owner: Owner): Promise<Latest> {
  // 先记下分支的位置再读文件：读的时候别处又提交了，提交时就会发现，不会盖掉
  const head = await owner.headOid()
  if (memo && (head === memo.head || head === memo.parent)) {
    // 分支还停在这个页面上次提交的位置（GitHub 刚提交完偶尔还会返回上一个位置），接着记下的内容改
    return { head: memo.head, text: memo.text, records: parse(memo.text) }
  }
  const file = await owner.readFile(WISHES_PATH)
  // 仓库里还没有这个文件（例如本地模拟仓库）：用网站构建时的内容当底稿
  const text = file ? file.text : builtText || null
  return { head, text, records: parse(text) }
}

/** 博主模式打开页面时用：仓库里最新的清单（网站还没更新完时，也能看到刚改过的） */
export async function fetchLatest(owner: Owner): Promise<Wish[]> {
  return (await readLatest(owner)).records.map(toWish)
}

/** 提交说明里的心愿名字：一行，太长的截掉 */
function short(title: string) {
  const t = title.replace(/\s+/g, ' ').trim()
  return t.length > 30 ? t.slice(0, 30) + '…' : t
}

function newId(list: WishRecord[]) {
  const used = new Set(list.map((w) => w.id))
  const day = today().replace(/-/g, '')
  for (;;) {
    const bytes = new Uint8Array(2)
    crypto.getRandomValues(bytes)
    const id = `wish-${day}-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
    if (!used.has(id)) return id
  }
}

/** 可以不写的字段：空的就去掉，免得文件里多出空行 */
function tidy(w: WishRecord): WishRecord {
  const out = { ...w }
  for (const k of ['note', 'doneAt', 'doneNote', 'link'] as const) {
    const v = out[k]?.trim()
    if (v) out[k] = v
    else delete out[k]
  }
  out.title = out.title.trim()
  return out
}

/** 在最新的清单上做这次改动，返回新的清单、改的那个心愿和提交说明 */
function apply(list: WishRecord[], change: WishChange): { next: WishRecord[]; wish: WishRecord; message: string } {
  if (change.type === 'add') {
    const wish = tidy({
      id: newId(list),
      title: change.title,
      category: change.category,
      note: change.note,
      createdAt: today(),
      done: false
    })
    return { next: [...list, wish], wish, message: `心愿清单：许下「${short(wish.title)}」` }
  }

  const cur = list.find((w) => w.id === change.base.id)
  if (!cur) {
    throw new WishConflict('这个心愿在仓库里已经不在了，可能在别的设备上删掉了。清单已经换成最新的内容。', list.map(toWish), null)
  }
  if (!sameWish(toWish(cur), change.base)) {
    throw new WishConflict(
      '这个心愿刚刚在别处改过，已经换成最新的内容。看一眼没问题的话，再点一次保存。',
      list.map(toWish),
      toWish(cur)
    )
  }

  if (change.type === 'remove') {
    return { next: list.filter((w) => w !== cur), wish: cur, message: `心愿清单：删除「${short(cur.title)}」` }
  }

  let wish: WishRecord
  let message: string
  if (change.type === 'done') {
    wish = tidy({ ...cur, done: true, doneAt: change.doneAt, doneNote: change.doneNote, link: change.link })
    message = `心愿清单：完成「${short(cur.title)}」`
  } else if (change.type === 'undone') {
    wish = tidy({ ...cur, done: false, doneAt: '', doneNote: '' })
    message = `心愿清单：「${short(cur.title)}」改回还没做到`
  } else {
    wish = tidy({
      ...cur,
      title: change.title,
      category: change.category,
      note: change.note,
      link: change.link,
      ...(cur.done ? { doneAt: change.doneAt ?? cur.doneAt, doneNote: change.doneNote ?? cur.doneNote } : {})
    })
    message = `心愿清单：修改「${short(wish.title)}」`
  }
  return { next: list.map((w) => (w === cur ? wish : w)), wish, message }
}

/** 保存一次改动：读最新的 → 改 → 提交。仓库在别处改过时抛 WishConflict，其他问题抛 WriterError */
export async function saveChange(owner: Owner, change: WishChange): Promise<ChangeResult> {
  const latest = await readLatest(owner)
  const { next, wish, message } = apply(latest.records, change)
  const text = writeWishes(latest.text, next)
  const result = { list: next.map(toWish), wish: toWish(wish) }
  if (text === latest.text) return { ...result, unchanged: true }

  try {
    const res = await owner.commit({ message, additions: [{ path: WISHES_PATH, content: text }], expectedHeadOid: latest.head })
    memo = { head: res.oid, parent: latest.head, text }
  } catch (e) {
    if (errorCode(e) !== 'conflict') throw e
    // 读完到提交的这一小会儿里，仓库被别处改过：重新读一遍给博主看
    memo = null
    const fresh = await readLatest(owner).catch(() => null)
    const records = fresh?.records ?? latest.records
    let now: Wish | null | undefined
    if (change.type !== 'add') {
      const found = records.find((w) => w.id === change.base.id)
      now = found ? toWish(found) : null
    }
    throw new WishConflict(
      fresh
        ? '清单刚刚在别处（比如另一台设备上）改过，这次没有保存。已经换成最新的内容，确认一下再保存一次吧。'
        : '清单刚刚在别处（比如另一台设备上）改过，这次没有保存。请刷新页面后再试。',
      records.map(toWish),
      now
    )
  }
  return result
}
