/*
 * 笔记本里导入、导出 PDF 的数据测试：导入的页签换成页 id、背景图同一张只存一次、YAML 里的 links 读写，
 * 以及发布用的文件（exportInk 默认的导出）里没有背景图。
 * 运行：node --test "scripts/notebook-tests/*.test.ts"
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const NB = new URL('../../docs/.vitepress/theme/components/notebooks/', import.meta.url)
const INK = new URL('../../docs/.vitepress/theme/ink/', import.meta.url)

const plan: typeof import('../../docs/.vitepress/theme/components/notebooks/owner/importPages.ts') = await import(new URL('owner/importPages.ts', NB).href)
const nbMod: typeof import('../../docs/.vitepress/theme/components/notebooks/notebook.ts') = await import(new URL('notebook.ts', NB).href)
const yamlMod: typeof import('../../docs/.vitepress/theme/components/notebooks/notebookYaml.ts') = await import(new URL('notebookYaml.ts', NB).href)
const pagesMod: typeof import('../../docs/.vitepress/theme/components/notebooks/pages.ts') = await import(new URL('pages.ts', NB).href)
const exportMod: typeof import('../../docs/.vitepress/theme/ink/core/export.ts') = await import(new URL('core/export.ts', INK).href)
const docMod: typeof import('../../docs/.vitepress/theme/ink/core/doc.ts') = await import(new URL('core/doc.ts', INK).href)

type Imported = import('../../docs/.vitepress/theme/ink/pdf/import.ts').ImportedPdfPage

/** 假的一页 PDF：4 页的页签栏，每页都能跳到另外几页，第 2、3 页内容一样（同一张背景） */
function fakePage(index: number, key: string, extra: Imported['links'] = []): Imported {
  return {
    index,
    width: 1000,
    height: 1294.1,
    background: new Blob([new Uint8Array(10)], { type: 'image/webp' }),
    backgroundExt: 'webp',
    backgroundKey: key,
    backgroundWidth: 1400,
    backgroundHeight: 1812,
    color: '#f7f1e3',
    links: [
      ...[0, 1, 2, 3].map((to) => ({ x: 940, y: 100 + to * 120, width: 50, height: 100, toIndex: to })),
      ...extra
    ]
  }
}

function idMaker(ids: string[]) {
  let i = 0
  return () => ids[i++]
}

test('导入：页签换成新页的 id，网址留着，指到 PDF 外面的丢掉', () => {
  const pdf = [
    fakePage(0, 'aaa111', [
      { x: 10, y: 10, width: 100, height: 30, url: 'https://example.com/a' },
      { x: 10, y: 50, width: 100, height: 30, toIndex: 9 },
      { x: 10, y: 90, width: 100, height: 30, url: 'javascript:alert(1)' }
    ]),
    fakePage(1, 'bbb222'),
    fakePage(2, 'bbb222'),
    fakePage(3, 'ccc333')
  ]
  // 第一个 id 和已有的页重复了，换下一个
  const out = plan.planImport('nb', pdf, { after: 'old1', seqStart: 5, taken: ['old1', 'dup0'], now: 1, newId: idMaker(['dup0', 'p0', 'p1', 'p2', 'p3']) })
  assert.deepEqual(out.drafts.map((d) => d.pageId), ['p0', 'p1', 'p2', 'p3'])
  assert.deepEqual(out.drafts.map((d) => d.after), ['old1', 'p0', 'p1', 'p2'])
  assert.deepEqual(out.drafts.map((d) => d.seq), [5, 6, 7, 8])
  assert.ok(out.drafts.every((d) => d.isNew && d.key === `nb/${d.pageId}` && d.base === ''))
  const first = JSON.parse(out.drafts[0].json)
  assert.deepEqual(first.paper, { kind: 'blank', color: '#f7f1e3', image: 'local:aaa111' })
  assert.equal(first.width, 1000)
  assert.equal(first.height, 1294)
  assert.deepEqual(first.links.slice(0, 4).map((l: { page: string }) => l.page), ['p0', 'p1', 'p2', 'p3'])
  // 网址留着；指到第 10 页（PDF 只有 4 页）和 javascript: 的丢掉
  assert.deepEqual(first.links.slice(4), [{ x: 10, y: 10, width: 100, height: 30, url: 'https://example.com/a' }])
  assert.equal(first.links.length, 5)
  // 草稿是能打开的手写页
  assert.doesNotThrow(() => docMod.normalizeDoc(first))
})

test('导入：内容相同的页共用一张背景图，只存一次', () => {
  const pdf = [fakePage(0, 'k1'), fakePage(1, 'k2'), fakePage(2, 'k2'), fakePage(3, 'k1'), fakePage(4, 'k3')]
  const out = plan.planImport('nb', pdf, { after: '', seqStart: 0, taken: [] })
  assert.equal(out.drafts.length, 5)
  assert.deepEqual(out.backgrounds.map((b) => b.key), ['k1', 'k2', 'k3'])
  assert.deepEqual(out.drafts.map((d) => JSON.parse(d.json).paper.image), ['local:k1', 'local:k2', 'local:k2', 'local:k1', 'local:k3'])
  // id 都不一样，排进笔记本以后顺序和 PDF 一样
  assert.equal(new Set(out.drafts.map((d) => d.pageId)).size, 5)
  const info = out.drafts.map((d) => ({ slug: 'nb', pageId: d.pageId, isNew: true, after: d.after, seq: d.seq, width: 1000, height: 1294, preview: '', empty: true, updatedAt: 1 }))
  const merged = pagesMod.mergePages([], info)
  assert.deepEqual(merged.map((p) => p.id), out.drafts.map((d) => d.pageId))
})

test('导入前的检查：太大、不是 PDF', () => {
  assert.match(plan.pdfFileProblem({ name: 'a.pdf', size: 61 * 1024 * 1024, type: 'application/pdf' }), /太大/)
  assert.match(plan.pdfFileProblem({ name: 'a.png', size: 10, type: 'image/png' }), /不是 PDF/)
  assert.equal(plan.pdfFileProblem({ name: 'a.pdf', size: 10, type: 'application/pdf' }), '')
  // iPad 的「文件」App 有时不给类型
  assert.equal(plan.pdfFileProblem({ name: 'Planner.PDF', size: 10, type: '' }), '')
  assert.equal(plan.pdfFileName('  康奈尔/笔记: 第1本?  '), '康奈尔 笔记 第1本.pdf')
  assert.equal(plan.pdfFileName('...'), '手写笔记.pdf')
})

test('YAML：页的 links、background 写进去再读出来一样，一块一行', () => {
  const nb = nbMod.normalizeNotebook({ title: 'PDF', created: '2026-12-07', pages: [] }, 'pdf-nb')
  const page = (id: string, extra: object) => ({
    id,
    width: 1000,
    height: 1294,
    json: `/ink/notebooks/pdf-nb/${id}.json`,
    svg: `/ink/notebooks/pdf-nb/${id}.svg`,
    preview: `/ink/notebooks/pdf-nb/${id}.webp`,
    thumb: `/ink/notebooks/pdf-nb/${id}-thumb.webp`,
    updated: '2026-12-07 12:00:00',
    ...extra
  })
  nb.pages = [
    page('p0', {
      background: 'local:aaa111',
      links: [
        { x: 940, y: 100, width: 50, height: 100, page: 'p1' },
        { x: 10.25, y: 10, width: 100, height: 30, url: 'https://example.com/a?b=1&c=2' }
      ]
    }),
    page('p1', {})
  ]
  // 发布时写进去的都是 cleanPageLinks 整理过的（数字留 1 位小数）
  nb.pages[0].links = nbMod.cleanPageLinks(nb.pages[0].links, 1000, 1294)
  const text = yamlMod.notebookToYaml(nb)
  assert.match(text, /background: local:aaa111/)
  assert.match(text, /- \{ x: 940, y: 100, width: 50, height: 100, page: p1 \}/)
  assert.match(text, /# .*links 页上能点的区域/)
  const back = yamlMod.parseNotebookYaml(text, 'pdf-nb')
  assert.equal(back.pages[0].background, 'local:aaa111')
  assert.deepEqual(back.pages[0].links, [
    { x: 940, y: 100, width: 50, height: 100, page: 'p1' },
    { x: 10.3, y: 10, width: 100, height: 30, url: 'https://example.com/a?b=1&c=2' }
  ])
  assert.equal(back.pages[1].links, undefined)
  assert.equal(back.pages[1].background, undefined)
  assert.equal(yamlMod.notebookToYaml(back), text)
})

test('YAML：不合格的 links、background 去掉，多的截掉', () => {
  const many = Array.from({ length: 400 }, (_, i) => ({ x: i, y: 0, width: 5, height: 5, page: 'p1' }))
  const nb = nbMod.normalizeNotebook(
    {
      pages: [
        {
          id: 'p0',
          width: 1000,
          height: 1000,
          svg: '/ink/notebooks/t/p0.svg',
          background: 'https://evil.com/x.png',
          links: [
            { x: 0, y: 0, width: 10, height: 10, url: 'javascript:alert(1)' },
            { x: 0, y: 0, width: -1, height: 10, page: 'p1' },
            { x: 'a', y: 0, width: 10, height: 10, page: 'p1' },
            { x: 0, y: 0, width: 10, height: 10, page: 'Bad-Id' },
            { x: 0, y: 0, width: 10, height: 10, page: 'p1', url: 'https://a.com' },
            'nonsense'
          ]
        },
        { id: 'p1', width: 1000, height: 1000, svg: '/ink/notebooks/t/p1.svg', links: many, background: 'local:ok-1' },
        { id: 'p2', width: 1000, height: 1000, svg: '/ink/notebooks/t/p2.svg', links: 'nope' }
      ]
    },
    't'
  )
  assert.equal(nb.pages[0].background, undefined)
  assert.deepEqual(nb.pages[0].links, [{ x: 0, y: 0, width: 10, height: 10, page: 'p1' }])
  assert.equal(nb.pages[1].links?.length, 300)
  assert.equal(nb.pages[1].background, 'local:ok-1')
  assert.equal(nb.pages[2].links, undefined)
})

/** 假画布：记下所有画图的调用（drawImage 就是把图画上去了） */
function installRecordingCanvas() {
  const calls: { name: string; args: unknown[] }[] = []
  const g = globalThis as any
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, prop) {
      if (prop in target) return target[prop as string]
      if (prop === 'createPattern' || prop === 'createLinearGradient') return () => ({ addColorStop() {}, setTransform() {} })
      if (prop === 'measureText') return () => ({ width: 10 })
      return (...args: unknown[]) => calls.push({ name: String(prop), args })
    },
    set(target, prop, v) {
      target[prop as string] = v
      return true
    }
  })
  g.OffscreenCanvas = class {
    width: number
    height: number
    constructor(w: number, h: number) {
      this.width = w
      this.height = h
    }
    getContext() {
      return ctx
    }
    async convertToBlob({ type }: { type: string }) {
      return new Blob([new Uint8Array(100)], { type })
    }
  }
  g.createImageBitmap = async () => ({ width: 1400, height: 1812, close() {} })
  const hadPath = 'Path2D' in g
  if (!hadPath) g.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} bezierCurveTo() {} closePath() {} arc() {} ellipse() {} rect() {} addPath() {} }
  return { calls, uninstall: () => (delete g.OffscreenCanvas, delete g.createImageBitmap, hadPath || delete g.Path2D) }
}

test('发布的文件里没有背景图：JSON 只有名字，SVG、位图、缩略图只有纸的颜色', async () => {
  const canvas = installRecordingCanvas()
  try {
    const page = plan.planImport('nb', [fakePage(0, 'secretbg')], { after: '', seqStart: 0, taken: [] }).drafts[0]
    const doc = docMod.normalizeDoc(JSON.parse(page.json))
    doc.items.push({ type: 'stroke', id: 's1', pen: 'ball', color: '#222222', size: 3, points: [100, 100, 0.5, 200, 200, 0.5, 300, 220, 0.5] })
    const asked: string[] = []
    const resolveImage = async (src: string) => {
      asked.push(src)
      return new Blob([new Uint8Array(10)], { type: 'image/webp' })
    }
    const out = await exportMod.exportInk(doc, { resolveImage, title: '测试' })
    // JSON 里可以有背景图的名字（博主自己的设备靠它找图），没有图本身
    assert.equal(JSON.parse(out.json).paper.image, 'local:secretbg')
    // 背景图一次都没去取过，也没画到位图上
    assert.deepEqual(asked, [])
    assert.equal(canvas.calls.filter((c) => c.name === 'drawImage').length, 0)
    // SVG 里没有背景图的名字，也没有任何图片
    assert.ok(!out.svg.includes('secretbg'))
    assert.ok(!out.svg.includes('local:'))
    assert.ok(!/<image\b/.test(out.svg))
    // 纸是 PDF 页面的主色
    assert.ok(out.svg.toLowerCase().includes('#f7f1e3'))
    assert.ok(out.preview.blob.size > 0 && out.thumb.blob.size > 0)
  } finally {
    canvas.uninstall()
  }
})
