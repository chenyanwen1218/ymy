/*
 * 文字框的字体：名单、读文件时的检查、SVG 里怎么写、字体下载好以后排版缓存失效。
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const table: typeof import('../../docs/.vitepress/theme/ink/core/font-table.ts') = await import(new URL('font-table.ts', CORE).href)
const doc: typeof import('../../docs/.vitepress/theme/ink/core/doc.ts') = await import(new URL('doc.ts', CORE).href)
const render: typeof import('../../docs/.vitepress/theme/ink/core/render.ts') = await import(new URL('render.ts', CORE).href)

function withText(font?: string) {
  const d = doc.createDoc('a4-portrait')
  d.items.push({ type: 'text', id: 't1', x: 100, y: 100, width: 400, text: '闭包 & <b>', color: '#2b2140', fontSize: 40, ...(font ? { font } : {}) } as never)
  return d
}

test('字体名单：6 套，黑体不用下载，别的都有 CSS 字体名', () => {
  assert.deepEqual(table.INK_FONTS.map((f) => f.id), ['sans', 'kai', 'longcang', 'mashan', 'xing', 'kuaile'])
  assert.equal(table.INK_FONTS[0].family, undefined)
  for (const f of table.INK_FONTS.slice(1)) {
    assert.ok(f.family && f.stack.startsWith(`"${f.family}"`), `${f.id} 的字体栈要先用网页字体`)
  }
  assert.equal(table.fontStackOf(undefined), table.INK_SANS)
  assert.equal(table.fontStackOf('不认识'), table.INK_SANS)
  assert.equal(render.INK_FONT, table.INK_SANS)
})

test('读文件：字体只认名单里的，黑体不写，别的写法去掉', () => {
  for (const id of ['kai', 'longcang', 'mashan', 'xing', 'kuaile']) {
    const out = doc.normalizeDoc(JSON.parse(JSON.stringify(withText(id))))
    assert.equal((out.items[0] as { font?: string }).font, id)
  }
  assert.equal('font' in doc.normalizeDoc(JSON.parse(JSON.stringify(withText('sans')))).items[0], false)
  for (const bad of ['Comic Sans', '"; background: url(x)', 5, null, {}]) {
    const d = JSON.parse(JSON.stringify(withText()))
    d.items[0].font = bad
    assert.equal('font' in doc.normalizeDoc(d).items[0], false, `应该去掉：${JSON.stringify(bad)}`)
  }
})

test('SVG：黑体什么都不加，别的字体写字体栈和 data-font，没有不安全的东西', () => {
  const sans = render.renderSvg(withText())
  assert.ok(!sans.includes('data-font'))
  for (const f of table.INK_FONTS.slice(1)) {
    const svg = render.renderSvg(withText(f.id))
    assert.ok(svg.includes(`data-font="${f.id}"`), f.id)
    assert.ok(svg.includes(`font-family="${f.stack.replace(/"/g, '&quot;')}"`), `${f.id} 的字体栈`)
    assert.ok(!/url\(|<style|<script/i.test(svg))
  }
})

test('字体下载好以后（fontEpoch 变了）文字要重新排版', () => {
  const d = withText('mashan')
  const item = d.items[0] as never
  const a = render.layoutText(item)
  assert.equal(render.layoutText(item), a, '没变时用缓存')
  table.bumpFontEpoch()
  assert.notEqual(render.layoutText(item), a, '字体好了要重排')
})

test('不同字体的文字，缓存互不影响', () => {
  const base = { x: 0, y: 0, width: 300, text: '同一段字', fontSize: 40 }
  const a = render.layoutText({ ...base, font: 'kai' } as never)
  const b = render.layoutText({ ...base, font: 'xing' } as never)
  assert.notEqual(a, b)
})
