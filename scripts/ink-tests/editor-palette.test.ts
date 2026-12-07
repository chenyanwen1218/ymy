/*
 * 编辑器的配色（ink/editor/palette.ts）：颜色写法、对比度、深浅纸换版本、HSL 和 #rrggbb 互换、最近调的颜色。
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const p: typeof import('../../docs/.vitepress/theme/ink/editor/palette.ts') = await import(
  new URL('../../docs/.vitepress/theme/ink/editor/palette.ts', import.meta.url).href
)

const HEX = /^#[0-9a-f]{6}$/

test('所有颜色都是小写的 #rrggbb', () => {
  const all = [
    ...p.PEN_VIVID.flatMap((s) => [s.deep, s.bright]),
    ...p.PEN_PASTEL.map((s) => s.color),
    ...p.HIGHLIGHT_COLORS.map((s) => s.color),
    ...p.TAPE_COLORS.map((s) => s.color),
    ...p.PAPER_COLORS.map((s) => s.color),
    ...p.LIGHT_PAPERS,
    ...p.DARK_PAPERS
  ]
  for (const c of all) assert.match(c, HEX, c)
})

test('每排 8 个：鲜艳、柔和、荧光笔、胶带；鲜艳那排第一个是墨黑（深色纸上是月白）', () => {
  assert.equal(p.PEN_VIVID.length, 8)
  assert.equal(p.PEN_PASTEL.length, 8)
  assert.equal(p.HIGHLIGHT_COLORS.length, 8)
  assert.equal(p.TAPE_COLORS.length, 8)
  assert.equal(p.INK_BLACK, '#2b2140')
  assert.equal(p.INK_WHITE, '#fbf6f1')
  for (const list of [p.ALL_PEN_COLORS, p.HIGHLIGHT_COLORS.map((s) => s.color), p.TAPE_COLORS.map((s) => s.color), p.PAPER_COLORS.map((s) => s.color)])
    assert.equal(new Set(list).size, list.length, '一组里不能有重复的颜色')
})

test('对比度：鲜艳那排浅色版在所有浅色纸上 ≥ 3:1，亮的版本在所有深色纸上 ≥ 4.5:1', () => {
  for (const s of p.PEN_VIVID) {
    assert.ok(p.minContrast(s.deep, p.LIGHT_PAPERS) >= 3, `${s.name} ${s.deep} 在浅色纸上 ${p.minContrast(s.deep, p.LIGHT_PAPERS).toFixed(2)}`)
    assert.ok(p.minContrast(s.bright, p.DARK_PAPERS) >= 4.5, `${s.name} ${s.bright} 在深色纸上 ${p.minContrast(s.bright, p.DARK_PAPERS).toFixed(2)}`)
  }
  // 柔和色是给深色纸和涂色用的：在深色纸上都看得清
  for (const s of p.PEN_PASTEL) assert.ok(p.minContrast(s.color, p.DARK_PAPERS) >= 3, s.name)
})

test('对比度的算法和 WCAG 一样', () => {
  assert.equal(p.contrastRatio('#000000', '#ffffff').toFixed(1), '21.0')
  assert.equal(p.contrastRatio('#ffffff', '#ffffff'), 1)
  assert.equal(p.contrastRatio('#777777', '#ffffff').toFixed(2), '4.48')
})

test('纸的颜色：浅色在前、深色在后，深色纸都算深色', () => {
  const dark = p.PAPER_COLORS.filter((s) => p.relativeLuminance(s.color) < 0.2).map((s) => s.color)
  assert.deepEqual(dark, ['#2a2330', '#1f2740', '#2f1f2a'])
  for (const c of ['#ffffff', '#fbf5e6', '#fdf0f4', '#eefaf3', '#eef6ff', '#fff9e0', '#f5f0ff', '#1f2740', '#2f1f2a'])
    assert.ok(p.PAPER_COLORS.some((s) => s.color === c), c)
})

test('深浅纸换版本：鲜艳那排 deep ↔ bright，别的颜色不动', () => {
  const [lightRow] = p.penRows(false)
  const [darkRow, pastel] = p.penRows(true)
  assert.deepEqual(lightRow.map((s) => s.color), p.PEN_VIVID.map((s) => s.deep))
  assert.deepEqual(darkRow.map((s) => s.color), p.PEN_VIVID.map((s) => s.bright))
  assert.equal(darkRow[0].name, '月白')
  assert.equal(pastel, p.PEN_PASTEL)
  for (const s of p.PEN_VIVID) {
    assert.equal(p.adaptToPaper(s.deep, true), s.bright)
    assert.equal(p.adaptToPaper(s.bright, false), s.deep)
    assert.equal(p.adaptToPaper(s.deep, false), s.deep)
    assert.equal(p.adaptToPaper(s.bright, true), s.bright)
  }
  assert.equal(p.adaptToPaper(p.INK_BLACK.toUpperCase(), true), p.INK_WHITE)
  // 柔和色、自己调的、以前版本的颜色原样
  for (const c of ['#ffbfd6', '#123456', '#e0508a', '#2e9873']) {
    assert.equal(p.adaptToPaper(c, true), c)
    assert.equal(p.adaptToPaper(c, false), c)
  }
})

test('HSL ↔ #rrggbb', () => {
  assert.equal(p.hslToHex(0, 1, 0.5), '#ff0000')
  assert.equal(p.hslToHex(120, 1, 0.5), '#00ff00')
  assert.equal(p.hslToHex(240, 1, 0.5), '#0000ff')
  assert.equal(p.hslToHex(360, 1, 0.5), '#ff0000')
  assert.equal(p.hslToHex(-120, 1, 0.5), '#0000ff')
  assert.equal(p.hslToHex(0, 0, 1), '#ffffff')
  assert.equal(p.hslToHex(200, 0.5, 0), '#000000')
  assert.deepEqual(p.hexToHsl('#808080'), { h: 0, s: 0, l: 128 / 255 })
  // 来回转一圈颜色不变
  for (const c of [...p.ALL_PEN_COLORS, ...p.HIGHLIGHT_COLORS.map((s) => s.color), '#000000', '#ffffff', '#ee90b1', '#0a1b2c']) {
    const { h, s, l } = p.hexToHsl(c)
    assert.equal(p.hslToHex(h, s, l), c, c)
  }
})

test('输入的颜色：#abc、大写、不带 # 都认，坏的不认', () => {
  assert.equal(p.normalizeHex('#ABC'), '#aabbcc')
  assert.equal(p.normalizeHex(' ee90b1 '), '#ee90b1')
  assert.equal(p.normalizeHex('#EE90B1'), '#ee90b1')
  for (const bad of ['', '#12', '#12345', 'red', '#ggg000', '#1234567']) assert.equal(p.normalizeHex(bad), null, bad)
  assert.ok(p.isHexColor('#a1B2c3'))
  assert.ok(!p.isHexColor('#a1b2c'))
  assert.ok(!p.isHexColor(12))
})

test('最近调的颜色：新的在前，去重，最多 8 个；读坏的存档不出错', () => {
  let list: string[] = []
  for (let i = 0; i < 10; i++) list = p.pushRecent(list, `#00000${i}`)
  assert.equal(list.length, 8)
  assert.equal(list[0], '#000009')
  list = p.pushRecent(list, '#000005')
  assert.equal(list[0], '#000005')
  assert.equal(list.filter((c) => c === '#000005').length, 1)
  assert.deepEqual(p.pushRecent(['#111111'], 'oops'), ['#111111'])
  assert.deepEqual(p.cleanRecent(['#AABBCC', 'bad', 3, '#aabbcc', '#123', '#445566']), ['#aabbcc', '#445566'])
  assert.deepEqual(p.cleanRecent(null), [])
  assert.deepEqual(p.cleanRecent('x'), [])
})
