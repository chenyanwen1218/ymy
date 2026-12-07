/*
 * 编辑器里手指点能点的区域：点中哪一块、什么算「点一下」、发出去的东西。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

const links: typeof import('../../docs/.vitepress/theme/ink/editor/links.ts') = await import(
  new URL('../../docs/.vitepress/theme/ink/editor/links.ts', import.meta.url).href
)

const tabs = [
  { x: 900, y: 100, width: 60, height: 100, page: 'p1' },
  { x: 900, y: 210, width: 60, height: 100, page: 'p2' },
  // 叠在第一块上面的
  { x: 920, y: 150, width: 40, height: 40, url: 'https://example.com/a' }
]

test('linkIndexAt：点中里面的那块，叠着的后面的算数', () => {
  assert.equal(links.linkIndexAt(tabs, 910, 120), 0)
  assert.equal(links.linkIndexAt(tabs, 930, 160), 2)
  assert.equal(links.linkIndexAt(tabs, 910, 250), 1)
  assert.equal(links.linkIndexAt(tabs, 100, 100), -1)
  assert.equal(links.linkIndexAt(undefined, 1, 1), -1)
  assert.equal(links.linkIndexAt([], 1, 1), -1)
})

test('linkIndexAt：tol 让手指偏一点也能点中，但正好点中的那块优先', () => {
  assert.equal(links.linkIndexAt(tabs, 895, 120), -1)
  assert.equal(links.linkIndexAt(tabs, 895, 120, 6), 0)
  // 两块之间的缝（200 ~ 210）：y=205 离两块都在 tol 里，正好点中的没有，就按后面的
  assert.equal(links.linkIndexAt(tabs, 910, 205, 6), 1)
  // y=199 正好在第一块里，不会被下面那块抢走
  assert.equal(links.linkIndexAt(tabs, 910, 199, 6), 0)
})

test('linkIndexAt：大小不对的区域跳过', () => {
  const bad = [
    { x: 0, y: 0, width: 0, height: 10, page: 'a' },
    { x: 0, y: 0, width: NaN, height: 10, page: 'b' },
    { x: 0, y: 0, width: -5, height: 10, page: 'c' }
  ]
  assert.equal(links.linkIndexAt(bad, 0, 5, 3), -1)
})

test('isTap：挪得不远、时间短才算点一下', () => {
  assert.equal(links.isTap(0, 100), true)
  assert.equal(links.isTap(links.TAP_SLOP, 100), true)
  assert.equal(links.isTap(links.TAP_SLOP + 0.5, 100), false)
  assert.equal(links.isTap(0, links.TAP_MS), false)
  assert.equal(links.isTap(0, 100, true), false)
  assert.equal(links.isTap(Infinity, 10), false)
})

test('linkTarget：page 优先；网址只认 http、https', () => {
  assert.deepEqual(links.linkTarget({ page: 'abc' }), { page: 'abc' })
  assert.deepEqual(links.linkTarget({ page: 'abc', url: 'https://x.y' }), { page: 'abc' })
  assert.deepEqual(links.linkTarget({ url: ' https://x.y/z ' }), { url: 'https://x.y/z' })
  assert.deepEqual(links.linkTarget({ url: 'HTTP://X.Y' }), { url: 'HTTP://X.Y' })
  assert.equal(links.linkTarget({ url: 'javascript:alert(1)' }), null)
  assert.equal(links.linkTarget({ url: 'data:text/html,hi' }), null)
  assert.equal(links.linkTarget({ url: '//evil.com' }), null)
  assert.equal(links.linkTarget({}), null)
  assert.equal(links.linkTarget({ page: '' }), null)
})
