/*
 * 写成 SVG：约定（没有脚本、没有外部引用、胶带的结构）、分层、文字排版、文件大小。
 * canvas 和 SVG 画出来一样不一样，要在浏览器里比像素，这里只检查 SVG 本身。
 * 运行：node --test scripts/ink-tests/render.test.ts
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { InkDoc, InkItem } from '../../docs/.vitepress/theme/ink/types.ts'
import { denseDoc, handStroke, rng, sampleDoc } from './_fixtures.ts'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const mod = (name: string) => new URL(`${name}.ts`, CORE).href
const render: typeof import('../../docs/.vitepress/theme/ink/core/render.ts') = await import(mod('render'))

/** SVG 里所有的标签名和属性名 */
function tagsAndAttrs(svg: string) {
  const tags = new Set<string>()
  const attrs = new Set<string>()
  for (const m of svg.matchAll(/<([a-zA-Z]+)([^>]*)>/g)) {
    tags.add(m[1])
    for (const a of m[2].matchAll(/([a-zA-Z:-]+)=/g)) attrs.add(a[1])
  }
  return { tags, attrs }
}

test('SVG 约定：只有这些标签，没有脚本、事件、id、url() 和外部地址', () => {
  const doc = sampleDoc()
  const svg = render.renderSvg(doc, { title: '样例' })
  const { tags, attrs } = tagsAndAttrs(svg)
  assert.deepEqual([...tags].sort(), ['g', 'image', 'path', 'rect', 'svg', 'text', 'title', 'tspan'])
  for (const a of attrs) assert.ok(!/^on/i.test(a) && a !== 'id' && a !== 'style' && !a.includes('xlink'), `不该有属性 ${a}`)
  assert.ok(!svg.includes('url('), '没有 url() 引用')
  const hrefs = [...svg.matchAll(/href="([^"]*)"/g)].map((m) => m[1])
  assert.deepEqual(hrefs, ['/ink/images/test0001.webp', '/ink/images/test0002.webp'], '图片地址原样写')
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1000 1414" width="1000" height="1414"/)
  assert.ok(svg.includes('<title>样例</title>'))
  assert.ok(!render.renderSvg(doc).includes('<title>'), '没给标题就不写')
})

test('胶带：都在最后一个 <g class="ink-tapes"> 里，每条一个 <g class="ink-tape" data-id>', () => {
  const svg = render.renderSvg(sampleDoc())
  const at = svg.indexOf('<g class="ink-tapes">')
  assert.ok(at > svg.indexOf('<g class="ink-content">'))
  assert.ok(svg.endsWith('</g></g></svg>'), '胶带组在最后')
  const tapes = [...svg.slice(at).matchAll(/<g class="ink-tape" data-id="([^"]+)">/g)].map((m) => m[1])
  assert.deepEqual(tapes, ['tp1', 'tp2', 'tp3', 'tp4', 'tp5'])
  assert.ok(!svg.slice(0, at).includes('ink-tape"'), '内容里没有胶带')
  // 花纹：条纹、格子是填色的路径，圆点是圆头的线
  const group = (id: string) => svg.slice(svg.indexOf(`data-id="${id}"`), svg.indexOf('</g>', svg.indexOf(`data-id="${id}"`)))
  assert.equal((group('tp1').match(/<path/g) ?? []).length, 2, '条纹')
  assert.equal((group('tp2').match(/<path/g) ?? []).length, 2, '格子')
  assert.ok(group('tp3').includes('stroke-linecap="round"'), '圆点')
  assert.equal((group('tp5').match(/<path/g) ?? []).length, 1, '纯色')
  assert.ok(group('tp4').includes('fill="#000"'), '很浅的胶带上花纹用淡淡的黑')
  // 没有胶带就没有这个组
  const noTape = { ...sampleDoc(), items: sampleDoc().items.filter((it) => it.type !== 'tape') }
  assert.ok(!render.renderSvg(noTape).includes('ink-tapes'))
})

test('分层：图片 → 荧光笔 → 文字 → 笔迹和形状', () => {
  const svg = render.renderSvg(sampleDoc())
  const img = svg.indexOf('<image')
  const hl = svg.indexOf('fill-opacity="0.35"')
  const txt = svg.indexOf('<text')
  const ink = svg.indexOf('fill="#2b2140"><path')
  const shape = svg.indexOf('stroke-linejoin="round"')
  assert.ok(img > 0 && img < hl && hl < txt && txt < ink && ink < shape, [img, hl, txt, ink, shape].join(' '))
})

test('不放心的内容：颜色里的引号、文字里的标签、外面的图片地址都进不了 SVG', () => {
  const doc: InkDoc = {
    version: 1,
    width: 1000,
    height: 1000,
    paper: { kind: 'blank', color: '#fff" onload="alert(1)' },
    items: [
      { type: 'stroke', id: 's', pen: 'ball', color: 'red" onclick="x', size: 4, points: [10, 10, 0.5, 50, 50, 0.5] },
      { type: 'text', id: 't', x: 0, y: 0, width: 500, text: '<script>alert(1)</script> & "引号"', color: '#000000', fontSize: 20 },
      { type: 'image', id: 'i', src: 'https://evil.example/x.png', x: 0, y: 0, width: 10, height: 10 },
      { type: 'image', id: 'j', src: 'javascript:alert(1)', x: 0, y: 0, width: 10, height: 10 },
      { type: 'shape', id: 'r', shape: 'rect', color: 'url(#x)', fill: 'url(https://evil.example/)', size: 2, points: [0, 0, 10, 0, 10, 10, 0, 10] },
      { type: 'tape', id: 'a"><script>', x1: 0, y1: 0, x2: 100, y2: 0, width: 20, color: '#ffffff' }
    ]
  }
  const svg = render.renderSvg(doc)
  assert.ok(!/onload|onclick|<script|javascript:|evil\.example|url\(/i.test(svg), svg)
  assert.ok(svg.includes('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;引号&quot;'))
  assert.ok(svg.includes('data-id="a&quot;&gt;&lt;script&gt;"'))
  assert.equal((svg.match(/<image/g) ?? []).length, 0, '外面的图片换成灰框')
})

test('笔迹按颜色分组，连着的同色笔迹只写一次颜色', () => {
  const rand = rng(1)
  const items: InkItem[] = []
  for (let i = 0; i < 6; i++) items.push(handStroke(rand, 100 + i * 30, 100, 0.2, 40, { id: `a${i}`, color: i < 4 ? '#111111' : '#c04a68' }))
  const svg = render.renderSvg({ version: 1, width: 1000, height: 1000, paper: { kind: 'blank', color: '#ffffff' }, items })
  assert.equal((svg.match(/fill="#111111"/g) ?? []).length, 1)
  assert.equal((svg.match(/fill="#c04a68"/g) ?? []).length, 1)
  assert.equal((svg.match(/<path d=/g) ?? []).length, 6)
})

test('文字框：按宽度换行，每行一个 tspan，基线按行高往下排', () => {
  const it = { type: 'text' as const, id: 't', x: 100, y: 200, width: 200, text: '一二三四五六七八九十一二三四五\n\nabc', color: '#000000', fontSize: 20 }
  const layout = render.layoutText(it)
  assert.deepEqual(
    layout.lines.map((l) => l.text),
    ['一二三四五六七八九十', '一二三四五', '', 'abc']
  )
  const lh = 20 * render.TEXT_LINE_HEIGHT
  assert.ok(Math.abs(layout.lines[0].y - (200 + (lh - 20) / 2 + 20 * render.TEXT_BASELINE)) < 1e-9)
  assert.ok(Math.abs(layout.lines[3].y - layout.lines[0].y - 3 * lh) < 1e-9)
  assert.equal(layout.height, 4 * lh)
  const svg = render.renderSvg({ version: 1, width: 1000, height: 1000, paper: { kind: 'blank', color: '#ffffff' }, items: [it] })
  assert.equal((svg.match(/<tspan/g) ?? []).length, 3, '空行不写')
  assert.ok(svg.includes('xml:space="preserve"'))
})

test('纸：横线从第 3 条开始，方格铺满，点阵是圆点；深色的纸线是浅色的', () => {
  const lined = render.renderSvg({ version: 1, width: 1000, height: 1414, paper: { kind: 'lined', color: '#fbf6ea' }, items: [] })
  assert.ok(lined.includes('d="M0 120h1000M0 160h1000'))
  assert.ok(lined.includes('rgba(70, 90, 120, 0.18)'))
  const dark = render.renderSvg({ version: 1, width: 1000, height: 1414, paper: { kind: 'dotted', color: '#22252b' }, items: [] })
  assert.ok(dark.includes('fill="#22252b"'))
  assert.ok(dark.includes('rgba(255, 255, 255, 0.3)') && dark.includes('stroke-linecap="round"'))
  // 1000 × 1414：横着 24 个点，竖着 35 个点
  assert.equal((dark.match(/h0/g) ?? []).length, 24 * 35)
  assert.ok(render.isDarkColor('#22252b') && !render.isDarkColor('#fbf6ea') && !render.isDarkColor('#ffffff'))
})

test('形状：椭圆用两段弧，箭头有头，矩形是封闭的', () => {
  const e = render.shapePathData({ type: 'shape', id: 'e', shape: 'ellipse', color: '#000000', size: 2, points: [500, 500, 100, 40, 30] })
  assert.equal((e.match(/A/g) ?? []).length, 2)
  const a = render.shapePathData({ type: 'shape', id: 'a', shape: 'arrow', color: '#000000', size: 3, points: [100, 100, 400, 100] })
  assert.equal((a.match(/M/g) ?? []).length, 2, '线身和箭头')
  const head = render.arrowHead({ points: [100, 100, 400, 100], size: 3 })
  assert.ok(head[0] < 400 && head[2] < 400 && (head[1] - 100) * (head[3] - 100) < 0, '两个翼尖在箭头后面，一边一个')
  const short = render.arrowHead({ points: [100, 100, 120, 100], size: 3 })
  assert.ok(400 - 120 > 0 && Math.hypot(short[0] - 120, short[1] - 100) <= 20 * 0.45 + 1e-9, '短箭头的头不比身子长')
  const r = render.shapePathData({ type: 'shape', id: 'r', shape: 'rect', color: '#000000', size: 2, points: [0, 0, 10, 0, 10, 10, 0, 10] })
  assert.equal(r, 'M0 0l10 0 0 10-10 0z')
})

test('大小：写满的一页 1500 笔远小于 1.5 MB，长笔画也不超', () => {
  const dense = render.renderSvg(denseDoc(1500))
  // 长一些的笔画（英文连笔、画图）：每笔 40 ~ 120 个单位，240Hz 的点距
  const rand = rng(11)
  const items: InkItem[] = []
  for (let i = 0; i < 1500; i++) items.push(handStroke(rand, 40 + rand() * 900, 60 + rand() * 1300, rand() * 6.28, 40 + rand() * 80, { id: `l${i}`, step: 1.5 }))
  const long = render.renderSvg({ version: 1, width: 1000, height: 1414, paper: { kind: 'grid', color: '#ffffff' }, items })
  console.log(`  1500 笔短笔画：${(dense.length / 1024).toFixed(0)} KB；1500 笔长笔画：${(long.length / 1024).toFixed(0)} KB`)
  assert.ok(dense.length < 600 * 1024)
  assert.ok(long.length < 1.5 * 1024 * 1024)
})

test('canvas 上的图层顺序和 SVG 一样（sortByLayer）', () => {
  const doc = sampleDoc()
  const order = render.sortByLayer(doc.items).map((it) => render.layerOf(it))
  for (let i = 1; i < order.length; i++) assert.ok(order[i] >= order[i - 1])
})

test('康奈尔纸：SVG 里有标签和版式，深色纸用金色，浅色纸用粉色；竖版、横版、宽屏都不超出页面', () => {
  for (const [w, h] of [[1000, 1414], [1414, 1000], [1600, 900]]) {
    const dark = render.renderSvg({ version: 1, width: w, height: h, paper: { kind: 'cornell', color: '#22252b' }, items: [] })
    const light = render.renderSvg({ version: 1, width: w, height: h, paper: { kind: 'cornell', color: '#ffffff' }, items: [] })
    for (const svg of [dark, light]) {
      for (const label of ['关键词 Keywords', '笔记 Notes', '复习记录', '总结 Summary', '日期 Date']) assert.ok(svg.includes(`>${label}</text>`), `${w}×${h} 缺 ${label}`)
      assert.ok(!/url\(|<style|<script/i.test(svg))
      // 所有数字坐标都在页面里（文字右对齐的 x 也是页面里的点）
      for (const m of svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)) {
        assert.ok(+m[1] > 0 && +m[1] < w && +m[2] > 0 && +m[2] < h, `${w}×${h} 文字出了页面：${m[0]}`)
      }
    }
    assert.ok(dark.includes('#deba69'), '深色纸用金色')
    assert.ok(light.includes('#a8446a'), '浅色纸用粉色')
    assert.ok(Buffer.byteLength(dark) < 40_000, `空白康奈尔纸的 SVG 太大：${Buffer.byteLength(dark)}`)
  }
})

test('康奈尔纸：存成文件再读出来还是康奈尔', async () => {
  const doc: typeof import('../../docs/.vitepress/theme/ink/core/doc.ts') = await import(new URL('../../docs/.vitepress/theme/ink/core/doc.ts', import.meta.url).href)
  const d = doc.createDoc('a4-portrait', { kind: 'cornell', color: '#fdf0f4' })
  assert.equal(doc.normalizeDoc(JSON.parse(JSON.stringify(d))).paper.kind, 'cornell')
})
