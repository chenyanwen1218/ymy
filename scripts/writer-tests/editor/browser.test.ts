/*
 * 正文编辑器的浏览器交互测试（无窗口的 Edge + Chrome DevTools Protocol）。用法（仓库根目录）：
 *   node scripts/writer-tests/editor/browser.test.ts
 * 会在 5199 端口起一个只服务测试页的 Vite（已经有就直接用），测完把 Vite 和 Edge 都关掉。
 * 截图放在系统临时文件夹，文件名以 wr-editor- 开头。
 */
import { spawn, type ChildProcess } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { launchEdge, killTree, type Page } from './cdp.ts'

const root = path.resolve(import.meta.dirname, '../../..')
const PORT = Number(process.env.WR_PORT || 5199)
const BASE = `http://127.0.0.1:${PORT}/playground.html`
const shots: string[] = []
const shot = async (page: Page, name: string) => {
  const file = path.join(os.tmpdir(), `wr-editor-${name}.png`)
  await page.screenshot(file)
  shots.push(file)
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let failed = 0
let passed = 0
async function step(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed++
    console.log(`  ✓ ${name}`)
  } catch (err) {
    failed++
    console.log(`  ✗ ${name}\n      ${(err as Error).message.split('\n').join('\n      ')}`)
  }
}
function assert(cond: any, msg: string) {
  if (!cond) throw new Error(msg)
}

async function serverUp() {
  try {
    return (await fetch(BASE)).ok
  } catch {
    return false
  }
}

/* ---------- 页面里用的小工具 ---------- */

const PM = `document.querySelector('.wr-editor .ProseMirror')`
const ED = `${PM}.editor`
const md = (page: Page) => page.eval<string>(`window.__wr.api().getMarkdown()`)
const visible = (sel: string) =>
  `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 0 && r.height > 0 })()`
/** 把光标放到文档末尾的空段落里 */
async function cursorAtEnd(page: Page) {
  await page.eval(`(() => { const e = ${ED}; e.commands.focus('end'); const { $from } = e.state.selection; if ($from.parent.content.size) e.commands.insertContentAt(e.state.doc.content.size, { type: 'paragraph' }); e.commands.focus('end') })()`)
  // focus 命令在下一帧才真正把焦点放进编辑器，等一下再打字
  await sleep(120)
}
/** 元素是否完整地在屏幕里 */
const inViewport = (sel: string) =>
  `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return 'missing'; const r = el.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 ? true : JSON.stringify({ l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight }) })()`

/** 一张 1x1 的 PNG */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const pasteImage = (name: string) =>
  `(() => { const dt = new DataTransfer(); const bytes = Uint8Array.from(atob('${PNG}'), (c) => c.charCodeAt(0)); dt.items.add(new File([bytes], ${JSON.stringify(name)}, { type: 'image/png' })); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); ${PM}.dispatchEvent(ev); return ev.defaultPrevented })()`

async function desktop(page: Page) {
  console.log('\n桌面（1280 宽）')
  await page.setViewport(1280, 900)
  await page.goto(`${BASE}?sample=empty`)
  await page.waitFor(`!!${PM} && !!${ED}`, 15000, '编辑器出现')

  await step('空文档显示 placeholder 文字', async () => {
    const text = await page.waitFor(`(() => { const p = ${PM}.querySelector('p.is-editor-empty'); return p && p.getAttribute('data-placeholder') })()`)
    assert(text === '输入「/」插入内容', `placeholder 是 ${text}`)
    const before = await page.eval(`getComputedStyle(${PM}.querySelector('p.is-editor-empty'), '::before').content`)
    assert(String(before).includes('输入'), `::before 没显示：${before}`)
  })

  await page.clickSelector('.wr-editor .ProseMirror')
  await shot(page, '01-empty')

  await step('输入「/」弹出斜杠菜单', async () => {
    await page.type('/')
    await page.waitFor(visible('.wr-slash'), 3000, '菜单出现')
    const labels = await page.eval<string[]>(`[...document.querySelectorAll('.wr-slash .wr-pop-label')].map((e) => e.textContent)`)
    for (const want of ['正文', '一级标题', '二级标题', '三级标题', '无序列表', '有序列表', '引用', '代码块', '提示', '警告', '危险', '信息', '折叠', '表格', '图片', '分割线', '公式', '行内公式', '摘要分隔'])
      assert(labels.includes(want), `菜单里没有「${want}」：${labels.join('、')}`)
    const hints = await page.eval<string[]>(`[...document.querySelectorAll('.wr-slash .wr-pop-hint')].map((e) => e.textContent)`)
    assert(hints.includes('#') && hints.includes('-') && hints.includes('```'), `快捷写法提示不对：${hints.join(' ')}`)
    const icons = await page.eval<number>(`document.querySelectorAll('.wr-slash .wr-pop-icon svg').length`)
    assert(icons === labels.length, `图标数 ${icons} ≠ 菜单项数 ${labels.length}`)
    assert((await page.eval(inViewport('.wr-slash'))) === true, `菜单超出屏幕：${await page.eval(inViewport('.wr-slash'))}`)
  })
  await shot(page, '02-slash-menu')

  await step('继续打字过滤：bt / biaoti / heading 都能找到标题', async () => {
    for (const q of ['bt', 'biaoti', 'heading']) {
      await page.eval(`(() => { const e = ${ED}; const { from } = e.state.selection; const $f = e.state.selection.$from; e.chain().deleteRange({ from: $f.start(), to: from }).insertContent('/${q}').run() })()`)
      const first = await page.waitFor(
        `(() => { const el = document.querySelector('.wr-slash .wr-pop-item .wr-pop-label'); return el && el.textContent })()`,
        3000,
      )
      assert(String(first).includes('标题'), `输入 ${q} 后第一项是 ${first}`)
    }
  })

  await step('上下键选择、回车插入标题', async () => {
    await page.eval(`(() => { const e = ${ED}; const $f = e.state.selection.$from; e.chain().deleteRange({ from: $f.start(), to: e.state.selection.from }).insertContent('/bt').run() })()`)
    await page.waitFor(`document.querySelectorAll('.wr-slash .wr-pop-item').length >= 3`)
    await page.key('ArrowDown')
    const active = await page.eval(`document.querySelector('.wr-slash .wr-pop-item.is-active .wr-pop-label').textContent`)
    assert(active === '二级标题', `按下键后选中的是 ${active}`)
    await page.key('ArrowUp')
    await page.key('Enter')
    await page.waitFor(`!document.querySelector('.wr-slash')`, 2000, '菜单关掉')
    await page.type('第一章')
    const h = await page.eval(`${PM}.querySelector('h1')?.textContent`)
    assert(h === '第一章', `没有变成一级标题：${await page.eval(`${PM}.innerHTML`)}`)
  })

  await step('Esc 关闭菜单', async () => {
    await page.key('Enter')
    await page.type('/')
    await page.waitFor(visible('.wr-slash'))
    await page.key('Escape')
    await page.waitFor(`!document.querySelector('.wr-slash')`, 2000, '菜单关掉')
    await page.key('Backspace')
  })

  await step('鼠标点菜单项', async () => {
    await page.type('/')
    await page.waitFor(visible('.wr-slash'))
    // 等菜单定好位、列表出来再点（机器忙的时候这两步会晚一点）
    const box = await page.waitFor(
      `(() => { const el = [...document.querySelectorAll('.wr-slash .wr-pop-item')].find((b) => b.textContent.includes('引用')); if (!el) return null; const r = el.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null })()`,
      3000,
      '菜单里出现「引用」',
    )
    await sleep(100)
    await page.click(box.x, box.y)
    await page.waitFor(`!!${PM}.querySelector('blockquote')`, 2000, '变成引用')
    await page.type('一句引用')
    assert(await page.eval(`${PM}.querySelector('blockquote')?.textContent === '一句引用'`), `没有变成引用：${await page.eval(`${PM}.innerHTML.slice(0, 300)`)}`)
    await page.key('Enter')
    await page.key('Enter')
  })

  await step('输入「## 」变成二级标题', async () => {
    await cursorAtEnd(page)
    await page.type('## 小节')
    assert(await page.eval(`[...${PM}.querySelectorAll('h2')].some((h) => h.textContent === '小节')`), '没有变成二级标题')
    await page.key('Enter')
  })

  await step('Markdown 快捷输入：- 、1. 、**粗体**、`代码`、~~删除线~~、$公式$', async () => {
    await page.type('- 列表项')
    assert(await page.eval(`!!${PM}.querySelector('ul li')`), '没有变成无序列表')
    await page.key('Enter')
    await page.key('Enter')
    await page.type('1. 第一')
    assert(await page.eval(`!!${PM}.querySelector('ol li')`), '没有变成有序列表')
    await page.key('Enter')
    await page.key('Enter')
    await page.type('中文**粗体**和`代码`以及~~删掉~~还有$x^2$结束')
    const html = await page.eval<string>(`${PM}.lastElementChild.previousElementSibling ? [...${PM}.querySelectorAll('p')].map((p) => p.innerHTML).join('|') : ''`)
    assert(html.includes('<strong>粗体</strong>'), `粗体没生效：${html}`)
    assert(html.includes('<code>代码</code>'), `行内代码没生效：${html}`)
    assert(html.includes('<s>删掉</s>'), `删除线没生效：${html}`)
    assert(await page.eval(`!!${PM}.querySelector('.wr-math-inline .katex')`), '行内公式没生效')
    const out = await md(page)
    assert(out.includes('中文**粗体**和`代码`以及~~删掉~~还有$x^2$结束'), `Markdown 不对：${out}`)
  })

  await step('``` 回车变成代码块、--- 变成分割线', async () => {
    await page.key('Enter')
    await page.type('```ts')
    await page.key('Enter')
    await page.type('const a = 1')
    const lang = await page.eval(`document.querySelector('.wr-code .wr-code-lang span')?.textContent`)
    assert(lang === 'TypeScript', `代码块语言是 ${lang}`)
    assert(await page.eval(`!!document.querySelector('.wr-code .hljs-keyword')`), '没有语法高亮')
    // 连按三次回车跳出代码块
    await page.key('Enter')
    await page.key('Enter')
    await page.key('Enter')
    await page.type('---')
    assert(await page.eval(`!!${PM}.querySelector('hr')`), '没有变成分割线')
    const out = await md(page)
    assert(out.includes('```ts\nconst a = 1\n```'), `代码块的 Markdown 不对：${out}`)
  })

  await step('输入「> 」变成引用、*斜体*', async () => {
    await cursorAtEnd(page)
    await page.type('> 引用的话')
    assert(await page.eval(`[...${PM}.querySelectorAll('blockquote')].some((b) => b.textContent === '引用的话')`), '没有变成引用')
    await page.key('Enter')
    await page.key('Enter')
    await page.type('这是*斜体*字')
    assert(await page.eval(`[...${PM}.querySelectorAll('em')].some((e) => e.textContent === '斜体')`), '斜体没生效')
    assert((await md(page)).includes('> 引用的话\n\n这是*斜体*字'), `Markdown 不对：${await md(page)}`)
  })

  await step('有内容时，光标所在的空段落显示淡淡的提示', async () => {
    await page.key('Enter')
    const shown = await page.waitFor(
      `(() => { const p = ${PM}.querySelector('p.is-empty'); return p && getComputedStyle(p, '::before').content })()`,
      2000,
    )
    assert(String(shown).includes('输入「/」插入内容'), `提示文字是 ${shown}`)
    await page.key('Backspace')
  })

  await step('代码块：点语言换成别的，原来的 {2} 保留', async () => {
    await cursorAtEnd(page)
    await page.eval(`${ED}.commands.insertContent({ type: 'codeBlock', attrs: { language: 'js', meta: '{2}' }, content: [{ type: 'text', text: 'print(1)' }] })`)
    const sel = `[...document.querySelectorAll('.wr-code')].pop()`
    await page.center(sel)
    assert((await page.eval(`${sel}.querySelector('.wr-code-meta')?.textContent`)) === '{2}', '没有显示 {2}')
    const btn = await page.eval(`(() => { const r = ${sel}.querySelector('.wr-code-lang').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    await page.click(btn.x, btn.y)
    await page.waitFor(visible('.wr-lang-menu'), 2000, '语言菜单出现')
    assert((await page.eval(inViewport('.wr-lang-menu'))) === true, '语言菜单超出屏幕')
    await page.type('py')
    await page.key('Enter')
    await page.waitFor(`${sel}.querySelector('.wr-code-lang span')?.textContent === 'Python'`, 2000, '换成 Python')
    assert((await md(page)).includes('```python{2}\nprint(1)\n```'), `Markdown 不对：${await md(page)}`)
  })

  await step('选中文字出现工具栏，点加粗', async () => {
    await cursorAtEnd(page)
    await page.type('请把这几个字加粗')
    // 用鼠标拖选「这几个字」
    await page.center(`[...${PM}.querySelectorAll('p')].find((p) => p.textContent === '请把这几个字加粗')`)
    const r = await page.eval(`(() => { const p = [...${PM}.querySelectorAll('p')].find((p) => p.textContent === '请把这几个字加粗'); const t = p.firstChild; const range = document.createRange(); range.setStart(t, 2); range.setEnd(t, 6); const rects = range.getClientRects(); const a = rects[0], b = rects[rects.length - 1]; return { x1: a.left + 1, y: a.top + a.height / 2, x2: b.right - 1 } })()`)
    await page.mouse('mouseMoved', r.x1, r.y)
    await page.mouse('mousePressed', r.x1, r.y)
    await page.mouse('mouseMoved', (r.x1 + r.x2) / 2, r.y)
    await page.mouse('mouseMoved', r.x2, r.y)
    await page.mouse('mouseReleased', r.x2, r.y)
    await page.waitFor(visible('.wr-toolbar'), 3000, '工具栏出现')
    const sel = await page.eval(`(() => { const s = ${ED}.state; return s.doc.textBetween(s.selection.from, s.selection.to) })()`)
    assert(sel === '这几个字', `选中的是「${sel}」`)
    await shot(page, '03-toolbar')
    const btn = await page.eval(`(() => { const b = document.querySelector('.wr-toolbar .wr-tb-btn[aria-label^="加粗"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    await page.click(btn.x, btn.y)
    assert(await page.eval(`[...${PM}.querySelectorAll('strong')].some((s) => s.textContent === '这几个字')`), '没有加粗')
    assert((await md(page)).includes('请把**这几个字**加粗'), 'Markdown 里没有加粗')
  })

  await step('工具栏：加链接、改链接、去掉链接', async () => {
    const btn = await page.eval(`(() => { const b = document.querySelector('.wr-toolbar .wr-tb-btn[aria-label="链接"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    await page.click(btn.x, btn.y)
    await page.waitFor(visible('.wr-link-input'), 2000, '链接输入框出现')
    await page.type('example.com')
    await page.key('Enter')
    assert((await md(page)).includes('[**这几个字**](https://example.com)'), `链接没加上：${await md(page)}`)
    // 光标放进链接里：出现链接小卡片
    await page.eval(`(() => { const e = ${ED}; let pos = -1; e.state.doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text === '这几个字') pos = p + 2 }); e.commands.setTextSelection(pos); e.commands.focus() })()`)
    await page.waitFor(visible('.wr-link-card'), 3000, '链接卡片出现')
    assert((await page.eval(`document.querySelector('.wr-link-card-url span').textContent`)) === 'https://example.com', '卡片里的地址不对')
    await shot(page, '04-link-card')
    await page.clickSelector('.wr-link-card .wr-tb-btn[aria-label="修改链接"]')
    await page.waitFor(visible('.wr-link-input'), 3000, '修改链接的输入框出现')
    await page.eval(`(() => { const i = document.querySelector('.wr-link-input'); i.select() })()`)
    await page.type('/posts/hello-world')
    await page.key('Enter')
    assert((await md(page)).includes('](/posts/hello-world)'), `链接没改成：${await md(page)}`)
    await page.eval(`(() => { const e = ${ED}; let pos = -1; e.state.doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text === '这几个字') pos = p + 2 }); e.commands.setTextSelection(pos); e.commands.focus() })()`)
    await page.waitFor(visible('.wr-link-card'), 3000, '链接卡片出现')
    await page.clickSelector('.wr-link-card .wr-tb-btn[aria-label="去掉链接"]')
    assert(!(await md(page)).includes('](/posts/hello-world)'), '链接没去掉')
  })

  await step('工具栏的下拉：把段落转成标题', async () => {
    await page.eval(`(() => { const e = ${ED}; let pos = -1; e.state.doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text === '请把') pos = p }); e.chain().focus().setTextSelection({ from: pos, to: pos + 2 }).run() })()`)
    await page.waitFor(visible('.wr-toolbar'), 3000, '工具栏出现')
    await page.clickSelector('.wr-toolbar .wr-tb-dd > .wr-tb-btn')
    await page.waitFor(visible('.wr-tb-menu'))
    const item = await page.eval(`(() => { const b = [...document.querySelectorAll('.wr-tb-menu .wr-pop-item')].find((x) => x.textContent.includes('三级标题')); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    await page.click(item.x, item.y)
    assert(await page.eval(`[...${PM}.querySelectorAll('h3')].some((h) => h.textContent.startsWith('请把'))`), '没有变成三级标题')
  })

  await step('代码块里选中文字不出现工具栏', async () => {
    await page.eval(`(() => { const e = ${ED}; let pos = -1; e.state.doc.descendants((n, p) => { if (n.type.name === 'codeBlock') pos = p }); e.chain().focus().setTextSelection({ from: pos + 1, to: pos + 6 }).run() })()`)
    await sleep(400)
    assert(!(await page.eval(visible('.wr-toolbar'))), '代码块里出现了工具栏')
  })

  await step('斜杠菜单插入提示块，切换类型、改标题', async () => {
    await cursorAtEnd(page)
    await page.type('/tishi')
    await page.waitFor(`document.querySelector('.wr-slash .wr-pop-item.is-active .wr-pop-label')?.textContent === '提示'`, 3000, '第一项是「提示」')
    await page.key('Enter')
    await page.type('提示里的内容')
    assert(await page.eval(`document.querySelector('.wr-callout.is-tip .wr-callout-body')?.textContent === '提示里的内容'`), '没有插入提示块')
    await page.clickSelector('.wr-callout .wr-callout-icon', true)
    await page.waitFor(visible('.wr-callout-menu'))
    await shot(page, '05-callout-menu')
    const warn = await page.eval(`(() => { const b = [...document.querySelectorAll('.wr-callout-menu .wr-pop-item')].find((x) => x.textContent.includes('警告')); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    await page.click(warn.x, warn.y)
    assert(await page.eval(`!!document.querySelector('.wr-callout.is-warning')`), '类型没换成警告')
    await page.clickSelector('.wr-callout .wr-callout-title', true)
    await page.type('注意事项')
    const out = await md(page)
    assert(out.includes('::: warning 注意事项\n提示里的内容\n:::'), `提示块的 Markdown 不对：${out}`)
  })

  await step('插入表格（3×3 带表头），工具条加行、Tab 跳格', async () => {
    await cursorAtEnd(page)
    await page.type('/biaoge')
    await page.waitFor(`document.querySelector('.wr-slash .wr-pop-item.is-active .wr-pop-label')?.textContent === '表格'`)
    await page.key('Enter')
    const shape = await page.eval(`(() => { const t = ${PM}.querySelector('table'); return t && { rows: t.rows.length, cols: t.rows[0].cells.length, th: t.querySelectorAll('th').length } })()`)
    assert(shape && shape.rows === 3 && shape.cols === 3 && shape.th === 3, `表格形状不对：${JSON.stringify(shape)}`)
    await page.type('甲')
    await page.key('Tab')
    await page.type('乙')
    const cells = await page.eval(`[...${PM}.querySelectorAll('table th')].map((c) => c.textContent)`)
    assert(cells[0] === '甲' && cells[1] === '乙', `Tab 没跳到下一格：${cells}`)
    await page.waitFor(visible('.wr-table-toolbar'), 3000, '表格工具条出现')
    await shot(page, '06-table-toolbar')
    await page.clickSelector('.wr-table-toolbar .wr-tb-btn[aria-label="下方插入行"]')
    assert((await page.eval(`${PM}.querySelector('table').rows.length`)) === 4, '没有加上一行')
    await page.clickSelector('.wr-table-toolbar .wr-tb-btn[aria-label="右侧插入列"]')
    assert((await page.eval(`${PM}.querySelector('table').rows[0].cells.length`)) === 4, '没有加上一列')
    await page.clickSelector('.wr-table-toolbar .wr-tb-btn[aria-label="删除列"]')
    assert((await page.eval(`${PM}.querySelector('table').rows[0].cells.length`)) === 3, '没有删掉一列')
    const out = await md(page)
    // 「删除列」删的是光标所在的那一列（乙），剩下 甲、空、空
    assert(/\| 甲 \| +\| +\|\n\| --- \| --- \| --- \|\n(?:\| +\| +\| +\|\n){3}/.test(out), `表格的 Markdown 不对：${out}`)
  })

  await step('插入独立公式，编辑框实时预览', async () => {
    await cursorAtEnd(page)
    await page.type('/gongshi')
    await page.waitFor(`document.querySelector('.wr-slash .wr-pop-item.is-active .wr-pop-label')?.textContent === '公式'`)
    await page.key('Enter')
    await page.waitFor(visible('.wr-math-pop'), 3000, '公式编辑框出现')
    await page.type('\\frac{a}{b}')
    await page.waitFor(`!!document.querySelector('.wr-math-preview .katex')`, 3000, '预览出现')
    await shot(page, '07-math-popover')
    await page.key('Enter', { ctrl: true })
    await page.waitFor(`!document.querySelector('.wr-math-pop')`, 2000, '编辑框关掉')
    assert(await page.eval(`!!${PM}.querySelector('.wr-math-block .katex-display')`), '公式没显示')
    assert((await md(page)).includes('$$\n\\frac{a}{b}\n$$'), '公式的 Markdown 不对')
    // 点击公式可以再改
    await page.clickSelector('.wr-editor .ProseMirror .wr-math-block', true)
    await page.waitFor(visible('.wr-math-pop'), 3000, '点公式出现编辑框')
    const v = await page.eval(`document.querySelector('.wr-math-input').value`)
    assert(v === '\\frac{a}{b}', `编辑框里的源码是 ${v}`)
    await page.key('Escape')
  })

  await step('插入摘要分隔', async () => {
    await cursorAtEnd(page)
    await page.type('/zyfg')
    await page.waitFor(`document.querySelector('.wr-slash .wr-pop-item.is-active .wr-pop-label')?.textContent === '摘要分隔'`)
    await page.key('Enter')
    assert(await page.eval(`${PM}.querySelector('.wr-more')?.textContent === '摘要到这里'`), '没有插入摘要分隔')
    assert((await md(page)).includes('\n<!-- more -->\n'), 'Markdown 里没有 <!-- more -->')
  })

  await step('粘贴一张图片：先显示占位，调用 upload-image，完成后换成真正的地址', async () => {
    await cursorAtEnd(page)
    const prevented = await page.eval(pasteImage('screenshot.png'))
    assert(prevented, '粘贴事件没被编辑器处理')
    await page.waitFor(`!!${PM}.querySelector('.wr-image.is-uploading .wr-spinner')`, 2000, '占位出现')
    const op = await page.eval(`getComputedStyle(${PM}.querySelector('.wr-image.is-uploading img')).opacity`)
    assert(Number(op) < 1, `占位没有半透明：${op}`)
    assert((await page.eval(`window.__wr.uploads.length`)) === 1, 'upload-image 没被调用')
    assert(!(await md(page)).includes('blob:'), '占位的本地地址写进了 Markdown')
    await shot(page, '08-uploading')
    await page.waitFor(`!${PM}.querySelector('.wr-image.is-uploading')`, 4000, '上传完成')
    const out = await md(page)
    assert(out.includes('![](/img/uploads/test-1.png)'), `Markdown 里没有图片地址：${out}`)
  })

  await step('上传失败：删掉占位并提示', async () => {
    await cursorAtEnd(page)
    await page.eval(pasteImage('fail.png'))
    await page.waitFor(`!!${PM}.querySelector('.wr-image.is-uploading')`, 2000, '占位出现')
    await page.waitFor(`!${PM}.querySelector('.wr-image.is-uploading')`, 4000, '占位删掉')
    const toast = await page.waitFor(`document.querySelector('.wr-toast.is-error')?.textContent`, 2000, '出现错误提示')
    assert(String(toast).includes('上传失败'), `提示是 ${toast}`)
    assert((await page.eval(`${PM}.querySelectorAll('.wr-image').length`)) === 1, '占位没删掉')
  })

  await step('拖一个图片文件进来也会上传', async () => {
    const box = await page.rect('.wr-editor .ProseMirror h1')
    const dropped = await page.eval(`(() => { const dt = new DataTransfer(); const bytes = Uint8Array.from(atob('${PNG}'), (c) => c.charCodeAt(0)); dt.items.add(new File([bytes], 'drag.png', { type: 'image/png' })); const opt = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: ${box!.x + 20}, clientY: ${box!.y + box!.height + 4} }; ${PM}.dispatchEvent(new DragEvent('dragover', opt)); const ev = new DragEvent('drop', opt); ${PM}.dispatchEvent(ev); return ev.defaultPrevented })()`)
    assert(dropped, '拖放没被处理')
    await page.waitFor(`window.__wr.uploads.length === 3`, 2000, 'upload-image 被调用')
    await page.waitFor(`!${PM}.querySelector('.wr-image.is-uploading')`, 4000, '上传完成')
  })

  await step('点击图片说明可以编辑', async () => {
    await page.eval(`(() => { const e = ${ED}; let pos = -1; e.state.doc.descendants((n, p) => { if (pos < 0 && n.type.name === 'image') pos = p }); e.commands.setNodeSelection(pos); e.commands.focus() })()`)
    await page.waitFor(visible('.wr-image.is-selected .wr-image-caption-text'), 2000, '选中图片后出现说明')
    assert(await page.eval(visible('.wr-image.is-selected .wr-image-delete')), '选中后没有删除按钮')
    await page.clickSelector('.wr-image.is-selected .wr-image-caption-text', true)
    await page.waitFor(visible('.wr-image-caption-input'))
    await page.type('一张截图')
    await page.key('Enter')
    assert((await md(page)).includes('![一张截图](/img/uploads/test-'), '图片说明没写进 Markdown')
  })

  await step('鼠标移到块上出现手柄，点手柄弹出菜单，转换成二级标题', async () => {
    await page.center(`[...${PM}.querySelectorAll('p')].find((p) => p.textContent.startsWith('中文'))`)
    const box = await page.eval(`(() => { const p = [...${PM}.querySelectorAll('p')].find((p) => p.textContent.startsWith('中文')); const r = p.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 } })()`)
    await page.mouse('mouseMoved', box.x, box.y)
    await page.waitFor(visible('.wr-handle'), 3000, '手柄出现')
    const h = await page.rect('.wr-handle')
    assert(h && h.x + h.width <= box.x && Math.abs(h.y + h.height / 2 - box.y) < 14, `手柄位置不对：${JSON.stringify(h)} 段落中线 ${box.y}`)
    assert((await page.eval(`document.querySelectorAll('.wr-handle .wr-handle-btn').length`)) === 2, '手柄上应该有「+」和「⋮⋮」')
    await shot(page, '09-handle')
    await page.clickSelector('.wr-handle .wr-handle-btn.is-grip')
    await page.waitFor(visible('.wr-block-menu'), 2000, '手柄菜单出现')
    await shot(page, '10-block-menu')
    const items = await page.eval<string[]>(`[...document.querySelectorAll('.wr-block-menu .wr-pop-label, .wr-block-menu .wr-convert-btn')].map((e) => e.getAttribute('title') || e.textContent)`)
    for (const want of ['正文', '一级标题', '二级标题', '三级标题', '无序列表', '有序列表', '引用', '代码块', '复制', '上移', '下移', '删除'])
      assert(items.includes(want), `手柄菜单里没有「${want}」：${items.join('、')}`)
    assert((await page.eval(inViewport('.wr-block-menu'))) === true, `手柄菜单超出屏幕：${await page.eval(inViewport('.wr-block-menu'))}`)
    const item = await page.eval(`(() => { const b = document.querySelector('.wr-block-menu .wr-convert-btn[title="二级标题"]'); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`)
    await page.click(item.x, item.y)
    assert(await page.eval(`[...${PM}.querySelectorAll('h2')].some((h) => h.textContent.startsWith('中文'))`), '没有转换成二级标题')
  })

  await step('Ctrl+Z 撤销刚才的转换，Ctrl+Shift+Z 重做', async () => {
    await page.key('z', { ctrl: true })
    assert(await page.eval(`[...${PM}.querySelectorAll('p')].some((p) => p.textContent.startsWith('中文'))`), '没有撤销')
    await page.key('z', { ctrl: true, shift: true })
    assert(await page.eval(`[...${PM}.querySelectorAll('h2')].some((h) => h.textContent.startsWith('中文'))`), '没有重做')
  })

  await step('点「+」在下面插入新块并弹出斜杠菜单', async () => {
    await page.center(`${PM}.querySelector('h1')`)
    const box = await page.eval(`(() => { const h = [...${PM}.querySelectorAll('h1')][0]; const r = h.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 } })()`)
    await page.mouse('mouseMoved', box.x + 5, box.y)
    await page.mouse('mouseMoved', box.x, box.y)
    await page.waitFor(visible('.wr-handle'), 3000, '手柄出现')
    await page.clickSelector('.wr-handle .wr-handle-btn:not(.is-grip)')
    await page.waitFor(visible('.wr-slash'), 3000, '斜杠菜单出现')
    const next = await page.eval(`${PM}.querySelector('h1').nextElementSibling.textContent`)
    assert(next === '/', `标题后面不是新段落：${next}`)
    await page.key('Escape')
    await page.key('Backspace')
  })

  await step('拖动手柄可以移动块', async () => {
    await page.send('Input.setInterceptDrags', { enabled: true })
    await page.eval(`window.scrollTo(0, 0)`)
    await sleep(100)
    const first = await page.eval(`${PM}.firstElementChild.textContent`)
    const box = await page.eval(`(() => { const r = ${PM}.firstElementChild.getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 } })()`)
    await page.mouse('mouseMoved', box.x, box.y)
    await page.waitFor(visible('.wr-handle'), 3000, '手柄出现')
    const grip = (await page.rect('.wr-handle .wr-handle-btn.is-grip'))!
    const gx = grip.x + grip.width / 2
    const gy = grip.y + grip.height / 2
    const target = await page.eval(`(() => { const els = ${PM}.children; const r = els[3].getBoundingClientRect(); return { x: r.x + 40, y: r.bottom - 2 } })()`)
    const intercepted = page.once('Input.dragIntercepted', 3000)
    await page.mouse('mouseMoved', gx, gy)
    await page.mouse('mousePressed', gx, gy)
    await page.mouse('mouseMoved', gx + 10, gy + 10)
    await page.mouse('mouseMoved', target.x, target.y)
    const { data } = await intercepted
    await page.send('Input.dispatchDragEvent', { type: 'dragEnter', x: target.x, y: target.y, data })
    await page.send('Input.dispatchDragEvent', { type: 'dragOver', x: target.x, y: target.y, data })
    await page.send('Input.dispatchDragEvent', { type: 'drop', x: target.x, y: target.y, data })
    await page.mouse('mouseReleased', target.x, target.y)
    await page.send('Input.setInterceptDrags', { enabled: false })
    await sleep(200)
    const now = await page.eval(`${PM}.firstElementChild.textContent`)
    assert(now !== first, `第一块没被移走（还是「${first}」）`)
    const moved = await page.eval(`[...${PM}.children].findIndex((el) => el.textContent === ${JSON.stringify(first)})`)
    assert(moved > 0, `没找到被移动的块`)
  })

  await step('提示块里可以写列表和代码', async () => {
    await page.eval(`(() => { const e = ${ED}; let pos = -1; e.state.doc.descendants((n, p) => { if (n.type.name === 'callout') pos = p }); e.commands.setTextSelection(pos + 2); e.commands.focus(); e.commands.selectTextblockEnd() })()`)
    await page.key('Enter')
    await page.type('- 里面的列表')
    await page.key('Enter')
    await page.key('Enter')
    await page.type('```js')
    await page.key('Enter')
    await page.type('x()')
    const out = await md(page)
    assert(/::: warning 注意事项\n提示里的内容\n\n- 里面的列表\n\n```js\nx\(\)\n```\n:::/.test(out), `提示块里的内容不对：${out}`)
  })

  await step('外部改了 v-model 会换成新内容，撤销不会回到旧内容', async () => {
    await page.eval(`window.__wr.body = '# 新文章\\n\\n新的内容\\n'`)
    await page.waitFor(`${PM}.querySelector('h1')?.textContent === '新文章'`, 2000, '换成新内容')
    await page.clickSelector('.wr-editor .ProseMirror p')
    await page.key('z', { ctrl: true })
    assert(await page.eval(`${PM}.querySelector('h1')?.textContent === '新文章'`), '撤销回到了旧内容')
    const before = await page.eval(`window.__wr.updates`)
    await page.type('！')
    await sleep(450)
    assert((await page.eval(`window.__wr.updates`)) === before + 1, '自己输入以后没有发出 update:modelValue')
    assert((await page.eval(`window.__wr.body`)) === '# 新文章\n\n新的内容！\n', `发出的内容不对：${await page.eval(`window.__wr.body`)}`)
  })

  await step('打开一篇真实文章：没改动时不发出更新，原样保存', async () => {
    await page.eval(`window.__wr.load(window.__wr.samples.find((n) => n.includes('hello-world')))`)
    await page.waitFor(`!!${PM}.querySelector('.wr-callout')`, 3000, '文章载入')
    await sleep(500)
    const body = await page.eval(`window.__wr.body`)
    assert((await md(page)) === body, '没改动时 getMarkdown 和原文不一样')
    await page.eval(`window.scrollTo(0, 0)`)
    await shot(page, '11-hello-world-top')
    await page.eval(`document.querySelector('.wr-callout').scrollIntoView({ block: 'center' })`)
    await sleep(300)
    await shot(page, '12-hello-world-blocks')
  })
}

async function mobile(page: Page) {
  console.log('\n手机（375 宽）')
  await page.setViewport(375, 812, true)
  await page.goto(`${BASE}?sample=hello-world`)
  await page.waitFor(`!!${PM} && !!${ED}`, 15000, '编辑器出现')
  await sleep(400)
  await shot(page, '20-mobile-top')

  await step('点一下段落，左边出现块手柄（在屏幕里，至少 32px）', async () => {
    const box = await page.eval(`(() => { const p = ${PM}.querySelector('p'); const r = p.getBoundingClientRect(); return { x: r.x + 40, y: r.y + 12 } })()`)
    await page.tap(box.x, box.y)
    await page.waitFor(visible('.wr-handle'), 3000, '手柄出现')
    const h = (await page.rect('.wr-handle .wr-handle-btn'))!
    assert(h.x >= 0, `手柄超出屏幕左边：${JSON.stringify(h)}`)
    assert(h.width >= 32 && h.height >= 32, `手柄太小：${JSON.stringify(h)}`)
    await shot(page, '21-mobile-handle')
    await page.tap(h.x + h.width / 2, h.y + h.height / 2)
    await page.waitFor(visible('.wr-block-menu'), 3000, '手柄菜单出现')
    assert((await page.eval(inViewport('.wr-block-menu'))) === true, `手柄菜单超出屏幕：${await page.eval(inViewport('.wr-block-menu'))}`)
    const minH = await page.eval(`Math.min(...[...document.querySelectorAll('.wr-block-menu .wr-pop-item')].map((b) => b.getBoundingClientRect().height))`)
    assert(minH >= 36, `菜单项太矮：${minH}`)
    await shot(page, '22-mobile-block-menu')
    await page.key('Escape')
    await page.tap(5, 300)
  })

  await step('斜杠菜单不超出屏幕', async () => {
    await page.eval(`(() => { const e = ${ED}; e.commands.focus('end'); e.commands.insertContent({ type: 'paragraph' }) })()`)
    await page.type('/')
    await page.waitFor(visible('.wr-slash'), 3000, '菜单出现')
    await sleep(200)
    assert((await page.eval(inViewport('.wr-slash'))) === true, `菜单超出屏幕：${await page.eval(inViewport('.wr-slash'))}`)
    await shot(page, '23-mobile-slash')
    await page.key('Escape')
  })

  await step('选中文字的工具栏不超出屏幕', async () => {
    await page.eval(`(() => { const e = ${ED}; let pos = -1; e.state.doc.descendants((n, p) => { if (pos < 0 && n.isText && n.text.startsWith('欢迎')) pos = p }); e.chain().focus().setTextSelection({ from: pos, to: pos + 12 }).run(); document.querySelector('.wr-editor .ProseMirror p').scrollIntoView({ block: 'center' }) })()`)
    await page.waitFor(visible('.wr-toolbar'), 3000, '工具栏出现')
    await sleep(300)
    assert((await page.eval(inViewport('.wr-toolbar'))) === true, `工具栏超出屏幕：${await page.eval(inViewport('.wr-toolbar'))}`)
    await shot(page, '24-mobile-toolbar')
  })
}

async function withoutUpload(page: Page) {
  console.log('\n不传 upload-image')
  await page.setViewport(1280, 900)
  await page.goto(`${BASE}?sample=empty&noUpload`)
  await page.waitFor(`!!${PM} && !!${ED}`, 15000, '编辑器出现')
  await page.clickSelector('.wr-editor .ProseMirror')

  await step('斜杠菜单里没有「图片」，粘贴图片只提示不插入', async () => {
    await page.type('/')
    await page.waitFor(visible('.wr-slash'))
    const labels = await page.eval<string[]>(`[...document.querySelectorAll('.wr-slash .wr-pop-label')].map((e) => e.textContent)`)
    assert(!labels.includes('图片'), '菜单里还有「图片」')
    await page.key('Escape')
    await page.key('Backspace')
    await page.eval(pasteImage('a.png'))
    const toast = await page.waitFor(`document.querySelector('.wr-toast')?.textContent`, 2000, '出现提示')
    assert(String(toast).includes('不能插入图片'), `提示是 ${toast}`)
    assert(!(await page.eval(`!!${PM}.querySelector('.wr-image')`)), '插进了图片')
  })
}

/* ---------- 开始 ---------- */

let vite: ChildProcess | null = null
let edge: ChildProcess | null = null
let page: Page | null = null
try {
  if (!(await serverUp())) {
    vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--config', 'scripts/writer-tests/editor/vite.config.ts', '--port', String(PORT), '--strictPort'], {
      cwd: root,
      stdio: 'ignore',
    })
    for (let i = 0; i < 100 && !(await serverUp()); i++) await sleep(200)
    if (!(await serverUp())) throw new Error('测试页的服务器没有起来')
  }
  const launched = await launchEdge(Number(process.env.WR_CDP_PORT || 9333))
  edge = launched.child
  page = launched.page
  await desktop(page)
  await withoutUpload(page)
  await mobile(page)

  const problems = page.console.filter((c) => (c.type === 'error' || c.type === 'exception' || c.type === 'log-error' || c.type === 'warning') && !c.text.includes('[vite]'))
  if (problems.length) {
    failed++
    console.log(`\n  ✗ 控制台有 ${problems.length} 条报错或警告：`)
    for (const p of problems.slice(0, 20)) console.log(`      [${p.type}] ${p.text.slice(0, 300)}`)
  } else {
    passed++
    console.log('\n  ✓ 控制台没有报错和警告')
  }
} catch (err) {
  failed++
  console.log(`\n测试中断：${(err as Error).stack ?? err}`)
} finally {
  page?.close()
  killTree(edge)
  killTree(vite)
}
console.log(`\n截图：\n${shots.map((s) => '  ' + s).join('\n')}`)
console.log(`\n通过 ${passed} 项，没通过 ${failed} 项`)
process.exit(failed ? 1 : 0)
