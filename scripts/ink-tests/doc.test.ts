/*
 * 检查从仓库读出来的手写 JSON（normalizeDoc）：正常的数据一点不丢，坏的、太大的、危险的去掉。
 * 运行：node --test scripts/ink-tests/doc.test.ts
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { denseDoc, sampleDoc } from './_fixtures.ts'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const mod = (name: string) => new URL(`${name}.ts`, CORE).href
const doc: typeof import('../../docs/.vitepress/theme/ink/core/doc.ts') = await import(mod('doc'))

const base = () => ({ version: 1, width: 1000, height: 1414, paper: { kind: 'grid', color: '#ffffff' }, items: [] as unknown[] })

test('正常的数据原样保留（存成 JSON 再读回来一模一样）', () => {
  for (const d of [sampleDoc(), sampleDoc({ kind: 'dotted', color: '#22252b' }), denseDoc(800)]) {
    const raw = JSON.parse(JSON.stringify(d))
    assert.deepEqual(doc.normalizeDoc(raw), raw)
  }
})

test('整个文件不对就报错（中文）', () => {
  for (const bad of [null, 'x', [], { version: 2, width: 1000, height: 1000 }, { version: 1, width: 50, height: 1000 }, { version: 1, width: 1000, height: 1e6 }, JSON.parse('{"version":1,"width":1e999,"height":1000}')]) {
    assert.throws(() => doc.normalizeDoc(bad), /不是能打开的手写文件/)
  }
})

test('不正常的数字：无穷大、字符串、太远的坐标都不要', () => {
  const raw = base()
  raw.items.push(
    JSON.parse('{"type":"stroke","id":"inf","pen":"ball","color":"#000000","size":4,"points":[1,2,0.5,1e999,2,0.5]}'),
    { type: 'stroke', id: 'str', pen: 'ball', color: '#000000', size: 4, points: [1, '2', 0.5] },
    { type: 'stroke', id: 'far', pen: 'ball', color: '#000000', size: 4, points: [1, 2, 0.5, 1e7, 2, 0.5] },
    { type: 'stroke', id: 'len', pen: 'ball', color: '#000000', size: 4, points: [1, 2, 0.5, 3] },
    { type: 'stroke', id: 'neg', pen: 'ball', color: '#000000', size: -1, points: [1, 2, 0.5] },
    { type: 'image', id: 'nan', src: '/ink/images/a.webp', x: 0, y: 0, width: JSON.parse('1e999'), height: 10 },
    { type: 'tape', id: 'tp', x1: 0, y1: 0, x2: 10, y2: '0', width: 10, color: '#ffffff' },
    { type: 'stroke', id: 'ok', pen: 'ball', color: '#000000', size: 4, points: [1, 2, 0.5] }
  )
  assert.deepEqual(
    doc.normalizeDoc(raw).items.map((it) => it.id),
    ['ok']
  )
})

test('值超出范围：压力截到 0 ~ 1，粗细截到上限', () => {
  const raw = base()
  raw.items.push({ type: 'stroke', id: 's', pen: 'fountain', color: '#000000', size: 9999, points: [1, 2, 1.7, 3, 4, -0.2] })
  const s = doc.normalizeDoc(raw).items[0] as { size: number; points: number[] }
  assert.equal(s.size, 400)
  assert.deepEqual(s.points, [1, 2, 1, 3, 4, 0])
})

test('形状的点数要对得上', () => {
  const raw = base()
  const shape = (id: string, shape: string, points: number[]) => ({ type: 'shape', id, shape, color: '#000000', size: 2, points })
  raw.items.push(
    shape('l', 'line', [0, 0, 1, 1]),
    shape('l5', 'line', [0, 0, 1, 1, 2]),
    shape('e4', 'ellipse', [0, 0, 5, 5]),
    shape('e5', 'ellipse', [0, 0, 5, 5, 30]),
    shape('r', 'rect', [0, 0, 1, 0, 1, 1, 0, 1]),
    shape('r6', 'rect', [0, 0, 1, 0, 1, 1]),
    shape('t', 'triangle', [0, 0, 1, 0, 1, 1]),
    shape('p', 'polygon', [0, 0, 1, 0, 1, 1, 0, 1, -1, 0]),
    shape('p2', 'polygon', [0, 0, 1, 0]),
    shape('x', 'star', [0, 0, 1, 0, 1, 1])
  )
  assert.deepEqual(
    doc.normalizeDoc(raw).items.map((it) => it.id),
    ['l', 'e4', 'e5', 'r', 't', 'p']
  )
})

test('图片地址只能是 /ink/images/名字.webp 这种', () => {
  const ok = ['/ink/images/k3j9x2ab.webp', '/ink/images/a.jpg', '/ink/images/A_b-1.jpeg', '/ink/images/x.png']
  const bad = ['/ink/images/../../secret.webp', '//evil.example/a.webp', 'https://evil.example/a.webp', 'javascript:alert(1)', '/ink/images/a.svg', '/ink/images/a.webp?x', '/ink/images/sub/a.webp', '/ink/images/.webp', 'data:image/png;base64,AAAA']
  for (const src of ok) assert.ok(doc.isInkImageSrc(src), src)
  for (const src of bad) assert.ok(!doc.isInkImageSrc(src), src)
  const raw = base()
  for (const src of [...ok, ...bad]) raw.items.push({ type: 'image', src, x: 0, y: 0, width: 10, height: 10 })
  assert.equal(doc.normalizeDoc(raw).items.length, ok.length)
})

test('名字：缺了、重复了、带怪字符的换成新名字，东西不丢', () => {
  const raw = base()
  const s = (id?: unknown) => ({ type: 'stroke', id, pen: 'ball', color: '#000000', size: 4, points: [1, 2, 0.5] })
  raw.items.push(s('same'), s('same'), s(undefined), s('a"b'), s(42))
  const ids = doc.normalizeDoc(raw).items.map((it) => it.id)
  assert.equal(ids.length, 5)
  assert.equal(ids[0], 'same')
  assert.equal(new Set(ids).size, 5, '名字都不一样')
  for (const id of ids.slice(1)) assert.match(id, /^[a-z][a-z0-9]{7}$/)
})

test('不认识的字段去掉，认识的留下', () => {
  const raw = base()
  raw.items.push(
    { type: 'text', id: 't', x: 1, y: 2, width: 100, text: 'hi\u0000\u0007 there\n第二行\t!', color: '#000000', fontSize: 20, onclick: 'x', __proto__x: 1 },
    { type: 'tape', id: 'tp', x1: 0, y1: 0, x2: 10, y2: 0, width: 10, color: '#ffffff', pattern: 'zigzag', secret: 1 },
    { type: 'image', id: 'im', src: '/ink/images/a.webp', x: 0, y: 0, width: 10, height: 10, rotation: 370, href: 'https://evil.example' }
  )
  const items = doc.normalizeDoc(raw).items
  assert.deepEqual(items[0], { type: 'text', id: 't', x: 1, y: 2, width: 100, text: 'hi there\n第二行\t!', color: '#000000', fontSize: 20 })
  assert.deepEqual(items[1], { type: 'tape', id: 'tp', x1: 0, y1: 0, x2: 10, y2: 0, width: 10, color: '#ffffff' }, '不认识的花纹当纯色')
  assert.deepEqual(items[2], { type: 'image', id: 'im', src: '/ink/images/a.webp', x: 0, y: 0, width: 10, height: 10, rotation: 10 })
})

test('上限：东西太多、一笔点太多、文字太长', () => {
  const raw = base()
  for (let i = 0; i < doc.INK_LIMITS.items + 50; i++) raw.items.push({ type: 'stroke', id: `s${i}`, pen: 'ball', color: '#000000', size: 4, points: [1, 2, 0.5] })
  assert.equal(doc.normalizeDoc(raw).items.length, doc.INK_LIMITS.items)
  const big = base()
  big.items.push({ type: 'stroke', id: 'big', pen: 'ball', color: '#000000', size: 4, points: new Array((doc.INK_LIMITS.strokePoints + 1) * 3).fill(1) })
  big.items.push({ type: 'text', id: 't', x: 1, y: 2, width: 100, text: 'x'.repeat(doc.INK_LIMITS.textLength + 10), color: '#000000', fontSize: 20 })
  const items = doc.normalizeDoc(big).items
  assert.equal(items.length, 1)
  assert.equal((items[0] as { text: string }).text.length, doc.INK_LIMITS.textLength)
})
