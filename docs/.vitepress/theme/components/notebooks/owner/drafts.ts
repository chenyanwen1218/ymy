/*
 * 博主写的页先存在这台设备的浏览器里（IndexedDB 数据库 blog-notebooks），点「发布」才提交到仓库：
 * - pages 表：每一页的草稿，键是 `<网址名>/<页 id>`，Safari 把标签页刷新掉、iPad 没电关机都不会丢；
 * - images 表：写的时候插进来、还没发布的图片，键是它在网站上的地址 /ink/images/<id>.webp。
 * 浏览器打不开 IndexedDB（例如某些隐私模式）时改存在内存里：照样能写，只是刷新页面后草稿就没了，界面上会提醒。
 */

const DB_NAME = 'blog-notebooks'
const DB_VERSION = 1
const PAGES = 'pages'
const IMAGES = 'images'
/** 有的浏览器打开数据库时会一直没有回应，等这么久还没打开就改用内存 */
const OPEN_TIMEOUT = 3000

/** 一页的草稿 */
export interface PageDraft {
  /** `<网址名>/<页 id>` */
  key: string
  slug: string
  pageId: string
  /** 这一页的 InkDoc（JSON 文字） */
  json: string
  /** 新加的一页，网站上还没有 */
  isNew: boolean
  /** 新的一页排在哪一页后面（页 id；'' 是最前面）；seq 小的先排 */
  after: string
  seq: number
  /** 开始改的时候网站上这一页的发布时间（新页是 ''），发布时用来看别的设备是不是也改过 */
  base: string
  createdAt: number
  updatedAt: number
}

/** 图片存成 ArrayBuffer 而不是 Blob：旧版 Safari 存进 IndexedDB 的 Blob 过一阵会读不出来 */
interface StoredImage {
  src: string
  data: ArrayBuffer
  type: string
  createdAt: number
}

const mem = {
  pages: new Map<string, PageDraft>(),
  images: new Map<string, StoredImage>()
}

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let factory: IDBFactory | undefined
    try {
      factory = typeof indexedDB === 'undefined' ? undefined : indexedDB
    } catch {
      factory = undefined
    }
    if (!factory) return resolve(null)
    let settled = false
    const finish = (db: IDBDatabase | null) => {
      if (settled) {
        db?.close()
        return
      }
      settled = true
      clearTimeout(timer)
      resolve(db)
    }
    const timer = setTimeout(() => finish(null), OPEN_TIMEOUT)
    let req: IDBOpenDBRequest
    try {
      req = factory.open(DB_NAME, DB_VERSION)
    } catch {
      return finish(null)
    }
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(PAGES)) db.createObjectStore(PAGES, { keyPath: 'key' })
      if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES, { keyPath: 'src' })
    }
    req.onsuccess = () => {
      const db = req.result
      // 别的页面要升级数据库，或者连接被浏览器关掉了：下次用的时候重新打开
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      db.onclose = () => {
        dbPromise = null
      }
      finish(db)
    }
    req.onerror = () => finish(null)
  })
  return dbPromise
}

/** iOS Safari 在后台放久了会断开数据库连接，之后的操作报 InvalidStateError，重新打开一次就好 */
function lostConnection(e: unknown): boolean {
  const name = (e as Error)?.name
  const message = String((e as Error)?.message ?? '')
  return name === 'InvalidStateError' || /connection.*(lost|clos)/i.test(message)
}

function storageError(e: unknown, writing: boolean): Error {
  if ((e as Error)?.name === 'QuotaExceededError') {
    return new Error('自动保存失败：浏览器给这个网站的存储空间满了。先把写好的页发布出去，或者删掉页里的大图片。')
  }
  return new Error(writing ? '自动保存失败，浏览器的存储出了问题。先发布写好的页，然后刷新页面。' : '读取浏览器里保存的草稿失败，刷新页面再试。')
}

/** 在一个事务里做事，返回最后一个请求的结果。IndexedDB 用不了时返回 null，由调用方改用内存 */
async function transact<T>(store: string, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest | void): Promise<{ value: T | undefined } | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const db = await openDb()
    if (!db) return null
    try {
      const value = await new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(store, mode)
        let result: T | undefined
        const req = op(tx.objectStore(store))
        if (req) req.onsuccess = () => (result = req.result as T)
        tx.oncomplete = () => resolve(result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error ?? new Error('aborted'))
      })
      return { value }
    } catch (e) {
      if (attempt === 0 && lostConnection(e)) {
        dbPromise = null
        try {
          db.close()
        } catch {}
        continue
      }
      throw storageError(e, mode === 'readwrite')
    }
  }
  return null
}

/** 草稿存在哪：indexeddb（刷新页面还在）或 memory（刷新就没了） */
export async function storageMode(): Promise<'indexeddb' | 'memory'> {
  return (await openDb()) ? 'indexeddb' : 'memory'
}

/** 所有草稿（给了网址名就只要这本的） */
export async function listDrafts(slug?: string): Promise<PageDraft[]> {
  let list: PageDraft[]
  try {
    const r = await transact<PageDraft[]>(PAGES, 'readonly', (s) => s.getAll())
    list = r ? (r.value ?? []) : [...mem.pages.values()]
  } catch (e) {
    console.warn('[手写笔记] 读取草稿失败', (e as Error)?.message)
    list = [...mem.pages.values()]
  }
  return list.filter((d) => !slug || d.slug === slug).map((d) => ({ ...d }))
}

export async function getDraft(key: string): Promise<PageDraft | undefined> {
  const r = await transact<PageDraft>(PAGES, 'readonly', (s) => s.get(key))
  if (r) return r.value
  const d = mem.pages.get(key)
  return d ? { ...d } : undefined
}

export async function putDraft(draft: PageDraft): Promise<void> {
  const data: PageDraft = { ...draft }
  const r = await transact(PAGES, 'readwrite', (s) => {
    s.put(data)
  })
  if (!r) mem.pages.set(data.key, data)
}

/** 一次改好几页（调顺序时重新排新页） */
export async function putDrafts(drafts: PageDraft[]): Promise<void> {
  if (!drafts.length) return
  const data = drafts.map((d) => ({ ...d }))
  const r = await transact(PAGES, 'readwrite', (s) => {
    for (const d of data) s.put(d)
  })
  if (!r) for (const d of data) mem.pages.set(d.key, d)
}

export async function deleteDrafts(keys: string[]): Promise<void> {
  if (!keys.length) return
  const r = await transact(PAGES, 'readwrite', (s) => {
    for (const k of keys) s.delete(k)
  })
  if (!r) for (const k of keys) mem.pages.delete(k)
}

export async function putImage(src: string, blob: Blob): Promise<void> {
  const record: StoredImage = { src, data: await blob.arrayBuffer(), type: blob.type, createdAt: Date.now() }
  const r = await transact(IMAGES, 'readwrite', (s) => {
    s.put(record)
  })
  if (!r) mem.images.set(src, record)
}

export async function getImage(src: string): Promise<Blob | undefined> {
  const r = await transact<StoredImage>(IMAGES, 'readonly', (s) => s.get(src))
  const rec = r ? r.value : mem.images.get(src)
  return rec ? new Blob([rec.data], { type: rec.type }) : undefined
}

/** 所有待发布图片的地址和放进来的时间 */
export async function listImages(): Promise<{ src: string; createdAt: number }[]> {
  const r = await transact<StoredImage[]>(IMAGES, 'readonly', (s) => s.getAll())
  const list = r ? (r.value ?? []) : [...mem.images.values()]
  return list.map((x) => ({ src: x.src, createdAt: x.createdAt }))
}

export async function deleteImages(srcs: string[]): Promise<void> {
  if (!srcs.length) return
  const r = await transact(IMAGES, 'readwrite', (s) => {
    for (const src of srcs) s.delete(src)
  })
  if (!r) for (const src of srcs) mem.images.delete(src)
}
