/*
 * 位置和形状：点中、套索、范围、移动缩放旋转、局部擦除。
 * 运行：node --test scripts/ink-tests/geometry.test.ts
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ImageItem, InkItem, ShapeItem, StrokeItem, TapeItem, TextItem } from '../../docs/.vitepress/theme/ink/types.ts'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const mod = (name: string) => new URL(`${name}.ts`, CORE).href
const geo: typeof import('../../docs/.vitepress/theme/ink/core/geometry.ts') = await import(mod('geometry'))

const near = (a: number, b: number, eps = 0.15) => Math.abs(a - b) <= eps

function hline(x1: number, x2: number, y: number, p: number, step = 2, pen: StrokeItem['pen'] = 'fountain', size = 4): StrokeItem {
  const points: number[] = []
  for (let x = x1; x <= x2; x += step) points.push(x, y, x === x1 ? p - 0.05 : p)
  return { type: 'stroke', id: 'st', pen, color: '#000000', size, points }
}
const rect = (shape: Partial<ShapeItem> = {}): ShapeItem => ({ type: 'shape', id: 'r', shape: 'rect', color: '#000000', size: 4, points: [100, 100, 300, 100, 300, 200, 100, 200], ...shape })
const image = (rotation?: number): ImageItem => ({ type: 'image', id: 'im', src: '/ink/images/a.webp', x: 100, y: 100, width: 200, height: 100, ...(rotation ? { rotation } : {}) })
const tape = (): TapeItem => ({ type: 'tape', id: 'tp', x1: 100, y1: 100, x2: 300, y2: 300, width: 40, color: '#f3a6bd' })
const text = (t = 'abc', width = 200): TextItem => ({ type: 'text', id: 'tx', x: 100, y: 100, width, text: t, color: '#000000', fontSize: 20 })

/* ---------- 点中 ---------- */

test('笔迹按轮廓点中：重按变粗的地方也算', () => {
  const s = hline(100, 300, 200, 1) // 重按：比设定的 4 粗
  assert.ok(geo.hitTest(s, 200, 200, 0))
  assert.ok(geo.hitTest(s, 200, 202.8, 0), '离中线 2.8，超过半个笔粗 2，但还在轮廓里')
  assert.ok(!geo.hitTest(s, 200, 205, 0))
  assert.ok(geo.hitTest(s, 200, 205, 2), '允许偏差 2 就点得中')
  assert.ok(!geo.hitTest(s, 350, 200, 5), '线头外面')
  const hl = hline(100, 300, 400, 0.5, 2, 'highlighter', 24)
  assert.ok(geo.hitTest(hl, 200, 410, 0), '荧光笔很宽')
  assert.ok(!geo.hitTest(hl, 200, 415, 0))
})

test('形状按描边点中：空心的点里面不算，填了色的算', () => {
  const r = rect()
  assert.ok(geo.hitTest(r, 200, 101, 0), '边上')
  assert.ok(geo.hitTest(r, 300, 150, 0), '右边')
  assert.ok(!geo.hitTest(r, 200, 150, 4), '空心的里面')
  assert.ok(geo.hitTest(rect({ fill: '#ff000033' }), 200, 150, 0), '填了色的里面')
  // 斜的椭圆：中心 (500, 500)，半径 100 × 40，转 30°
  const e: ShapeItem = { type: 'shape', id: 'e', shape: 'ellipse', color: '#000000', size: 2, points: [500, 500, 100, 40, 30] }
  const a = (30 * Math.PI) / 180
  assert.ok(geo.hitTest(e, 500 + 100 * Math.cos(a), 500 + 100 * Math.sin(a), 0.5), '长轴的端点')
  assert.ok(!geo.hitTest(e, 600, 500, 2), '没转时的端点，现在不在线上')
  assert.ok(!geo.hitTest(e, 500, 500, 5), '中心')
  // 箭头：翼尖也点得中
  const ar: ShapeItem = { type: 'shape', id: 'a', shape: 'arrow', color: '#000000', size: 3, points: [100, 600, 400, 600] }
  const b = geo.itemBounds(ar)
  assert.ok(b.y < 600 - 5 && b.y + b.height > 600 + 5, '范围包括箭头')
  assert.ok(geo.hitTest(ar, 400 - 18 * Math.cos(0.5), 600 - 18 * Math.sin(0.5), 1), '翼尖')
})

test('转过的图片、斜的胶带、文字框', () => {
  const im = image(90) // 中心 (200, 150)，转 90° 后竖着：x 150 ~ 250，y 50 ~ 250
  assert.ok(geo.hitTest(im, 200, 60, 0))
  assert.ok(!geo.hitTest(im, 110, 150, 0), '没转时在里面，转了以后不在')
  assert.ok(geo.hitTest(im, 110, 150, 45), '允许偏差够大就算')
  const b = geo.itemBounds(im)
  assert.ok(near(b.x, 150) && near(b.y, 50) && near(b.width, 100) && near(b.height, 200), JSON.stringify(b))

  const tp = tape() // 从 (100, 100) 斜着到 (300, 300)，宽 40
  assert.ok(geo.hitTest(tp, 200, 200, 0))
  assert.ok(geo.hitTest(tp, 210, 190, 0), '离中线 14，在宽度里')
  assert.ok(!geo.hitTest(tp, 230, 170, 0), '离中线 42，在外面')
  assert.ok(!geo.hitTest(tp, 290, 110, 5), '外框的角上，但不在胶带上')

  // 文字框：按换行以后的行数算高度（Node 里汉字按一个字号宽）
  const tx = text('一二三四五六七八九十一二三四五', 200) // 15 个字 × 20 = 300 宽，换成两行
  const tb = geo.itemBounds(tx)
  assert.ok(near(tb.height, 2 * 20 * 1.4), `两行高 ${tb.height}`)
  assert.ok(geo.hitTest(tx, 150, 150, 0), '第二行')
  assert.ok(!geo.hitTest(tx, 150, 160, 0), '第二行下面')
})

test('点在多边形里：按绕数算，绕两圈的套索里面也算', () => {
  const sq = [0, 0, 100, 0, 100, 100, 0, 100]
  assert.ok(geo.pointInPolygon(50, 50, sq))
  assert.ok(!geo.pointInPolygon(150, 50, sq))
  assert.ok(geo.pointInPolygon(50, 50, [...sq, ...sq]), '同一个圈画了两遍')
  // 8 字形：两个圈都算
  const eight = [100, 50, 50, 0, 0, 50, 50, 100, 100, 50, 150, 0, 200, 50, 150, 100]
  assert.ok(geo.pointInPolygon(50, 50, eight) && geo.pointInPolygon(150, 50, eight))
})

/* ---------- 套索 ---------- */

test('套索：一大半在圈里才算圈住', () => {
  const box = (x1: number, y1: number, x2: number, y2: number) => [x1, y1, x2, y1, x2, y2, x1, y2]
  const s: StrokeItem = { ...hline(0, 100, 50, 0.4), id: 's' }
  assert.deepEqual(geo.itemsInLasso([s], box(-10, 0, 70, 100)), ['s'], '七成在里面')
  assert.deepEqual(geo.itemsInLasso([s], box(-10, 0, 30, 100)), [], '三成在里面')
  // 点很密的一头不会占便宜：按长度算
  const dense: StrokeItem = { type: 'stroke', id: 'd', pen: 'ball', color: '#000000', size: 3, points: [] }
  for (let x = 0; x <= 30; x += 0.5) dense.points.push(x, 50, 0.4)
  dense.points.push(100, 50, 0.4)
  assert.deepEqual(geo.itemsInLasso([dense], box(-10, 0, 40, 100)), [], '点多的那三成不算一大半')

  const im: ImageItem = { ...image(), id: 'im' } // x 100 ~ 300，y 100 ~ 200
  assert.deepEqual(geo.itemsInLasso([im], box(90, 90, 270, 210)), ['im'], '八成五在里面')
  assert.deepEqual(geo.itemsInLasso([im], box(90, 90, 160, 210)), [], '三成在里面')
  const r = rect()
  assert.deepEqual(geo.itemsInLasso([r], box(90, 90, 310, 210)), ['r'])
  assert.deepEqual(geo.itemsInLasso([r], box(150, 150, 250, 250)), [], '只圈住一角')
  const tx: TextItem = { ...text(), id: 'tx' }
  assert.deepEqual(geo.itemsInLasso([tx], box(90, 90, 310, 140)), ['tx'])
})

/* ---------- 移动、缩放、旋转 ---------- */

test('移动：每样东西都跟着走，id 不变', () => {
  const items: InkItem[] = [
    hline(100, 200, 100, 0.4),
    rect(),
    { type: 'shape', id: 'e', shape: 'ellipse', color: '#000000', size: 2, points: [500, 500, 100, 40, 30] },
    image(20),
    text(),
    tape()
  ]
  for (const it of items) {
    const before = geo.itemBounds(it)
    const moved = geo.transformItem(it, geo.translate(15, -25))
    assert.equal(moved.id, it.id)
    assert.notEqual(moved, it, '返回新对象')
    const after = geo.itemBounds(moved)
    assert.ok(near(after.x, before.x + 15, 0.2) && near(after.y, before.y - 25, 0.2), `${it.type} 移动后的范围`)
    assert.ok(near(after.width, before.width, 0.3) && near(after.height, before.height, 0.3))
  }
})

test('旋转：图片、椭圆加上角度；胶带、笔迹、形状的点跟着转；文字框只转中心', () => {
  const m = geo.rotateAround(90, 0, 0) // (x, y) → (-y, x)
  const im = geo.transformItem(image(20), m)
  assert.equal(im.rotation, 110)
  assert.ok(near(im.x + im.width / 2, -150) && near(im.y + im.height / 2, 200), '中心跟着转')
  const e = geo.transformItem({ type: 'shape', id: 'e', shape: 'ellipse', color: '#000000', size: 2, points: [500, 500, 100, 40, 170] } as ShapeItem, m)
  assert.deepEqual(e.points, [-500, 500, 100, 40, -100], '170 + 90 = 260，换成 -100')
  const tp = geo.transformItem(tape(), m)
  assert.deepEqual([tp.x1, tp.y1, tp.x2, tp.y2], [-100, 100, -300, 300])
  const s = geo.transformItem(hline(100, 104, 0, 0.4), m)
  assert.ok(near(s.points[0], 0, 1e-9) && s.points[1] === 100 && near(s.points[2], 0.35, 1e-9), '笔迹的点转了，压力不变')
  const tx = geo.transformItem(text(), m) // 一行：中心 (200, 114)
  assert.ok(near(tx.x + tx.width / 2, -114) && near(tx.y + 14, 200), `文字框中心 ${tx.x}, ${tx.y}`)
  assert.equal(tx.width, 200)
  assert.ok(!('rotation' in tx))
  // 转回 0° 的图片不写 rotation
  const back = geo.transformItem(image(-90), m)
  assert.ok(!('rotation' in back))
})

test('等比例缩放：粗细、字号、宽高一起变', () => {
  const m = geo.scaleAround(2, 0, 0)
  assert.equal(geo.transformItem(hline(100, 104, 0, 0.4), m).size, 8)
  const r = geo.transformItem(rect(), m)
  assert.deepEqual(r.points, [200, 200, 600, 200, 600, 400, 200, 400])
  assert.equal(r.size, 8)
  const tx = geo.transformItem(text(), m)
  assert.equal(tx.fontSize, 40)
  assert.equal(tx.width, 400)
  assert.ok(near(tx.x, 200) && near(tx.y, 200), '左上角也跟着放大')
  const im = geo.transformItem(image(), m)
  assert.deepEqual([im.x, im.y, im.width, im.height], [200, 200, 400, 200])
  const tp = geo.transformItem(tape(), m)
  assert.equal(tp.width, 80)
})

/* ---------- 局部擦除 ---------- */

const two = (p1 = 0.5, p2 = 0.5): StrokeItem => ({ type: 'stroke', id: 'orig', pen: 'ball', color: '#000000', size: 4, points: [100, 200, p1, 300, 200, p2] })

test('擦除：断口正好切在橡皮的圆边上（两个点之间穿过也切得开）', () => {
  // 只有两个点的直线，橡皮在中间：圆心到中线的距离要小于 半径 10 + 半个笔粗 2
  const parts = geo.eraseFromStroke(two(0.2, 0.6), 200, 200, 10)
  assert.equal(parts.length, 2)
  assert.equal(parts[0].id, 'orig', '第一段用原来的 id')
  assert.notEqual(parts[1].id, 'orig')
  assert.deepEqual(parts[0].points, [100, 200, 0.2, 188, 200, 0.38], '切在 188，压力按位置插值')
  assert.deepEqual(parts[1].points, [212, 200, 0.42, 300, 200, 0.6])
})

test('擦除：擦掉一头、全擦掉、没碰到、碰到墨水的边', () => {
  const end = geo.eraseFromStroke(two(), 300, 200, 10)
  assert.equal(end.length, 1)
  assert.deepEqual(end[0].points, [100, 200, 0.5, 288, 200, 0.5])
  assert.deepEqual(geo.eraseFromStroke(two(), 200, 200, 200), [])
  const s = two()
  const untouched = geo.eraseFromStroke(s, 200, 260, 10)
  assert.equal(untouched.length, 1)
  assert.equal(untouched[0], s, '没碰到就是原来的对象')
  assert.equal(geo.eraseFromStroke(two(), 200, 211, 10).length, 2, '离中线 11，碰到了墨水的边')
  // 很密的点：断口两边都补上了点
  const dense = hline(100, 300, 200, 0.4, 3)
  const parts = geo.eraseFromStroke(dense, 200, 200, 10)
  assert.equal(parts.length, 2)
  assert.ok(near(parts[0].points.at(-3)!, 188, 0.06), `第一段到 ${parts[0].points.at(-3)}`)
  assert.ok(near(parts[1].points[0], 212, 0.06), `第二段从 ${parts[1].points[0]}`)
  // 擦完的碎渣（比半个笔粗短）不留
  const crumbs = geo.eraseFromStroke(two(), 106, 200, 10)
  assert.ok(crumbs.every((p) => p.points[0] >= 117), '左边只剩 100 ~ 94 之外的一点点，不要了')
})

test('擦荧光笔（平头）：缺口和橡皮差不多宽', () => {
  const hl = hline(100, 300, 200, 0.5, 2, 'highlighter', 24)
  const parts = geo.eraseFromStroke(hl, 200, 200, 10)
  assert.equal(parts.length, 2)
  const gap = parts[1].points[0] - parts[0].points.at(-3)!
  assert.ok(gap > 20 && gap <= 32, `缺口 ${gap.toFixed(1)}（橡皮直径 20）`)
  assert.equal(geo.eraseFromStroke(hl, 200, 215, 10).length, 2, '橡皮压住荧光笔的边也擦得断')
})

test('只有一个点的笔迹：擦到就没了', () => {
  const dot: StrokeItem = { type: 'stroke', id: 'dot', pen: 'fountain', color: '#000000', size: 4, points: [50, 50, 0.5] }
  assert.deepEqual(geo.eraseFromStroke(dot, 52, 50, 3), [])
  assert.deepEqual(geo.eraseFromStroke(dot, 80, 50, 3), [dot])
})

test('矩阵：反过来的变换', () => {
  const m = geo.multiply(geo.rotateAround(30, 10, 20), geo.scaleAround(1.5, 3, 4))
  const inv = geo.invert(m)!
  const [x, y] = geo.apply(m, 123, -45)
  const [bx, by] = geo.apply(inv, x, y)
  assert.ok(near(bx, 123, 1e-9) && near(by, -45, 1e-9))
  assert.equal(geo.invert([0, 0, 0, 0, 1, 1]), null)
})
