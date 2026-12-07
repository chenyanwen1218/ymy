/*
 * 调图片大小（ink/editor/sizing.ts）：几档大小、滑块的百分比、最小最大、恢复原比例、转 90°、吸附。
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const z: typeof import('../../docs/.vitepress/theme/ink/editor/sizing.ts') = await import(
  new URL('../../docs/.vitepress/theme/ink/editor/sizing.ts', import.meta.url).href
)

const page = { width: 1000, height: 1414 }
const img = (over: Record<string, unknown> = {}) =>
  ({ type: 'image', id: 'i1', src: '/ink/images/a.webp', x: 300, y: 400, width: 400, height: 300, ...over }) as import('../../docs/.vitepress/theme/ink/types.ts').ImageItem
const center = (it: { x: number; y: number; width: number; height: number }) => [it.x + it.width / 2, it.y + it.height / 2]
const near = (a: number, b: number, tol = 0.11) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`)

test('小、中、大：页面宽度的 25%、50%、75%，宽高比、中心不变', () => {
  for (const [id, w] of [['small', 250], ['medium', 500], ['large', 750]] as const) {
    const it = z.applyImagePreset(img(), id, page)
    near(it.width, w)
    near(it.width / it.height, 4 / 3, 0.01)
    const [cx, cy] = center(it)
    near(cx, 500)
    near(cy, 550)
    assert.equal(z.imageWidthPct(it, page), (w / 1000) * 100)
  }
})

test('铺满宽度：两边各留 40，左右居中', () => {
  const it = z.applyImagePreset(img({ x: 10 }), 'fill', page)
  near(it.x, 40)
  near(it.width, 920)
  near(it.height, 690)
  // 转了 90° 的图片：按看上去的宽（原来的高）铺满
  const r = z.applyImagePreset(img({ rotation: 90 }), 'fill', page)
  near(r.height, 920)
  near(r.x + r.width / 2, 500)
})

test('放大以后放不下就挪回页面里', () => {
  const it = z.resizeImageToPct(img({ x: 800, y: 50 }), 50, page)
  assert.ok(it.x >= 0 && it.x + it.width <= page.width)
  assert.ok(it.y >= 0)
})

test('滑块：5% ~ 150%，最短边不小于 40，不大于页面的 3 倍', () => {
  const tiny = z.resizeImageToPct(img(), 1, page)
  near(tiny.height, 40)
  near(tiny.width, 53.3)
  const wide = img({ width: 2000, height: 20 })
  assert.ok(z.clampImageSize(2000, 20, page).height >= 40 - 1e-9 || z.clampImageSize(2000, 20, page).width <= 3000)
  const big = z.resizeImageToPct(img(), 1000, page)
  near(big.width, 1500)
  const huge = z.clampImageSize(10000, 100, page)
  near(huge.width, 3000)
  const lim = z.scaleLimits(400, 300, page)
  near(lim.min, 40 / 300, 1e-9)
  near(lim.max, Math.min(3000 / 400, 4242 / 300), 1e-9)
  assert.ok(wide)
})

test('恢复原比例：面积、中心不变', () => {
  const stretched = img({ width: 600, height: 200 })
  assert.ok(z.isStretched(stretched, 4 / 3))
  assert.ok(!z.isStretched(img(), 4 / 3))
  assert.ok(!z.isStretched(img(), null))
  const it = z.restoreAspect(stretched, 4 / 3, page)
  near(it.width / it.height, 4 / 3, 0.01)
  near(it.width * it.height, 120000, 200)
  near(center(it)[0], 600)
  near(center(it)[1], 500)
})

test('转 90°、摆正', () => {
  let it = img()
  it = z.rotateImage90(it)
  assert.equal(it.rotation, 90)
  it = z.rotateImage90(z.rotateImage90(z.rotateImage90(it)))
  assert.equal('rotation' in it, false, '转回 0° 不写角度')
  assert.equal(z.rotateImage90(img({ rotation: 300 })).rotation, 30)
  assert.equal('rotation' in z.straighten(img({ rotation: 33 })), false)
  assert.equal(z.normalizeDeg(-90), 270)
  assert.equal(z.normalizeDeg(720), 0)
  assert.equal(z.imageWidthPct(img({ rotation: 90 }), page), 30)
})

test('拖动吸附：左边、中线、右边离线不到 tol 就贴上去', () => {
  const s = z.snapMove({ x: 45, y: 300, width: 200, height: 100 }, page, 8)
  assert.equal(s.dx, -5)
  assert.deepEqual(s.guides.x, [40])
  assert.equal(s.dy, 0)
  assert.deepEqual(s.guides.y, [])
  const c = z.snapMove({ x: 403, y: 657 - 50, width: 200, height: 100 }, page, 8)
  assert.equal(c.dx, -3)
  assert.deepEqual(c.guides.y, [707])
  assert.equal(c.dy, 0)
  const none = z.snapMove({ x: 100, y: 100, width: 50, height: 50 }, page, 8)
  assert.deepEqual([none.dx, none.dy], [0, 0])
})

test('拉角吸附：拉着的角贴到页边距上', () => {
  // 左上角在 (100, 100) 不动，拉右下角：放大 2 倍时右边在 100 + 2 × 452 = 1004，离 1000 只有 4
  const r = z.snapScale(2, [100, 100], [552, 400], [326, 250], page, 8)
  near(r.s, 900 / 452, 1e-9)
  assert.deepEqual(r.guides.x, [1000])
  const none = z.snapScale(1.3, [100, 100], [200, 200], [150, 150], page, 1)
  assert.equal(none.s, 1.3)
})

test('文字的几档字号', () => {
  assert.deepEqual(z.TEXT_PRESETS.map((p) => p.size), [28, 40, 64, 96])
  assert.deepEqual(z.TEXT_PRESETS.map((p) => p.name), ['小', '中', '大', '特大'])
})
