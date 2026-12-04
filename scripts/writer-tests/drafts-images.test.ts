/*
 * 浏览器里的自动保存（drafts.ts）和图片处理（images.ts）。
 * Node 里没有 IndexedDB 和 canvas，用 fake-browser.ts 里的假实现测浏览器那条路，也测没有它们时的退路。
 * 运行：node scripts/writer-tests/drafts-images.test.ts
 */
import { lib } from './_setup.ts'
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createFakeIndexedDB, installFakeCanvas } from './fake-browser.ts'

type Drafts = typeof import('../../docs/.vitepress/theme/writer/lib/drafts.ts')
type Draft = import('../../docs/.vitepress/theme/writer/types.ts').LocalDraft
const { WriterError }: typeof import('../../docs/.vitepress/theme/writer/types.ts') = await import(lib('../types'))
const images: typeof import('../../docs/.vitepress/theme/writer/lib/images.ts') = await import(lib('images'))

const g = globalThis as any
let n = 0
/** drafts 模块里记着打开的数据库，每个场景换个地址引入，拿到新的一份 */
const freshDrafts = (): Promise<Drafts> => import(lib('drafts') + `?case=${++n}`)

const draft = (key: string, updatedAt: number, title = '标题'): Draft => ({
  key,
  slug: 'a-post',
  baseSha: null,
  post: {
    meta: { title, date: '2026-12-03 10:00:00', tags: ['甲'], categories: [], draft: false, comments: true },
    extra: { handbook: { order: 1 } },
    body: '正文'
  },
  imageIds: ['img-1'],
  updatedAt
})
const image = (id: string, bytes = [1, 2, 3, 255]) => ({
  id,
  blob: new Blob([new Uint8Array(bytes)], { type: 'image/webp' }),
  repoPath: `docs/public/img/uploads/2026/12/${id}.webp`,
  src: `/img/uploads/2026/12/${id}.webp`,
  createdAt: 1
})
const bytesOf = async (b: Blob) => [...new Uint8Array(await b.arrayBuffer())]

afterEach(() => {
  delete g.indexedDB
})

/* ---------------- drafts ---------------- */

test('没有 IndexedDB：存在内存里，照常能用', async () => {
  const d = await freshDrafts()
  assert.equal(await d.storageMode(), 'memory')
  assert.deepEqual(await d.listDrafts(), [])
  await d.saveDraft(draft('new:a', 100))
  await d.saveDraft(draft('docs/posts/b.md', 300))
  await d.saveDraft(draft('new:c', 200))
  assert.deepEqual((await d.listDrafts()).map((x) => x.key), ['docs/posts/b.md', 'new:c', 'new:a'])
  // 读出来的是一份拷贝，改它不影响存着的
  const got = (await d.getDraft('new:a'))!
  got.post.meta.title = '改了'
  assert.equal((await d.getDraft('new:a'))!.post.meta.title, '标题')
  await d.saveDraft(draft('new:a', 400, '新标题'))
  assert.equal((await d.listDrafts())[0].post.meta.title, '新标题')
  await d.deleteDraft('new:a')
  assert.equal(await d.getDraft('new:a'), undefined)

  await d.putImage(image('x'))
  await d.putImage(image('y'))
  assert.deepEqual(await bytesOf((await d.getImage('x'))!.blob), [1, 2, 3, 255])
  await d.deleteImages(['x', 'y'])
  assert.equal(await d.getImage('x'), undefined)
  assert.equal(await d.getImage('y'), undefined)
})

test('有 IndexedDB：建 blog-writer 数据库，drafts 和 images 两个表；Vue 的响应式对象也能存', async () => {
  const idb = createFakeIndexedDB()
  g.indexedDB = idb
  const d = await freshDrafts()
  assert.equal(await d.storageMode(), 'indexeddb')
  const db = idb.databases.get('blog-writer')!
  assert.equal(db.version, 1)
  assert.equal(db.stores.get('drafts')!.keyPath, 'key')
  assert.equal(db.stores.get('images')!.keyPath, 'id')

  // 界面传进来的常常是 reactive() 包过的对象（Proxy），直接存会报 DataCloneError
  const reactive = <T extends object>(o: T): T =>
    new Proxy(o, { get: (t, k) => (typeof (t as any)[k] === 'object' && (t as any)[k] !== null ? reactive((t as any)[k]) : (t as any)[k]) })
  assert.throws(() => structuredClone(reactive(draft('x', 1))))
  await d.saveDraft(reactive(draft('new:a', 100)))
  await d.saveDraft(draft('new:b', 300))
  await d.saveDraft(draft('new:c', 200))
  assert.deepEqual((await d.listDrafts()).map((x) => x.key), ['new:b', 'new:c', 'new:a'])
  assert.deepEqual(await d.getDraft('new:a'), draft('new:a', 100))
  await d.deleteDraft('new:b')
  assert.equal(await d.getDraft('new:b'), undefined)

  await d.putImage(image('p', [9, 8, 7]))
  const row = db.stores.get('images')!.rows.get('p') as { data: unknown; type: string }
  assert.ok(row.data instanceof ArrayBuffer, '图片存成 ArrayBuffer')
  const back = (await d.getImage('p'))!
  assert.ok(back.blob instanceof Blob)
  assert.equal(back.blob.type, 'image/webp')
  assert.deepEqual(await bytesOf(back.blob), [9, 8, 7])
  assert.equal(back.src, '/img/uploads/2026/12/p.webp')
  await d.putImage(image('q'))
  const before = idb.stats.transactions
  await d.deleteImages(['p', 'q'])
  assert.equal(idb.stats.transactions, before + 1, '几张图片在一个事务里删')
  assert.equal(await d.getImage('p'), undefined)
  assert.equal(await d.getImage('missing'), undefined)
})

test('数据库连接被浏览器断开（iOS Safari 后台久了）：重新打开一次再试', async () => {
  const idb = createFakeIndexedDB({ dropTransactions: 1 })
  g.indexedDB = idb
  const d = await freshDrafts()
  await d.saveDraft(draft('new:a', 1))
  assert.equal(idb.stats.opens, 2)
  assert.equal((await d.getDraft('new:a'))!.key, 'new:a')
})

test('打不开 IndexedDB（隐私模式之类）：改用内存，不报错', async () => {
  g.indexedDB = createFakeIndexedDB({ fail: true })
  const d = await freshDrafts()
  assert.equal(await d.storageMode(), 'memory')
  await d.saveDraft(draft('new:a', 1))
  assert.equal((await d.getDraft('new:a'))!.key, 'new:a')
})

test('打开 IndexedDB 一直没回应：3 秒后改用内存', async () => {
  g.indexedDB = createFakeIndexedDB({ hang: true })
  const d = await freshDrafts()
  const start = Date.now()
  assert.equal(await d.storageMode(), 'memory')
  assert.ok(Date.now() - start >= 2900)
  await d.saveDraft(draft('new:a', 1))
  assert.equal((await d.listDrafts()).length, 1)
})

test('存储空间满了：saveDraft 抛 WriterError，告诉用户怎么办', async () => {
  g.indexedDB = createFakeIndexedDB({ quota: true })
  const d = await freshDrafts()
  await assert.rejects(d.saveDraft(draft('new:a', 1)), (e: unknown) => e instanceof WriterError && /存储空间满了/.test(e.message))
  // 读还是好的
  assert.deepEqual(await d.listDrafts(), [])
})

/* ---------------- images ---------------- */

const gifBytes = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0, 0x3b]
const now = new Date()
const ym = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`

function checkNames(img: { repoPath: string; src: string; id: string; createdAt: number }, ext: string) {
  const name = new RegExp(`^docs/public/img/uploads/${ym}/([a-z0-9]{8})\\.${ext}$`).exec(img.repoPath)
  assert.ok(name, img.repoPath)
  assert.equal(img.src, `/img/uploads/${ym}/${name[1]}.${ext}`)
  assert.match(img.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.ok(Math.abs(img.createdAt - Date.now()) < 5000)
}

test('GIF 和 SVG 原样保留，起好文件名', async () => {
  const gif = new Blob([new Uint8Array(gifBytes)], { type: 'image/gif' })
  const a = await images.prepareImage(gif)
  assert.equal(a.blob, gif)
  checkNames(a, 'gif')
  const b = await images.prepareImage(gif)
  assert.notEqual(a.repoPath, b.repoPath)
  assert.notEqual(a.id, b.id)
  const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/svg+xml' })
  const s = await images.prepareImage(svg)
  assert.equal(s.blob, svg)
  checkNames(s, 'svg')
})

test('不是图片、图片太大：抛 WriterError', async () => {
  assert.equal(images.MAX_IMAGE_BYTES, 10 * 1024 * 1024)
  await assert.rejects(images.prepareImage(new Blob(['hello'], { type: 'text/plain' })), (e: unknown) => e instanceof WriterError && /不是图片/.test(e.message))
  await assert.rejects(images.prepareImage(new File(['x'], 'notes.txt')), WriterError)
  const big = new Blob([new Uint8Array(images.MAX_IMAGE_BYTES + 1)], { type: 'image/gif' })
  await assert.rejects(images.prepareImage(big), (e: unknown) => e instanceof WriterError && /图片太大（10\.0 MB）/.test(e.message))
})

test('文件没带类型时按扩展名认；Node 里没法压缩就用原图', async () => {
  const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'Photo.PNG')
  assert.equal(file.type, '')
  const img = await images.prepareImage(file)
  assert.equal(img.blob.type, 'image/png')
  checkNames(img, 'png')
})

test('压缩：长边缩到 1920，转成 WebP（质量 0.85）', async () => {
  const fake = installFakeCanvas({ width: 4000, height: 3000 })
  try {
    const input = new Blob([new Uint8Array(3_000_000)], { type: 'image/jpeg' })
    const img = await images.prepareImage(input)
    assert.deepEqual(fake.log.canvas, [[1920, 1440]])
    assert.deepEqual(fake.log.encoded, [{ type: 'image/webp', quality: 0.85 }])
    assert.equal(img.blob.type, 'image/webp')
    checkNames(img, 'webp')
    // 竖图按高缩
    fake.log.canvas.length = 0
  } finally {
    fake.uninstall()
  }
  const tall = installFakeCanvas({ width: 1000, height: 5000 })
  try {
    await images.prepareImage(new Blob([new Uint8Array(3_000_000)], { type: 'image/png' }))
    assert.deepEqual(tall.log.canvas, [[384, 1920]])
  } finally {
    tall.uninstall()
  }
})

test('浏览器不支持 WebP 编码：没有透明的转 JPEG，有透明的转 PNG', async () => {
  let fake = installFakeCanvas({ width: 1000, height: 800 }, { webp: false })
  try {
    const img = await images.prepareImage(new Blob([new Uint8Array(2_000_000)], { type: 'image/png' }))
    assert.deepEqual(fake.log.encoded.map((e) => e.type), ['image/webp', 'image/jpeg'])
    assert.equal(fake.log.encoded[1].quality, 0.85)
    assert.equal(img.blob.type, 'image/jpeg')
    checkNames(img, 'jpg')
  } finally {
    fake.uninstall()
  }
  fake = installFakeCanvas({ width: 1000, height: 800 }, { webp: false, alpha: true })
  try {
    const img = await images.prepareImage(new Blob([new Uint8Array(2_000_000)], { type: 'image/png' }))
    assert.deepEqual(fake.log.encoded.map((e) => e.type), ['image/webp', 'image/png'])
    checkNames(img, 'png')
  } finally {
    fake.uninstall()
  }
})

test('压缩后反而更大：用原图', async () => {
  const fake = installFakeCanvas({ width: 800, height: 600 }, { sizes: { 'image/webp': 900_000 } })
  try {
    const input = new Blob([new Uint8Array(500_000)], { type: 'image/jpeg' })
    const img = await images.prepareImage(input)
    assert.equal(img.blob, input)
    checkNames(img, 'jpg')
  } finally {
    fake.uninstall()
  }
})

test('会动的 WebP 不压缩（转了就只剩第一帧）；静态的照常压缩', async () => {
  const webp = (flags: number) => {
    const b = new Uint8Array(64)
    b.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0)
    b.set([...'WEBPVP8X'].map((c) => c.charCodeAt(0)), 8)
    b[16] = 10
    b[20] = flags
    return new Blob([b], { type: 'image/webp' })
  }
  const fake = installFakeCanvas({ width: 100, height: 100 }, { sizes: { 'image/webp': 10 } })
  try {
    const animated = webp(0x02)
    const a = await images.prepareImage(animated)
    assert.equal(a.blob, animated)
    assert.equal(fake.log.decoded, 0)
    const b = await images.prepareImage(webp(0))
    assert.equal(fake.log.decoded, 1)
    assert.equal(b.blob.size, 10)
  } finally {
    fake.uninstall()
  }
})

test('浏览器解不开的图片（HEIC、坏文件）：抛 WriterError；特别大的文件不去解码', async () => {
  const fake = installFakeCanvas('broken')
  try {
    await assert.rejects(images.prepareImage(new Blob([new Uint8Array(100)], { type: 'image/heic' })), (e: unknown) => e instanceof WriterError && /打不开/.test(e.message))
    const decoded = fake.log.decoded
    await assert.rejects(images.prepareImage(new Blob([new Uint8Array(51 * 1024 * 1024)], { type: 'image/png' })), /图片太大/)
    assert.equal(fake.log.decoded, decoded)
  } finally {
    fake.uninstall()
  }
})

test('空图片（0 字节，截图工具还没把图放进剪贴板）：提示稍等再粘贴，不去解码', async () => {
  const fake = installFakeCanvas({ width: 100, height: 100 })
  try {
    const empty = new File([], 'image.png', { type: 'image/png' })
    await assert.rejects(images.prepareImage(empty), (e: unknown) => e instanceof WriterError && e.code === 'invalid' && /图片是空的/.test(e.message))
    assert.equal(fake.log.decoded, 0)
  } finally {
    fake.uninstall()
  }
})
