/*
 * 手写核心的冒烟测试：新建一页、加几样东西、写成 SVG、检查 JSON。
 * 运行：node --test "scripts/ink-tests/*.test.ts"
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const mod = (name: string) => new URL(`${name}.ts`, CORE).href

const doc: typeof import('../../docs/.vitepress/theme/ink/core/doc.ts') = await import(mod('doc'))
const render: typeof import('../../docs/.vitepress/theme/ink/core/render.ts') = await import(mod('render'))
const geo: typeof import('../../docs/.vitepress/theme/ink/core/geometry.ts') = await import(mod('geometry'))

function sample() {
  const d = doc.createDoc('a4-portrait', { kind: 'lined' })
  d.items.push(
    { type: 'stroke', id: 's1', pen: 'fountain', color: '#2b2140', size: 4, points: [100, 100, 0.5, 140, 120, 0.7, 200, 130, 0.4] },
    { type: 'stroke', id: 'h1', pen: 'highlighter', color: '#ffe066', size: 24, points: [90, 200, 0.5, 400, 200, 0.5] },
    { type: 'shape', id: 'r1', shape: 'rect', color: '#c04a68', size: 3, points: [300, 300, 500, 300, 500, 400, 300, 400] },
    { type: 'shape', id: 'a1', shape: 'arrow', color: '#2b2140', size: 3, points: [100, 500, 300, 520] },
    { type: 'shape', id: 'e1', shape: 'ellipse', color: '#2b2140', size: 3, points: [600, 600, 80, 40, 15] },
    { type: 'text', id: 't1', x: 100, y: 700, width: 300, text: '闭包 <b>会</b> 记住外面的变量 & 环境', color: '#2b2140', fontSize: 28 },
    { type: 'image', id: 'i1', src: '/ink/images/abc12345.webp', x: 500, y: 800, width: 300, height: 200 },
    { type: 'tape', id: 'tp1', x1: 100, y1: 900, x2: 400, y2: 900, width: 40, color: '#f3a6bd', pattern: 'stripes' }
  )
  return d
}

test('新建的一页大小和纸都对', () => {
  const d = doc.createDoc('a4-landscape')
  assert.equal(d.width, 1414)
  assert.equal(d.height, 1000)
  assert.equal(d.items.length, 0)
  assert.ok(doc.isEmptyDoc(d))
})

test('名字是 8 位，字母开头', () => {
  for (let i = 0; i < 50; i++) assert.match(doc.randomInkId(), /^[a-z][a-z0-9]{7}$/)
})

test('SVG：分层、转义、胶带在最上面', () => {
  const svg = render.renderSvg(sample(), { title: '测试 & 页' })
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1000 1414"/)
  assert.ok(svg.includes('<title>测试 &amp; 页</title>'))
  assert.ok(svg.includes('&lt;b&gt;会&lt;/b&gt;'), '文字里的尖括号要转义')
  assert.ok(!svg.includes('<b>'), '不能有没转义的标签')
  assert.ok(svg.includes('href="/ink/images/abc12345.webp"'))
  const tapes = svg.indexOf('class="ink-tapes"')
  assert.ok(tapes > svg.indexOf('class="ink-content"'), '胶带在内容后面（上面）')
  assert.ok(svg.includes('data-id="tp1"'))
  // 荧光笔在图片之后、普通笔迹之前
  const hl = svg.indexOf('fill-opacity="0.35"')
  assert.ok(hl > svg.indexOf('<image') && hl < svg.indexOf('fill="#2b2140"'))
})

test('从仓库读出来的 JSON 会去掉不认识的东西', () => {
  const raw = JSON.parse(JSON.stringify(sample()))
  raw.items.push({ type: 'stroke', id: 'bad', pen: 'laser', color: '#000000', size: 4, points: [1, 2, 3] })
  raw.items.push({ type: 'image', id: 'evil', src: 'javascript:alert(1)', x: 0, y: 0, width: 1, height: 1 })
  raw.items.push({ type: 'what' })
  const d = doc.normalizeDoc(raw)
  assert.equal(d.items.length, 8)
  assert.throws(() => doc.normalizeDoc({ version: 2 }), /不是能打开的手写文件/)
})

test('套索、点中、移动、局部擦除', () => {
  const d = sample()
  const s1 = d.items[0]
  assert.ok(geo.hitTest(s1, 140, 121, 2))
  assert.ok(!geo.hitTest(s1, 500, 500, 2))
  const ids = geo.itemsInLasso(d.items, [50, 50, 250, 50, 250, 160, 50, 160])
  assert.deepEqual(ids, ['s1'])
  const moved = geo.transformItem(s1, geo.translate(10, 20))
  assert.equal((moved as typeof s1 & { points: number[] }).points[0], 110)
  const parts = geo.eraseFromStroke(s1 as never, 140, 120, 5)
  assert.ok(parts.length <= 2)
})
