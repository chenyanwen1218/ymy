/*
 * 导入 PDF：背景图存放处（IndexedDB，用 writer-tests 里的假 IndexedDB）和几个小算法。
 * 真正画 PDF 页面要浏览器，这里不测。
 */
import '../writer-tests/_setup.ts'
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createFakeIndexedDB } from '../writer-tests/fake-browser.ts'

const PDF = new URL('../../docs/.vitepress/theme/ink/pdf/', import.meta.url)
type Bg = typeof import('../../docs/.vitepress/theme/ink/pdf/backgrounds.ts')
const h: typeof import('../../docs/.vitepress/theme/ink/pdf/pdfjs-helpers.ts') = await import(new URL('pdfjs-helpers.ts', PDF).href)

const g = globalThis as any
let n = 0
/** backgrounds 模块里记着打开的数据库，每个场景换个地址引入，拿到新的一份 */
const freshBg = (): Promise<Bg> => import(new URL('backgrounds.ts', PDF).href + `?case=${++n}`)
const blob = (bytes: number[], type = 'image/webp') => new Blob([new Uint8Array(bytes)], { type })
const bytesOf = async (b: Blob | null) => (b ? [...new Uint8Array(await b.arrayBuffer())] : null)
const meta = { width: 1400, height: 2004, ext: 'webp' as const }

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
afterEach(() => {
  delete g.indexedDB
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator)
})

function fakeNavigator() {
  const calls = { persist: 0 }
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { storage: { persist: async () => (calls.persist++, true) } }
  })
  return calls
}

/* ---------------- 背景图存放处 ---------------- */

test('IndexedDB：存、取、有没有、列出、删除', async () => {
  const idb = createFakeIndexedDB()
  g.indexedDB = idb
  const calls = fakeNavigator()
  const bg = await freshBg()
  assert.equal(await bg.putBackground('ab12', blob([1, 2, 3]), meta), 'local:ab12')
  assert.equal(await bg.putBackground('cd34', blob([9], 'image/jpeg'), { ...meta, ext: 'jpg' }), 'local:cd34')
  // 存进了 blog-ink-backgrounds，存的是 ArrayBuffer
  const rows = idb.databases.get('blog-ink-backgrounds')!.stores.get('backgrounds')!.rows
  assert.deepEqual([...rows.keys()], ['ab12', 'cd34'])
  assert.ok((rows.get('ab12') as any).data instanceof ArrayBuffer)

  const got = await bg.getBackground('local:ab12')
  assert.deepEqual(await bytesOf(got), [1, 2, 3])
  assert.equal(got!.type, 'image/webp')
  assert.equal((await bg.getBackground('local:cd34'))!.type, 'image/jpeg')
  assert.equal(await bg.getBackground('local:nope'), null)
  assert.equal(await bg.hasBackground('local:ab12'), true)
  assert.equal(await bg.hasBackground('local:nope'), false)

  const list = await bg.listBackgrounds()
  assert.deepEqual(
    list.map((i) => [i.src, i.ext, i.bytes, i.width, i.height]),
    [
      ['local:ab12', 'webp', 3, 1400, 2004],
      ['local:cd34', 'jpg', 1, 1400, 2004]
    ]
  )
  assert.equal(await bg.backgroundsPersistent(), true)

  await bg.deleteBackgrounds(['local:ab12', 'not-a-src'])
  assert.equal(await bg.hasBackground('local:ab12'), false)
  assert.deepEqual((await bg.listBackgrounds()).map((i) => i.src), ['local:cd34'])

  // 同名覆盖
  await bg.putBackground('cd34', blob([7, 7]), meta)
  assert.deepEqual(await bytesOf(await bg.getBackground('local:cd34')), [7, 7])
  // 申请持久保存只问一次
  assert.equal(calls.persist, 1)
})

test('换一个模块实例（相当于刷新页面）还能读到', async () => {
  const idb = createFakeIndexedDB()
  g.indexedDB = idb
  await (await freshBg()).putBackground('k1', blob([5]), meta)
  const again = await freshBg()
  assert.deepEqual(await bytesOf(await again.getBackground('local:k1')), [5])
})

test('名字不对：存的时候抛出，取的时候当没有', async () => {
  g.indexedDB = createFakeIndexedDB()
  const bg = await freshBg()
  for (const bad of ['', 'AB12', '-ab', 'a b', 'a/b', 'x'.repeat(65)]) {
    await assert.rejects(() => bg.putBackground(bad, blob([1]), meta), /背景图的名字不对/)
  }
  await bg.putBackground('x'.repeat(64), blob([1]), meta)
  assert.equal(bg.backgroundKeyOf('local:ab-12'), 'ab-12')
  assert.equal(bg.backgroundKeyOf('/ink/images/a.webp'), null)
  assert.equal(await bg.getBackground('../etc'), null)
  assert.equal(await bg.hasBackground('local:'), false)
})

test('没有 IndexedDB：放在内存里，照常能用，提醒不能长期保存', async () => {
  const bg = await freshBg()
  assert.equal(await bg.backgroundsPersistent(), false)
  assert.equal(await bg.putBackground('m1', blob([4, 4]), meta), 'local:m1')
  assert.deepEqual(await bytesOf(await bg.getBackground('local:m1')), [4, 4])
  assert.equal(await bg.hasBackground('local:m1'), true)
  assert.deepEqual((await bg.listBackgrounds()).map((i) => i.src), ['local:m1'])
  await bg.deleteBackgrounds(['local:m1'])
  assert.equal(await bg.hasBackground('local:m1'), false)
})

test('IndexedDB 打不开（隐私模式）：不抛出，改放内存', async () => {
  g.indexedDB = createFakeIndexedDB({ fail: true })
  const bg = await freshBg()
  assert.equal(await bg.putBackground('p1', blob([1]), meta), 'local:p1')
  assert.deepEqual(await bytesOf(await bg.getBackground('local:p1')), [1])
  assert.equal(await bg.backgroundsPersistent(), false)
})

test('打开数据库一直没回应：3 秒后改放内存，不卡住', async () => {
  g.indexedDB = createFakeIndexedDB({ hang: true })
  const bg = await freshBg()
  const t0 = Date.now()
  assert.equal(await bg.putBackground('h1', blob([2]), meta), 'local:h1')
  assert.ok(Date.now() - t0 < 5000)
  assert.deepEqual(await bytesOf(await bg.getBackground('local:h1')), [2])
})

test('空间满了：这张放进内存，不抛出，backgroundsPersistent 变成 false', async () => {
  g.indexedDB = createFakeIndexedDB({ quota: true })
  const bg = await freshBg()
  assert.equal(await bg.backgroundsPersistent(), true)
  assert.equal(await bg.putBackground('q1', blob([3]), meta), 'local:q1')
  assert.deepEqual(await bytesOf(await bg.getBackground('local:q1')), [3])
  assert.equal(await bg.backgroundsPersistent(), false)
})

test('iOS Safari 断开连接：重新打开一次再做', async () => {
  const idb = createFakeIndexedDB({ dropTransactions: 1 })
  g.indexedDB = idb
  const bg = await freshBg()
  await bg.putBackground('r1', blob([8]), meta)
  assert.equal(idb.stats.opens, 2)
  assert.equal(await bg.backgroundsPersistent(), true)
  assert.deepEqual(await bytesOf(await bg.getBackground('local:r1')), [8])
})

test('没有 navigator.storage.persist 也不出错', async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
  g.indexedDB = createFakeIndexedDB()
  const bg = await freshBg()
  bg.requestPersistentStorage()
  await bg.putBackground('s1', blob([1]), meta)
  assert.equal(await bg.hasBackground('local:s1'), true)
})

/* ---------------- 小算法 ---------------- */

test('页面大小：宽 1000，高按比例', () => {
  assert.deepEqual(h.pageUnitSize(417, 597), { width: 1000, height: 1432 })
  assert.deepEqual(h.pageUnitSize(842, 595), { width: 1000, height: 707 })
  assert.deepEqual(h.pageUnitSize(0, 10), { width: 1000, height: 1414 })
})

/** pdf.js 的 viewport.transform（scale 下、page 大小 w×h、rotation） */
function vpTransform(w: number, h0: number, rotation: number, scale: number): number[] {
  // 和 pdf.js PageViewport 的写法一样：先翻转 y，再旋转
  const [cx, cy] = [w / 2, h0 / 2]
  let rA: number, rB: number, rC: number, rD: number
  switch (rotation % 360) {
    case 90: [rA, rB, rC, rD] = [0, 1, 1, 0]; break
    case 180: [rA, rB, rC, rD] = [-1, 0, 0, 1]; break
    case 270: [rA, rB, rC, rD] = [0, -1, -1, 0]; break
    default: [rA, rB, rC, rD] = [1, 0, 0, -1]
  }
  const rotated = rA === 0
  const width = (rotated ? h0 : w) * scale
  const height = (rotated ? w : h0) * scale
  const ox = width / 2 - (rA * scale * cx + rC * scale * cy)
  const oy = height / 2 - (rB * scale * cx + rD * scale * cy)
  return [rA * scale, rB * scale, rC * scale, rD * scale, ox, oy]
}

test('能点的区域：PDF 坐标换成页面单位（翻转 y、按宽 1000 缩放、保留一位小数）', () => {
  // 500×800 的页，宽放大到 1000 是 2 倍；PDF 左下角原点
  const t = vpTransform(500, 800, 0, 2) as any
  const page = { width: 1000, height: 1600 }
  assert.deepEqual(h.rectToPageUnits([10, 700, 60, 790], t, page), { x: 20, y: 20, width: 100, height: 180 })
  // 反着写的 rect 也行
  assert.deepEqual(h.rectToPageUnits([60, 790, 10, 700], t, page), { x: 20, y: 20, width: 100, height: 180 })
  assert.deepEqual(h.rectToPageUnits([0.333, 0, 1.111, 1], t, page), { x: 0.7, y: 1598, width: 1.6, height: 2 })
  // 大小是 0、在页面外、坏数据：丢掉
  assert.equal(h.rectToPageUnits([10, 10, 10, 50], t, page), null)
  assert.equal(h.rectToPageUnits([600, 10, 700, 50], t, page), null)
  assert.equal(h.rectToPageUnits([NaN, 0, 1, 1], t, page), null)
  assert.equal(h.rectToPageUnits([1, 2], t, page), null)
  // 伸出页面的部分裁掉
  assert.deepEqual(h.rectToPageUnits([-10, 790, 10, 810], t, page), { x: 0, y: 0, width: 20, height: 20 })
})

test('能点的区域：转了 90 度的页', () => {
  // 横放的页：PDF 里 600 宽 400 高，Rotate 90，看到的是 400 宽 600 高；宽 1000 是 2.5 倍
  const t = vpTransform(600, 400, 90, 2.5) as any
  const page = { width: 1000, height: 1500 }
  // PDF 左下角那一块 → 转 90 度（顺时针）后在左上角
  assert.deepEqual(h.rectToPageUnits([0, 0, 40, 20], t, page), { x: 0, y: 0, width: 50, height: 100 })
  // PDF 右上角 → 右下角
  assert.deepEqual(h.rectToPageUnits([560, 380, 600, 400], t, page), { x: 950, y: 1400, width: 50, height: 100 })
})

test('网址只留 http、https', () => {
  assert.equal(h.safeHttpUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1')
  assert.equal(h.safeHttpUrl('http://example.com'), 'http://example.com/')
  for (const bad of ['javascript:alert(1)', 'mailto:a@b.c', 'file:///c:/x', 'ftp://x', 'not a url', '', null, 3]) {
    assert.equal(h.safeHttpUrl(bad), undefined, String(bad))
  }
})

function pixels(parts: [number, [number, number, number, number?]][]): number[] {
  const out: number[] = []
  for (const [count, [r, g, b, a = 255]] of parts) for (let i = 0; i < count; i++) out.push(r, g, b, a)
  return out
}

test('主色：大面积的底色赢，小字、细线不影响', () => {
  // 深色模板：大片深色底 + 不少金色线和白字（加起来比底色少，但比任何一种字的颜色都多也没关系）
  const dark = pixels([
    [600, [30, 28, 26]],
    [10, [34, 30, 28]],
    [250, [200, 160, 60]],
    [164, [255, 255, 255]]
  ])
  const c = h.dominantColor(dark)
  assert.match(c, /^#[0-9a-f]{6}$/)
  assert.equal(c, '#1e1c1a')
  // 平均法会是偏亮的灰；分格子取最大的那一格才是底色
  const lum = parseInt(c.slice(1, 3), 16) + parseInt(c.slice(3, 5), 16) + parseInt(c.slice(5, 7), 16)
  assert.ok(lum < 120)
  // 白纸 + 黑字
  assert.equal(h.dominantColor(pixels([[900, [255, 255, 255]], [124, [0, 0, 0]]])), '#ffffff')
  // 透明当白纸
  assert.equal(h.dominantColor(pixels([[10, [0, 0, 0, 0]]])), '#ffffff')
  assert.equal(h.dominantColor([]), '#ffffff')
})

test('按内容起名字：SHA-256 前 32 个字，小写十六进制，符合背景图名字的规则', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5])
  const key = await h.contentKey(bytes)
  assert.equal(key, createHash('sha256').update(bytes).digest('hex').slice(0, 32))
  assert.match('local:' + key, /^local:[a-z0-9][a-z0-9-]{0,63}$/)
  assert.equal(await h.contentKey(new Uint8Array([1, 2, 3, 4, 5])), key)
  assert.notEqual(await h.contentKey(new Uint8Array([1, 2, 3, 4, 6])), key)
})

test('没有 crypto.subtle：用简单哈希，也是 32 个十六进制字，内容不同名字不同', async () => {
  const real = Object.getOwnPropertyDescriptor(globalThis, 'crypto')!
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} })
  try {
    const a = await h.contentKey(new Uint8Array([1, 2, 3]))
    assert.match(a, /^[0-9a-f]{32}$/)
    assert.equal(a, h.simpleHash(new Uint8Array([1, 2, 3])))
    const seen = new Set<string>()
    for (let i = 0; i < 2000; i++) seen.add(await h.contentKey(new Uint8Array([i & 255, i >> 8, 7])))
    assert.equal(seen.size, 2000)
    assert.notEqual(h.simpleHash(new Uint8Array([0])), h.simpleHash(new Uint8Array([0, 0])))
  } finally {
    Object.defineProperty(globalThis, 'crypto', real)
  }
})

test('背景图像素大小：按宽算高，太高的整体缩小，不超过 iPad 画布限制', () => {
  assert.deepEqual(h.rasterSize(1400, 597 / 417), { width: 1400, height: 2004 })
  const tall = h.rasterSize(1400, 10)
  assert.ok(tall.height <= 4096 && tall.width * tall.height <= 4096 * 4096 * 0.5)
  assert.equal(tall.height, Math.round(tall.width * 10))
  const huge = h.rasterSize(99999, 1)
  assert.ok(huge.width <= 4096 && huge.width * huge.height <= 4096 * 4096 * 0.5)
})

test('认 PDF 文件头、挑标题', () => {
  const enc = (s: string) => new TextEncoder().encode(s)
  assert.equal(h.looksLikePdf(enc('%PDF-1.7\n')), true)
  assert.equal(h.looksLikePdf(enc('garbage\n%PDF-1.4')), true)
  assert.equal(h.looksLikePdf(enc('<html>')), false)
  assert.equal(h.looksLikePdf(enc('')), false)
  assert.equal(h.pickTitle('  我的 手帐  ', 'a.pdf'), '我的 手帐')
  assert.equal(h.pickTitle('', 'Cornell Notes.PDF'), 'Cornell Notes')
  assert.equal(h.pickTitle(undefined, 'x.pdf'), 'x')
  assert.equal(h.pickTitle(null, ''), 'PDF')
})
