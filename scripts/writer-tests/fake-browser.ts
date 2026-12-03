/*
 * 测试用的假浏览器接口：一个够用的 IndexedDB，和压缩图片用到的 createImageBitmap、OffscreenCanvas。
 * 只实现写作台用到的那部分，回调和真的一样是异步触发的。
 */

const later = (fn: () => void) => setTimeout(fn, 0)

function domError(name: string, message = name) {
  const e = new Error(message)
  e.name = name
  return e
}

interface FakeIdbOptions {
  /** 打开数据库时一直不回应（测超时） */
  hang?: boolean
  /** 打开数据库直接失败（测隐私模式） */
  fail?: boolean
  /** 前几次 db.transaction() 抛 InvalidStateError（测 iOS Safari 断开连接） */
  dropTransactions?: number
  /** 写入时报存储空间满了 */
  quota?: boolean
}

export function createFakeIndexedDB(opts: FakeIdbOptions = {}) {
  const databases = new Map<string, { version: number; stores: Map<string, { keyPath: string; rows: Map<string, unknown> }> }>()
  let drops = opts.dropTransactions ?? 0
  const stats = { opens: 0, transactions: 0 }

  function makeDb(name: string) {
    const data = databases.get(name)!
    return {
      name,
      onversionchange: null as null | (() => void),
      onclose: null as null | (() => void),
      objectStoreNames: { contains: (s: string) => data.stores.has(s) },
      createObjectStore(store: string, o: { keyPath: string }) {
        data.stores.set(store, { keyPath: o.keyPath, rows: new Map() })
      },
      close() {},
      transaction(storeName: string, mode: string) {
        stats.transactions++
        if (drops > 0) {
          drops--
          throw domError('InvalidStateError', 'The database connection is closing.')
        }
        const store = data.stores.get(storeName)
        if (!store) throw domError('NotFoundError')
        let pending = 0
        let failed = false
        const tx: any = { oncomplete: null, onerror: null, onabort: null, error: null }
        const finish = () => later(() => (failed ? tx.onabort?.() : tx.oncomplete?.()))
        const request = (work: () => unknown) => {
          const req: any = { onsuccess: null, onerror: null, result: undefined }
          pending++
          later(() => {
            try {
              req.result = work()
              req.onsuccess?.()
            } catch (e) {
              failed = true
              tx.error = e
              tx.onerror?.()
            }
            if (--pending === 0) finish()
          })
          return req
        }
        const readonly = () => {
          if (mode !== 'readwrite') throw domError('ReadOnlyError')
          if (opts.quota) throw domError('QuotaExceededError')
        }
        tx.objectStore = () => ({
          get: (key: string) => request(() => structuredClone(store.rows.get(key))),
          getAll: () => request(() => [...store.rows.values()].map((v) => structuredClone(v))),
          put: (value: Record<string, string>) =>
            request(() => {
              readonly()
              store.rows.set(value[store.keyPath], structuredClone(value))
            }),
          delete: (key: string) =>
            request(() => {
              readonly()
              store.rows.delete(key)
            })
        })
        // 没有发任何请求的事务也要结束
        later(() => pending === 0 && finish())
        return tx
      }
    }
  }

  const factory = {
    stats,
    databases,
    open(name: string, version: number) {
      stats.opens++
      const req: any = { onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null, result: undefined }
      if (opts.hang) return req
      later(() => {
        if (opts.fail) {
          req.error = domError('UnknownError')
          return req.onerror?.()
        }
        const existing = databases.get(name)
        if (!existing) databases.set(name, { version: 0, stores: new Map() })
        const data = databases.get(name)!
        req.result = makeDb(name)
        if (data.version < version) {
          data.version = version
          req.onupgradeneeded?.()
        }
        req.onsuccess?.()
      })
      return req
    }
  }
  return factory
}

interface FakeCanvasOptions {
  /** 支持编码成 WebP 吗（Safari 不支持，会返回 PNG） */
  webp?: boolean
  /** 画上去的图有没有透明像素 */
  alpha?: boolean
  /** 编码出来的文件大小，按类型给；默认按像素数算 */
  sizes?: Record<string, number>
}

/** 假的 createImageBitmap + OffscreenCanvas。记下画布尺寸和编码请求 */
export function installFakeCanvas(image: { width: number; height: number } | 'broken', opts: FakeCanvasOptions = {}) {
  const log = { decoded: 0, canvas: [] as [number, number][], encoded: [] as { type: string; quality?: number }[] }
  const g = globalThis as any
  g.createImageBitmap = async () => {
    log.decoded++
    if (image === 'broken') throw domError('InvalidStateError', 'The source image could not be decoded.')
    return { width: image.width, height: image.height, close() {} }
  }
  g.OffscreenCanvas = class {
    width: number
    height: number
    constructor(w: number, h: number) {
      this.width = w
      this.height = h
      log.canvas.push([w, h])
    }
    getContext() {
      const w = this.width
      const h = this.height
      return {
        imageSmoothingQuality: 'low',
        drawImage() {},
        getImageData: () => {
          const data = new Uint8ClampedArray(w * h * 4).fill(255)
          if (opts.alpha) data[3] = 0
          return { data }
        }
      }
    }
    async convertToBlob({ type, quality }: { type: string; quality?: number }) {
      log.encoded.push({ type, quality })
      const actual = type === 'image/webp' && opts.webp === false ? 'image/png' : type
      const size = opts.sizes?.[actual] ?? Math.round((this.width * this.height) / 10)
      return new Blob([new Uint8Array(size)], { type: actual })
    }
  }
  return {
    log,
    uninstall() {
      delete g.createImageBitmap
      delete g.OffscreenCanvas
    }
  }
}
