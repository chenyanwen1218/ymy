/*
 * 导出 PDF 的写入器：页数、页面大小、链接（跳页、网址，y 倒过来）、中文标题、每次输出一样。
 * 用测试里一个很小的 PDF 读取器检查结构；这台电脑上有 PyMuPDF 的话，再让它读一遍对照。
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const W: typeof import('../../docs/.vitepress/theme/ink/pdf/pdf-writer.ts') = await import(
  new URL('../../docs/.vitepress/theme/ink/pdf/pdf-writer.ts', import.meta.url).href
)

/** 4×3 的小 JPEG（PyMuPDF 生成的） */
const JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARASEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wgARCAADAAQDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAABf/EABQBAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhADEAAAAUj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAEFAn//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/An//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IX//2gAMAwEAAgADAAAAEB//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/EH//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/EH//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/EH//2Q=='
  ),
  (c) => c.charCodeAt(0)
)

type Page = { id: string; doc: { width: number; height: number; links?: { x: number; y: number; width: number; height: number; page?: string; url?: string }[] } }

/** n 页：竖版 A4、横版、导入的 PDF 那种别的比例轮着来；每页一个跳到下一页的链接，第一页再加一个网址和一个找不到的页 */
function fakePages(n: number): Page[] {
  const sizes = [
    [1000, 1414],
    [1414, 1000],
    [1000, 1294]
  ]
  return Array.from({ length: n }, (_, i) => {
    const [width, height] = sizes[i % sizes.length]
    const links: NonNullable<Page['doc']['links']> = [{ x: 100, y: 50, width: 200, height: 40, page: `p${(i + 1) % n}` }]
    if (i === 0) {
      links.push({ x: 0, y: height - 100, width: 300, height: 100, url: 'https://example.com/笔记?a=(1)' })
      links.push({ x: 10, y: 10, width: 10, height: 10, page: 'nope' })
      links.push({ x: 10, y: 10, width: 10, height: 10, url: 'javascript:alert(1)' })
    }
    return { id: `p${i}`, doc: { width, height, links } }
  })
}

async function build(pages: Page[], title?: string, creationDate?: Date): Promise<Uint8Array> {
  const plan = W.planPdfPages(pages)
  const parts = W.writePdf(
    plan.map((p) => ({ ...p, jpeg: JPEG, pixelWidth: 4, pixelHeight: 3 })),
    { title, creationDate }
  )
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())
}

/* ---------- 测试里的小 PDF 读取器：只认这个写入器写出来的样子 ---------- */

const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1')

function readPdf(bytes: Uint8Array) {
  const s = latin(bytes)
  assert.ok(s.startsWith('%PDF-1.4\n'), '开头是 %PDF-1.4')
  assert.ok(s.endsWith('%%EOF\n'), '结尾是 %%EOF')
  const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(s)?.[1])
  assert.equal(s.slice(startxref, startxref + 5), 'xref\n', 'startxref 指着 xref')
  const head = /^xref\n0 (\d+)\n/.exec(s.slice(startxref))!
  const size = Number(head[1])
  const table = s.slice(startxref + head[0].length, startxref + head[0].length + size * 20)
  const objs = new Map<number, string>()
  for (let n = 0; n < size; n++) {
    const line = table.slice(n * 20, n * 20 + 20)
    assert.match(line, /^\d{10} \d{5} [nf]\r\n$/, `xref 第 ${n} 行正好 20 个字节`)
    if (n === 0) continue
    const off = Number(line.slice(0, 10))
    assert.ok(s.startsWith(`${n} 0 obj\n`, off), `对象 ${n} 的位置对`)
    const end = s.indexOf('\nendobj\n', off)
    objs.set(n, s.slice(off + `${n} 0 obj\n`.length, end))
  }
  const trailer = s.slice(s.indexOf('trailer\n', startxref))
  assert.match(trailer, new RegExp(`/Size ${size} `))
  const ref = (body: string, key: string) => Number(new RegExp(`/${key} (\\d+) 0 R`).exec(body)?.[1])
  const root = objs.get(ref(trailer, 'Root'))!
  assert.match(root, /\/Type \/Catalog/)
  const tree = objs.get(ref(root, 'Pages'))!
  const kids = [.../\/Kids \[([^\]]*)\]/.exec(tree)![1].matchAll(/(\d+) 0 R/g)].map((m) => Number(m[1]))
  assert.equal(Number(/\/Count (\d+)/.exec(tree)![1]), kids.length)
  const pages = kids.map((num) => {
    const body = objs.get(num)!
    assert.match(body, /\/Type \/Page /)
    const box = /\/MediaBox \[([^\]]*)\]/.exec(body)![1].split(' ').map(Number)
    // 图片：长度和真的字节数对得上
    const img = objs.get(Number(/\/Im0 (\d+) 0 R/.exec(body)![1]))!
    const len = Number(/\/Length (\d+)/.exec(img)![1])
    const data = img.slice(img.indexOf('stream\n') + 7, img.lastIndexOf('\nendstream'))
    assert.equal(data.length, len, '图片的 /Length 对')
    assert.equal(data, latin(JPEG), '图片原样放进去了')
    const content = objs.get(ref(body, 'Contents'))!
    const stream = content.slice(content.indexOf('stream\n') + 7, content.lastIndexOf('\nendstream'))
    assert.equal(stream.length, Number(/\/Length (\d+)/.exec(content)![1]))
    const annots = [.../\/Annots \[([^\]]*)\]/.exec(body)?.[1].matchAll(/(\d+) 0 R/g) ?? []].map((m) => objs.get(Number(m[1]))!)
    const links = annots.map((a) => {
      assert.match(a, /\/Subtype \/Link/)
      assert.match(a, /\/Border \[0 0 0\]/)
      const rect = /\/Rect \[([^\]]*)\]/.exec(a)![1].split(' ').map(Number)
      const dest = /\/Dest \[(\d+) 0 R \/Fit\]/.exec(a)
      const uri = /\/URI (\(.*\)) >>/.exec(a)
      return { rect, page: dest ? kids.indexOf(Number(dest[1])) : undefined, uri: uri?.[1] }
    })
    return { width: box[2], height: box[3], links, stream }
  })
  const info = objs.get(ref(trailer, 'Info'))!
  return { pages, info, size }
}

function hexTitle(info: string): string | undefined {
  const hex = /\/Title <FEFF([0-9A-F]*)>/.exec(info)?.[1]
  if (hex === undefined) return undefined
  let out = ''
  for (let i = 0; i < hex.length; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16))
  return out
}

const close = (a: number, b: number, eps = 0.011) => Math.abs(a - b) <= eps

for (const n of [1, 3, 40]) {
  test(`写 ${n} 页：结构对，页面大小按每页的比例`, async () => {
    const pages = fakePages(n)
    const pdf = readPdf(await build(pages, '我的笔记本'))
    assert.equal(pdf.pages.length, n)
    pdf.pages.forEach((p, i) => {
      const { width, height } = pages[i].doc
      assert.equal(p.width, 595.28)
      assert.ok(close(p.height, (595.28 * height) / width), `第 ${i + 1} 页高 ${p.height}`)
      assert.equal(p.stream, `q 595.28 0 0 ${p.height} 0 0 cm /Im0 Do Q`)
    })
  })
}

test('链接：跳页的落在对的页、对的位置（y 倒过来）；找不到的页和不是 http 的网址丢掉', async () => {
  const pages = fakePages(3)
  const pdf = readPdf(await build(pages))
  const s = 0.59528
  // 第 1 页（1000×1414）：(100, 50) 起 200×40 → PDF 里 [59.53, H-90*s, 178.58, H-50*s]
  const H = 1414 * s
  const p1 = pdf.pages[0].links
  assert.equal(p1.length, 2, '找不到的页、javascript: 网址都丢掉了')
  assert.equal(p1[0].page, 1)
  const want = [100 * s, H - 90 * s, 300 * s, H - 50 * s]
  p1[0].rect.forEach((v, k) => assert.ok(close(v, want[k]), `rect[${k}] ${v} ≈ ${want[k]}`))
  // 网址：在页面最下面，y 从 0 开始；中文转成 %xx，括号转义
  assert.equal(p1[1].uri, '(https://example.com/%E7%AC%94%E8%AE%B0?a=\\(1\\))')
  assert.ok(close(p1[1].rect[1], 0) && close(p1[1].rect[3], 100 * s))
  // 最后一页跳回第一页
  assert.equal(pdf.pages[2].links[0].page, 0)
})

test('链接超出页面的部分裁掉，没有面积的不要', () => {
  assert.deepEqual(W.toPdfRect({ x: -50, y: -50, width: 100, height: 100 }, { width: 1000, height: 1000 }, 1000), [0, 950, 50, 1000])
  assert.equal(W.toPdfRect({ x: 2000, y: 0, width: 100, height: 100 }, { width: 1000, height: 1000 }), null)
  assert.equal(W.toPdfRect({ x: 10, y: 10, width: NaN, height: 100 }, { width: 1000, height: 1000 }), null)
})

test('中文标题（还有表情）原样留下', async () => {
  const title = '手写笔记本：第一册 🌸 (测试)'
  const pdf = readPdf(await build(fakePages(1), title))
  assert.equal(hexTitle(pdf.info), title)
  assert.doesNotMatch(pdf.info, /CreationDate/, '不传日期就不写')
})

test('同样的内容每次输出一模一样；传了日期才写日期', async () => {
  const a = await build(fakePages(5), '笔记')
  const b = await build(fakePages(5), '笔记')
  assert.deepEqual(a, b)
  const c = readPdf(await build(fakePages(1), '笔记', new Date(2026, 11, 7, 9, 5, 3)))
  assert.match(c.info, /\/CreationDate \(D:20261207090503(Z|[+-]\d\d'\d\d')\)/)
})

test('字符串转义：反斜杠、括号、看不见的字符', () => {
  assert.equal(W.pdfAsciiString('a\\b(c)\n'), '(a\\\\b\\(c\\)\\012)')
  assert.equal(W.pdfNum(1.005), '1')
  assert.equal(W.pdfNum(841.8898), '841.89')
  assert.equal(W.pdfNum(-0.001), '0')
  assert.equal(W.pdfNum(1e-7), '0')
  assert.equal(W.safePdfUrl('ftp://x'), null)
  assert.equal(W.safePdfUrl('not a url'), null)
})

test('没有页面时报错', () => {
  assert.throws(() => W.writePdf([]), /没有页面/)
})

/* ---------- PyMuPDF 对照（这台电脑上有才跑） ---------- */

const PYMUPDF = path.join(process.env.LOCALAPPDATA ?? '', 'Temp', 'pdf-in', 'lib')
const hasPython = (() => {
  if (!fs.existsSync(path.join(PYMUPDF, 'pymupdf'))) return false
  try {
    execFileSync('python', ['-I', '-c', 'print(1)'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})()

test('PyMuPDF 读出来：页数、页面大小、链接、标题都对', { skip: hasPython ? false : '这台电脑上没有 PyMuPDF' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-pdf-'))
  try {
    const pages = fakePages(40)
    const file = path.join(dir, 'out.pdf')
    fs.writeFileSync(file, await build(pages, '中文标题 ✓'))
    const py = [
      'import sys, json',
      `sys.path.insert(0, ${JSON.stringify(PYMUPDF)})`,
      'import pymupdf',
      'pymupdf.TOOLS.mupdf_display_errors(False)',
      'd = pymupdf.open(sys.argv[1])',
      'out = {"repaired": d.is_repaired, "title": d.metadata.get("title"), "warn": pymupdf.TOOLS.mupdf_warnings(), "pages": []}',
      'for p in d:',
      '    out["pages"].append({"w": p.rect.width, "h": p.rect.height, "images": len(p.get_images()), "links": [{"kind": l["kind"], "page": l.get("page"), "uri": l.get("uri"), "rect": list(l["from"])} for l in p.get_links()]})',
      'print(json.dumps(out))'
    ].join('\n')
    const got = JSON.parse(execFileSync('python', ['-I', '-c', py, file], { encoding: 'utf8' }))
    assert.equal(got.repaired, false, '不用修就能打开')
    assert.equal(got.warn, '', 'MuPDF 没有警告')
    assert.equal(got.title, '中文标题 ✓')
    assert.equal(got.pages.length, 40)
    got.pages.forEach((p: { w: number; h: number; images: number; links: { kind: number; page?: number; uri?: string; rect: number[] }[] }, i: number) => {
      const { width, height } = pages[i].doc
      assert.ok(close(p.w, 595.28, 0.01) && close(p.h, (595.28 * height) / width, 0.02), `第 ${i + 1} 页大小 ${p.w}×${p.h}`)
      assert.equal(p.images, 1)
      // kind 1 = 跳到本文件的某页，2 = 网址
      assert.equal(p.links[0].kind, 1)
      assert.equal(p.links[0].page, (i + 1) % 40)
      // PyMuPDF 的坐标是左上角为原点，正好换回页面单位
      const s = 595.28 / width
      ;[100 * s, 50 * s, 300 * s, 90 * s].forEach((v, k) => assert.ok(close(p.links[0].rect[k], v, 0.02), `第 ${i + 1} 页链接 rect[${k}]`))
    })
    assert.equal(got.pages[0].links.length, 2)
    assert.equal(got.pages[0].links[1].kind, 2)
    assert.equal(got.pages[0].links[1].uri, 'https://example.com/%E7%AC%94%E8%AE%B0?a=(1)')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
