/*
 * 背景图（导入的 PDF 页面）和页面上能点的区域：读文件时的检查，以及背景图不会跑进发布的 SVG。
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const doc: typeof import('../../docs/.vitepress/theme/ink/core/doc.ts') = await import(new URL('doc.ts', CORE).href)
const render: typeof import('../../docs/.vitepress/theme/ink/core/render.ts') = await import(new URL('render.ts', CORE).href)

function base() {
  return JSON.parse(JSON.stringify(doc.createPageDoc(1000, 1430, { kind: 'blank', color: '#2a2330', image: 'local:ab12-cd34' })))
}

test('createPageDoc：任意大小，限制在上下限里', () => {
  const d = doc.createPageDoc(1000, 1430)
  assert.deepEqual([d.width, d.height], [1000, 1430])
  assert.equal(doc.createPageDoc(5, 5).width, doc.INK_LIMITS.pageMin)
  assert.equal(doc.createPageDoc(99999, 99999).height, doc.INK_LIMITS.pageMax)
})

test('背景图：只认 local:<名字>，别的写法（网址、路径、脚本）一律去掉', () => {
  assert.equal(doc.normalizeDoc(base()).paper.image, 'local:ab12-cd34')
  for (const bad of ['https://evil.example/a.png', '/ink/images/a.webp', 'javascript:alert(1)', 'local:', 'local:A B', 'local:' + 'a'.repeat(65), 5, null]) {
    const raw = base()
    raw.paper.image = bad
    assert.equal(doc.normalizeDoc(raw).paper.image, undefined, `应该去掉：${String(bad)}`)
  }
})

test('页面上能点的区域：跳页写页的 id，网址只认 http(s)；坏的去掉', () => {
  const raw = base()
  raw.links = [
    { x: 900, y: 10, width: 80, height: 40, page: 'k3j9x2ab' },
    { x: 10, y: 10, width: 80, height: 40, url: 'https://example.com/a?b=1' },
    { x: 10, y: 10, width: 80, height: 40, url: 'javascript:alert(1)' },
    { x: 10, y: 10, width: 80, height: 40, url: 'https://a.com/"onclick=x' },
    { x: 10, y: 10, width: 80, height: 40, page: 'bad id!' },
    { x: 10, y: 10, width: 0, height: 40, page: 'k3j9x2ab' },
    { x: NaN, y: 10, width: 80, height: 40, page: 'k3j9x2ab' },
    { x: 10, y: 10, width: 80, height: 40 },
    'not an object'
  ]
  const out = doc.normalizeDoc(raw)
  assert.deepEqual(out.links, [
    { x: 900, y: 10, width: 80, height: 40, page: 'k3j9x2ab' },
    { x: 10, y: 10, width: 80, height: 40, url: 'https://example.com/a?b=1' }
  ])
  // 没有能点的区域时不留 links 字段
  assert.equal('links' in doc.normalizeDoc(base()), false)
})

test('能点的区域最多 300 块', () => {
  const raw = base()
  raw.links = Array.from({ length: 500 }, (_, i) => ({ x: i, y: 0, width: 10, height: 10, page: 'k3j9x2ab' }))
  assert.equal(doc.normalizeDoc(raw).links!.length, doc.INK_LIMITS.links)
})

test('发布的 SVG 里没有背景图，也没有 local: 这样的引用', () => {
  const d = doc.normalizeDoc(base())
  d.items.push({ type: 'stroke', id: 's1', pen: 'ball', color: '#f4e6c8', size: 4, points: [100, 100, 0.5, 200, 120, 0.5, 300, 100, 0.5] })
  d.links = [{ x: 900, y: 10, width: 80, height: 40, page: 'k3j9x2ab' }]
  const svg = render.renderSvg(d)
  assert.ok(!svg.includes('local:'), 'SVG 里不该出现背景图的地址')
  assert.ok(!svg.includes('<image'), '没有图片')
  assert.ok(!svg.includes('k3j9x2ab'), '能点的区域不写进 SVG')
  assert.ok(svg.includes('#2a2330'), '纸还是那个颜色')
})
