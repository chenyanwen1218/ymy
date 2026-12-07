/*
 * 访客看的页面上能点的区域：百分比位置、触屏上撑大能点的地方（不盖住旁边那块的中心）、点中哪一块。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

const links: typeof import('../../docs/.vitepress/theme/ink/viewer/links.ts') = await import(
  new URL('../../docs/.vitepress/theme/ink/viewer/links.ts', import.meta.url).href
)

const W = 1000
const H = 1400

const center = (b: { x: number; y: number; width: number; height: number }) => [b.x + b.width / 2, b.y + b.height / 2]
const inside = (b: { x: number; y: number; width: number; height: number }, [px, py]: number[]) =>
  px >= b.x && px <= b.x + b.width && py >= b.y && py <= b.y + b.height

test('percentBox：按页面大小算百分比', () => {
  assert.deepEqual(links.percentBox({ x: 100, y: 140, width: 250, height: 70 }, W, H), {
    left: '10%',
    top: '10%',
    width: '25%',
    height: '5%'
  })
  assert.equal(links.percentBox({ x: 1, y: 0, width: 3, height: 1 }, 3, 1).left, '33.333%')
})

test('expandHitBoxes：够大的不动，太小的撑到 min', () => {
  const big = { x: 100, y: 100, width: 200, height: 200 }
  const small = { x: 500, y: 500, width: 10, height: 20 }
  const [a, b] = links.expandHitBoxes([big, small], 44, W, H)
  assert.deepEqual(a, big)
  assert.equal(b.width, 44)
  assert.equal(b.height, 44)
  // 还是以原来的中心为中心
  assert.deepEqual(center(b), center(small))
})

test('expandHitBoxes：一排挨着的小页签，撑大以后不盖住旁边那块的中心', () => {
  // 右边一列竖着的页签，每个 20 高，之间空 4
  const tabs = Array.from({ length: 6 }, (_, i) => ({ x: 960, y: 100 + i * 24, width: 30, height: 20 }))
  const out = links.expandHitBoxes(tabs, 44, W, H)
  out.forEach((b, i) => {
    // 不比原来小，原来的整块还在里面
    assert.ok(b.x <= tabs[i].x && b.y <= tabs[i].y)
    assert.ok(b.x + b.width >= tabs[i].x + tabs[i].width && b.y + b.height >= tabs[i].y + tabs[i].height)
    tabs.forEach((o, j) => {
      if (j !== i) assert.ok(!inside(b, center(o)), `第 ${i} 块盖住了第 ${j} 块的中心`)
    })
  })
  // 横着能撑开（旁边没有别的），撑到 44 宽，但不出页面
  for (const b of out) assert.ok(b.x + b.width <= W + 1e-9)
})

test('expandHitBoxes：不撑出页面', () => {
  const [b] = links.expandHitBoxes([{ x: 0, y: 0, width: 10, height: 10 }], 44, W, H)
  assert.equal(b.x, 0)
  assert.equal(b.y, 0)
  assert.ok(b.width >= 10 && b.width <= 44)
})

test('hitBoxIndex：后面的优先', () => {
  const boxes = [
    { x: 0, y: 0, width: 100, height: 100 },
    { x: 50, y: 50, width: 100, height: 100 }
  ]
  assert.equal(links.hitBoxIndex(boxes, 10, 10), 0)
  assert.equal(links.hitBoxIndex(boxes, 60, 60), 1)
  assert.equal(links.hitBoxIndex(boxes, 500, 500), -1)
})

test('linkLabel、safeLinkUrl', () => {
  assert.equal(links.linkLabel({}), '打开链接')
  assert.equal(links.linkLabel({ label: '  ' }), '打开链接')
  assert.equal(links.linkLabel({ label: '一月' }), '一月')
  assert.equal(links.safeLinkUrl('https://a.b'), 'https://a.b')
  assert.equal(links.safeLinkUrl('javascript:void(0)'), undefined)
  assert.equal(links.safeLinkUrl(42), undefined)
})
