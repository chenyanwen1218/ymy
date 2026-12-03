/*
 * 浏览器里的自动保存：还没发布的稿子和图片存在 IndexedDB（数据库 blog-writer，表 drafts 和 images）里。
 * 浏览器不支持或者打不开 IndexedDB（例如某些隐私模式）时改存在内存里：写作台照常能用，只是刷新页面后稿子就没了，
 * 界面可以用 storageMode() 判断，提醒用户。
 */
import type { LocalDraft, PendingImage } from '../types'
import { WriterError } from '../types'

const DB_NAME = 'blog-writer'
const DB_VERSION = 1
const DRAFTS = 'drafts'
const IMAGES = 'images'
/** 有的浏览器打开数据库时会一直没有回应，等这么久还没打开就改用内存 */
const OPEN_TIMEOUT = 3000

/** 图片存成 ArrayBuffer 而不是 Blob：旧版 Safari 存进 IndexedDB 的 Blob 过一阵会读不出来 */
interface StoredImage {
  id: string
  data: ArrayBuffer
  type: string
  repoPath: string
  src: string
  createdAt: number
}

const mem = {
  drafts: new Map<string, LocalDraft>(),
  images: new Map<string, PendingImage>()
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
      if (!db.objectStoreNames.contains(DRAFTS)) db.createObjectStore(DRAFTS, { keyPath: 'key' })
      if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES, { keyPath: 'id' })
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

function storageError(e: unknown, writing: boolean): WriterError {
  const name = (e as Error)?.name
  if (name === 'QuotaExceededError') {
    return new WriterError('unknown', '自动保存失败：浏览器给这个网站的存储空间满了。请先发布或删掉一些稿子，或者删掉稿子里的大图片。')
  }
  return new WriterError(
    'unknown',
    writing ? '自动保存失败，浏览器的存储出了问题。请把正文复制出来另外保存一份，然后刷新页面。' : '读取浏览器里保存的稿子失败，请刷新页面再试。'
  )
}

/**
 * 在一个事务里做事，返回最后一个请求的结果。IndexedDB 用不了时返回 null，由调用方改用内存。
 */
async function transact<T>(
  store: string,
  mode: IDBTransactionMode,
  op: (s: IDBObjectStore) => IDBRequest | void
): Promise<{ value: T | undefined } | null> {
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

/** 存一份普通的数据：界面传进来的可能是 Vue 的响应式对象，IndexedDB 存不了 */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function fromStored(r: StoredImage): PendingImage {
  return { id: r.id, blob: new Blob([r.data], { type: r.type }), repoPath: r.repoPath, src: r.src, createdAt: r.createdAt }
}

/** 稿子存在哪：indexeddb（刷新页面还在）或 memory（刷新就没了） */
export async function storageMode(): Promise<'indexeddb' | 'memory'> {
  return (await openDb()) ? 'indexeddb' : 'memory'
}

/** 所有稿子，最近保存的在前 */
export async function listDrafts(): Promise<LocalDraft[]> {
  let list: LocalDraft[]
  try {
    const r = await transact<LocalDraft[]>(DRAFTS, 'readonly', (s) => s.getAll())
    list = r ? (r.value ?? []) : [...mem.drafts.values()].map(plain)
  } catch (e) {
    // 打开写作台时就会调用这里，读不出来也别让整个页面出错
    console.warn('[writer] 读取本地稿子失败', (e as Error)?.message)
    list = [...mem.drafts.values()].map(plain)
  }
  return list.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
}

export async function getDraft(key: string): Promise<LocalDraft | undefined> {
  const r = await transact<LocalDraft>(DRAFTS, 'readonly', (s) => s.get(key))
  if (r) return r.value
  const d = mem.drafts.get(key)
  return d ? plain(d) : undefined
}

export async function saveDraft(draft: LocalDraft): Promise<void> {
  const data = plain(draft)
  const r = await transact(DRAFTS, 'readwrite', (s) => {
    s.put(data)
  })
  if (!r) mem.drafts.set(data.key, data)
}

export async function deleteDraft(key: string): Promise<void> {
  const r = await transact(DRAFTS, 'readwrite', (s) => {
    s.delete(key)
  })
  if (!r) mem.drafts.delete(key)
}

export async function putImage(image: PendingImage): Promise<void> {
  const record: StoredImage = {
    id: image.id,
    data: await image.blob.arrayBuffer(),
    type: image.blob.type,
    repoPath: image.repoPath,
    src: image.src,
    createdAt: image.createdAt
  }
  const r = await transact(IMAGES, 'readwrite', (s) => {
    s.put(record)
  })
  if (!r) mem.images.set(image.id, { id: image.id, blob: image.blob, repoPath: image.repoPath, src: image.src, createdAt: image.createdAt })
}

export async function getImage(id: string): Promise<PendingImage | undefined> {
  const r = await transact<StoredImage>(IMAGES, 'readonly', (s) => s.get(id))
  if (r) return r.value ? fromStored(r.value) : undefined
  const img = mem.images.get(id)
  return img ? { ...img } : undefined
}

export async function deleteImages(ids: string[]): Promise<void> {
  if (!ids.length) return
  const r = await transact(IMAGES, 'readwrite', (s) => {
    for (const id of ids) s.delete(id)
  })
  if (!r) for (const id of ids) mem.images.delete(id)
}
