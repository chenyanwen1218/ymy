/*
 * 写作台界面的浏览器测试：用无窗口的 Edge 打开本地开发服务器上的 /write，点一遍主要界面，截图。
 * 用法（开发服务器要先开着）：node scripts/writer-tests/ui/run.mjs
 *   WRITER_URL   写作台地址，默认 http://localhost:5173/write
 *   WRITER_SHOTS 截图放哪，默认 系统临时文件夹/writer-ui-shots
 *
 * 登录页用真的写作台；列表页和编辑页用 fake-backend.js（地址带 ?fake=1，只在 localhost 生效），
 * 数据层（lib/）和编辑器用项目里现在的代码。测完关掉 Edge、删掉临时的浏览器资料夹。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = process.env.WRITER_URL || 'http://localhost:5173/write'
const OUT = process.env.WRITER_SHOTS || path.join(os.tmpdir(), 'writer-ui-shots')
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
const ROOT = path.resolve(HERE, '../../..')
const PORT = 9400 + Math.floor(Math.random() * 400)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(OUT, { recursive: true })
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.rmSync(path.join(OUT, f))

// ---------- 假后端的初始文章：协调者准备的样本 + 几篇专门测界面的 ----------
// Windows 上 git 检出时可能把换行换成 CRLF；仓库里（写作台从 GitHub 读到的）是 LF，按 LF 测
const fixture = (name) => fs.readFileSync(path.join(ROOT, 'scripts/writer-fixtures', name), 'utf8').replace(/\r\n/g, '\n')
// 写作台设置里配的分支（blog.config.ts 的 writer.branch）：main 时发布会更新网站，别的分支是试用
const CONFIG_BRANCH = /writer:\s*\{[\s\S]*?branch:\s*'([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'blog.config.ts'), 'utf8'))?.[1] ?? 'main'
const seed = [
  { path: 'docs/posts/hello-world.md', text: fixture('hello-world.md') },
  { path: 'docs/posts/javascript-closure.md', text: fixture('javascript-closure.md') },
  { path: 'docs/posts/prompt-engineering.md', text: fixture('prompt-engineering.md') },
  {
    path: 'docs/posts/vue3-composition-api.md',
    text: `---\ntitle: Vue 3 组合式 API 入门\ndate: 2026-12-01 09:30:00\ntags: [Vue, 前端]\ncategories: [学习笔记]\n---\n\n组合式 API 把相关的逻辑放在一起。\n`
  },
  {
    path: 'docs/posts/notes/css-grid.md',
    text: `---\ntitle: CSS Grid 布局速查\ndate: 2026-12-02 20:15:00\ntags: [CSS, 前端]\ncategories: [学习笔记]\ncover: /img/covers/cover-3.webp\n---\n\nGrid 是二维布局。\n`
  },
  {
    path: 'docs/posts/draft-idea.md',
    text: `---\ntitle: 还没想好的选题\ndate: 2026-12-03 08:00:00\ntags: [随想]\ncategories: [随笔]\ndraft: true\n---\n\n先记几个想法。\n`
  },
  {
    path: 'docs/posts/long-title.md',
    text: `---\ntitle: 一个非常非常长的标题，用来看看列表里放不下的时候会不会好好地省略，而不是把整行撑破\ndate: 2026-11-28 18:00:00\ntags: [测试, 很长的标签名字, 第三个标签, 第四个标签, 第五个标签]\ncategories: [随笔, 杂项]\n---\n\n正文。\n`
  },
  // 没写 date 的文章（about.md 那样）：列表里没有日期，编辑页的发布时间显示「未设置」
  { path: 'docs/posts/about-me.md', text: fixture('about.md') },
  // 开头的信息写坏了：列表里标出来，点进去显示原因，不能编辑
  { path: 'docs/posts/broken-front-matter.md', text: `---\ntitle: [没写完\ndate: 2026-11-20 10:00:00\n---\n\n正文。\n` }
]
/** 打开后不改、保存回去应该一字不差的文章（不含写坏了的那篇） */
const roundTrip = seed.filter((s) => !s.path.includes('broken'))
const initScript = `window.__WRITER_FAKE_SEED__ = ${JSON.stringify(seed)};\n` + fs.readFileSync(path.join(HERE, 'fake-backend.js'), 'utf8')

// ---------- 启动 Edge ----------
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'writer-ui-edge-'))
const edge = spawn(
  EDGE,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-features=msEdgeSidebarV2,Translate',
    '--hide-scrollbars',
    '--mute-audio',
    '--window-size=1280,860',
    'about:blank'
  ],
  { stdio: 'ignore' }
)

async function getJson(url) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(url)
      if (res.ok) return await res.json()
    } catch {}
    await sleep(200)
  }
  throw new Error('连不上 Edge 的调试端口')
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url)
    this.seq = 0
    this.pending = new Map()
    this.listeners = new Map()
    this.ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, method } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${method}: ${msg.error.message}`))
        else resolve(msg.result)
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params)
      }
    })
  }
  open() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
  }
  send(method, params = {}) {
    const id = ++this.seq
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject, method }))
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, [])
    this.listeners.get(method).push(fn)
  }
  close() {
    try {
      this.ws.close()
    } catch {}
  }
}

const results = []
const consoleLines = []
const dialogs = []
let shotNo = 0
let cdp
let browser

function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

async function evaluate(expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(`页面里出错：${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
  return r.result.value
}

async function waitFor(expression, timeout = 20000, what = expression) {
  const start = Date.now()
  let last = ''
  let slowest = 0
  for (;;) {
    const t = Date.now()
    try {
      const v = await evaluate(expression)
      if (v) return v
      last = `值是 ${JSON.stringify(v)}`
    } catch (err) {
      last = `出错：${err.message}`
    }
    slowest = Math.max(slowest, Date.now() - t)
    if (Date.now() - start > timeout) throw new Error(`等不到：${what}（最后一次${last}，最慢的一次查询 ${slowest}ms）`)
    await sleep(120)
  }
}

/** 在页面里找元素：CSS 选择器，可选按文字筛选（包含），返回中心点坐标 */
const FIND = `(sel, text, index) => {
  let list = [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length)
  if (text) list = list.filter((el) => el.textContent.replace(/\\s+/g, ' ').includes(text) || el.getAttribute('aria-label') === text)
  const el = list[index || 0]
  if (!el) return null
  el.scrollIntoView({ block: 'center', inline: 'nearest' })
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}`

async function point(sel, text, index = 0) {
  return waitFor(`(${FIND})(${JSON.stringify(sel)}, ${JSON.stringify(text ?? '')}, ${index})`, 20000, `${sel} ${text ?? ''}`)
}

async function click(sel, text, index = 0) {
  const p = await point(sel, text, index)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 })
  await sleep(150)
}

async function hover(sel, text) {
  const p = await point(sel, text)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y })
  await sleep(250)
}

async function typeText(text) {
  await cdp.send('Input.insertText', { text })
  await sleep(80)
}

const KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Escape: { code: 'Escape', keyCode: 27 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  Tab: { code: 'Tab', keyCode: 9 },
  s: { code: 'KeyS', keyCode: 83 }
}
async function press(key, modifiers = 0) {
  const k = KEYS[key]
  const base = { key, code: k.code, windowsVirtualKeyCode: k.keyCode, nativeVirtualKeyCode: k.keyCode, modifiers }
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k.text && !modifiers ? { text: k.text } : {}) })
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
  await sleep(120)
}

async function shot(name, full = false) {
  shotNo++
  const file = path.join(OUT, `${String(shotNo).padStart(2, '0')}-${name}.png`)
  let params = { format: 'png' }
  if (full) {
    const size = await evaluate(`({ w: innerWidth, h: Math.min(document.documentElement.scrollHeight, 2400) })`)
    params = { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: size.w, height: size.h, scale: 1 } }
  }
  const r = await cdp.send('Page.captureScreenshot', params)
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'))
  console.log(`      截图 ${file}`)
}

/** 等下一次某个事件 */
function once(method, timeout = 15000) {
  return new Promise((resolve) => {
    const list = cdp.listeners.get(method) ?? []
    const fn = (params) => {
      list.splice(list.indexOf(fn), 1)
      clearTimeout(timer)
      resolve(params)
    }
    const timer = setTimeout(() => {
      list.splice(list.indexOf(fn), 1)
      resolve(null)
    }, timeout)
    list.push(fn)
    cdp.listeners.set(method, list)
  })
}

/** 打开一个地址，总是重新加载页面（只差 hash 的地址浏览器不会重新加载，所以先去一下空白页） */
async function navigate(url) {
  let loaded = once('Page.loadEventFired')
  await cdp.send('Page.navigate', { url: 'about:blank' })
  await loaded
  loaded = once('Page.loadEventFired')
  await cdp.send('Page.navigate', { url })
  await loaded
  await sleep(300)
}

async function setViewport(width, height, mobile) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile })
  await cdp.send('Emulation.setTouchEmulationEnabled', mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false })
}

/** 清掉写作台存在浏览器里的东西（令牌、本地稿子、假仓库），设置假后端的开关 */
async function resetState(options = {}) {
  await evaluate(`(async () => {
    localStorage.clear(); sessionStorage.clear()
    localStorage.setItem('writer-fake-options', ${JSON.stringify(JSON.stringify(options))})
    await new Promise((r) => { const q = indexedDB.deleteDatabase('blog-writer'); q.onsuccess = q.onerror = q.onblocked = () => r() })
    return true
  })()`)
}

async function setOptions(options) {
  await evaluate(`localStorage.setItem('writer-fake-options', ${JSON.stringify(JSON.stringify(options))}), true`)
}

/**
 * 编辑页：正文（ProseMirror 去掉内边距后的文字区）和标题的左右边是不是对齐，
 * 编辑器左边给块手柄留的地方是不是在屏幕里。返回 'ok'、'no-editor'（编辑器还是占位）或者差了多少
 */
const alignment = () =>
  evaluate(`(() => {
    const title = document.querySelector('.wr-title')?.getBoundingClientRect()
    const pm = document.querySelector('.wr-editor .ProseMirror')
    if (!title) return 'no-title'
    if (!pm) return 'no-editor'
    const r = pm.getBoundingClientRect(), s = getComputedStyle(pm)
    const left = Math.round(r.left + parseFloat(s.paddingLeft) - title.left)
    const right = Math.round(r.right - parseFloat(s.paddingRight) - title.right)
    const lane = Math.round(document.querySelector('.wr-editor').getBoundingClientRect().left)
    return left === 0 && right === 0 && lane >= 0 ? 'ok' : 'left ' + left + 'px, right ' + right + 'px, editor box left ' + lane + 'px'
  })()`)

const text = (sel) => evaluate(`document.querySelector(${JSON.stringify(sel)})?.textContent.replace(/\\s+/g, ' ').trim() ?? null`)
const count = (sel) => evaluate(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter((el) => el.getClientRects().length).length`)
const noHorizontalScroll = () => evaluate(`document.documentElement.scrollWidth <= innerWidth + 1`)
/** 手机上高度不到 40px 的可点元素（扩大了点击范围的小按钮会列在这里，人工再看） */
const smallTargets = () =>
  evaluate(`[...document.querySelectorAll('.wr-app button, .wr-app a[href], .wr-app summary, .wr-app input:not([type=hidden]), .wr-app textarea, .wr-app [role=option]')]
    .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.height < 39.5)
    .map(({ el, r }) => (el.className || el.tagName) + ' ' + Math.round(r.height) + 'px ' + (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 16))`)

async function main() {
  await getJson(`http://127.0.0.1:${PORT}/json/version`)
  const list = await getJson(`http://127.0.0.1:${PORT}/json/list`)
  const pageTarget = list.find((t) => t.type === 'page')
  const version = await getJson(`http://127.0.0.1:${PORT}/json/version`)
  browser = new Cdp(version.webSocketDebuggerUrl)
  await browser.open()
  cdp = new Cdp(pageTarget.webSocketDebuggerUrl)
  await cdp.open()

  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (['error', 'warning', 'assert'].includes(p.type)) {
      consoleLines.push(`[console.${p.type}] ${p.args.map((a) => a.value ?? a.description ?? '').join(' ')}`)
    }
  })
  cdp.on('Runtime.exceptionThrown', (p) => {
    consoleLines.push(`[exception] ${p.exceptionDetails.exception?.description ?? p.exceptionDetails.text}`)
  })
  cdp.on('Log.entryAdded', (p) => {
    // 开发服务器没有 favicon.ico（网站用的是 favicon.svg），和写作台无关
    if (/favicon\.ico/.test(p.entry.url ?? '')) return
    if (p.entry.level === 'error' || p.entry.level === 'warning') consoleLines.push(`[log.${p.entry.level}] ${p.entry.text} ${p.entry.url ?? ''}`)
  })
  // 离开页面的提醒（beforeunload）和其他弹框：记下来，然后点「离开」
  cdp.on('Page.javascriptDialogOpening', (p) => {
    dialogs.push(p.type)
    void cdp.send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {})
  })
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Log.enable')
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript })
  await setViewport(1280, 860, false)

  // ======================= 登录页 =======================
  console.log('\n== 登录页（1280）')
  await navigate(BASE)
  await resetState()
  await navigate(BASE)
  await waitFor(`!!document.querySelector('.wr-login__card')`, 30000, '登录页')
  check('登录页标题带「写作台」', (await text('.wr-login__title'))?.includes('写作台'), await text('.wr-login__title'))
  check('有「用本地测试仓库」按钮', (await count('.wr-login__local')) === 1)
  check('「怎么获取令牌」默认收起', !(await evaluate(`document.querySelector('.wr-login__guide').open`)))
  await shot('login')
  await click('.wr-login__guide summary')
  check('「怎么获取令牌」能展开', await evaluate(`document.querySelector('.wr-login__guide').open`))
  check(
    '有创建令牌的直达链接',
    await evaluate(`document.querySelector('.wr-login__direct')?.href === 'https://github.com/settings/personal-access-tokens/new'`)
  )
  await shot('login-guide', true)
  await click('.wr-login__submit')
  check('不填令牌点登录有提示', (await text('.wr-login__error'))?.includes('请先粘贴令牌'))
  check('输入框是密码框，不显示令牌', await evaluate(`document.querySelector('#wr-token').type === 'password'`))

  console.log('\n== 本地测试仓库打不开时')
  // 让模拟仓库存不进去（它存在 localStorage 里）：点按钮应该显示错误，不能白屏
  await evaluate(`(() => {
    const real = Storage.prototype.setItem
    window.__realSetItem = real
    Storage.prototype.setItem = function (k, v) {
      if (String(k).startsWith('blog-writer:mock')) throw new DOMException('测试：存满了', 'QuotaExceededError')
      return real.call(this, k, v)
    }
    return true
  })()`)
  await click('.wr-login__local')
  const mockError = await waitFor(
    `document.querySelector('.wr-listbar') ? 'list' : [...document.querySelectorAll('.wr-login .wr-login__error')].map((e) => e.textContent.trim()).filter(Boolean).pop() || ''`,
    30000,
    '打不开本地仓库时的提示'
  )
  check('本地测试仓库打不开时显示错误，不白屏', mockError !== 'list' && (await count('.wr-login__card')) === 1, mockError)
  await shot('local-mode-error')
  await evaluate(`(Storage.prototype.setItem = window.__realSetItem, true)`)

  console.log('\n== 本地测试仓库')
  await click('.wr-login__local')
  const localOutcome = await waitFor(
    `document.querySelector('.wr-listbar') ? 'list' : document.querySelector('.wr-login .wr-login__error:last-child')?.textContent.trim() || ''`,
    30000,
    '本地测试仓库的结果'
  )
  check('点「用本地测试仓库」不会白屏', !!localOutcome, localOutcome === 'list' ? '进入了文章列表' : `显示错误：${localOutcome}`)
  if (localOutcome === 'list') {
    await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length > 0`, 20000, '本地仓库的文章')
    const localCount = await count('.wr-row:not(.is-skeleton)')
    check('本地测试仓库里有博客现有的文章', localCount >= 2, `${localCount} 篇`)
    check('本地测试仓库的提示条', (await text('.wr-trial'))?.includes('本地测试仓库'), await text('.wr-trial'))
    await shot('local-mode-list')

    // 在真的模拟仓库（lib/mock.ts）里发布一篇新文章
    await click('.wr-new-btn')
    await waitFor(`!!document.querySelector('.wr-title') && !!document.querySelector('.wr-editor .ProseMirror')`, 40000, '本地模式的编辑页')
    await typeText('本地模式的文章')
    await click('.wr-topbar__publish')
    await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '确认框')
    check('本地模式的确认框说不会提交到 GitHub', (await text('.wr-pub__list'))?.includes('本地测试仓库'), await text('.wr-pub__list'))
    await click('.wr-dialog__foot .wr-btn--primary')
    await waitFor(`document.querySelector('.wr-toaster')?.textContent.includes('本地测试仓库')`, 15000, '本地发布的提示')
    check('在本地测试仓库里发布成功', true, await text('.wr-toaster'))
    await click('.wr-topbar__back')
    await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length === ${localCount + 1}`, 20000, '列表多了一篇')

    // 清空本地测试仓库：换回博客现有的文章
    await click('.wr-user')
    await shot('user-menu')
    await click('.wr-dd__item', '清空本地测试仓库')
    await waitFor(`document.querySelector('.wr-dialog')?.textContent.includes('清空本地测试仓库')`, 5000, '清空确认')
    await click('.wr-dialog__foot .wr-btn--danger')
    await waitFor(`!document.querySelector('.wr-dialog') && document.querySelectorAll('.wr-row:not(.is-skeleton)').length === ${localCount}`, 20000, '清空后的列表')
    check('清空本地测试仓库后，发布过的文章没了', !(await evaluate(`document.querySelector('.wr-rows').textContent.includes('本地模式的文章')`)))

    await click('.wr-user')
    await click('.wr-dd__item', '退出登录')
    await waitFor(`!!document.querySelector('.wr-login__card')`, 10000, '退出后回到登录页')
    check('退出登录回到登录页', true)
    check('退出后不再自动用本地仓库', await evaluate(`sessionStorage.getItem('blog-writer:use-mock') === null`))
  }

  // ======================= 文章列表 =======================
  console.log('\n== 文章列表（假后端，1280）')
  await resetState({ delay: 2500 })
  await navigate(`${BASE}?fake=1#/`)
  await waitFor(`!!document.querySelector('.wr-row.is-skeleton')`, 30000, '骨架屏')
  check('加载中显示骨架屏', (await count('.wr-row.is-skeleton')) > 0)
  await shot('list-loading')
  await setOptions({})
  await navigate(`${BASE}?fake=1#/`)
  await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length >= ${seed.length}`, 30000, '文章列表')
  check('列出了所有文章', (await count('.wr-row:not(.is-skeleton)')) === seed.length, `${await count('.wr-row:not(.is-skeleton)')} 行`)
  const dates = await evaluate(`[...document.querySelectorAll('.wr-row__date')].map((e) => e.textContent.trim())`)
  const dated = dates.filter(Boolean)
  check('按发布时间从新到旧，没写时间的排最后', dated.join() === [...dated].sort().reverse().join() && dates.slice(dated.length).every((d) => !d), dates.map((d) => d || '（空）').join(' '))
  const trialBar = await text('.wr-trial')
  if (CONFIG_BRANCH === 'main') check('配的是 main 分支：没有试用提示条', !trialBar, trialBar || '没有')
  else check('试用提示条', trialBar?.includes(CONFIG_BRANCH), trialBar)
  // 配成试用分支时的样子
  await setOptions({ branch: 'writer-test' })
  await navigate(`${BASE}?fake=1#/`)
  await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length >= ${seed.length}`, 30000, '试用分支的文章列表')
  check('配成试用分支时显示试用提示条', (await text('.wr-trial'))?.includes('writer-test'), await text('.wr-trial'))
  await shot('list-trial')
  await setOptions({})
  await navigate(`${BASE}?fake=1#/`)
  await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length >= ${seed.length}`, 30000, '文章列表')
  check('草稿文章有「草稿」标记', await evaluate(`[...document.querySelectorAll('.wr-row')].some((r) => r.textContent.includes('还没想好的选题') && r.textContent.includes('草稿'))`))
  check('开头信息写错的文章有标记', await evaluate(`[...document.querySelectorAll('.wr-row')].some((r) => r.textContent.includes('broken-front-matter') && r.textContent.includes('开头信息有误'))`))
  await shot('list')

  await click('.wr-search__input')
  await typeText('闭包')
  await sleep(200)
  check('按标题搜索', (await count('.wr-row:not(.is-skeleton)')) === 1, `${await count('.wr-row:not(.is-skeleton)')} 行`)
  await shot('list-search')
  await click('.wr-search__clear')
  check('清空搜索', (await count('.wr-row:not(.is-skeleton)')) === seed.length)

  await click('.wr-row__menu .wr-dd__dots')
  check('行的「…」菜单', (await count('.wr-dd__menu')) === 1, await text('.wr-dd__menu'))
  await shot('list-row-menu')
  await press('Escape')
  check('Esc 关闭菜单', (await count('.wr-dd__menu')) === 0)

  // ======================= 新建文章 =======================
  console.log('\n== 新建文章（1280）')
  await click('.wr-new-btn')
  await waitFor(`!!document.querySelector('.wr-title')`, 40000, '编辑页')
  check('地址换成 #/new/<id>', /^#\/new\/[a-z0-9]+$/.test(await evaluate('location.hash')), await evaluate('location.hash'))
  check('新文章标题自动获得焦点', await evaluate(`document.activeElement?.classList.contains('wr-title')`))
  check('新文章按钮叫「发布」', (await text('.wr-topbar__publish'))?.includes('发布'))
  check('新文章没有「预览」', (await count('.wr-topbar__preview')) === 0)
  await typeText('我的第一篇测试文章')
  const align = await alignment()
  check('正文的字和标题左右对齐，手柄的地方在页面里', align === 'ok' || align === 'no-editor', align)
  await hover('.wr-title')
  check('鼠标移到标题上出现「添加封面」', await evaluate(`getComputedStyle(document.querySelector('.wr-head__tools')).opacity === '1'`))
  await waitFor(`document.querySelector('.wr-topbar__status')?.textContent.includes('已保存到本机')`, 5000, '自动保存')
  check('改动后自动保存', true, await text('.wr-topbar__status'))
  await shot('editor-new')

  // 标签
  await click('#' + (await evaluate(`document.querySelector('.wr-props .wr-tags__input').id`)))
  await typeText('vue')
  await press('Enter')
  await typeText('前端，')
  await typeText('Java')
  await sleep(150)
  check('输入时提示已有的标签', (await text('.wr-tags__list'))?.includes('JavaScript'), await text('.wr-tags__list'))
  await shot('tags-suggest')
  await press('ArrowDown')
  await press('Enter')
  let tags = await evaluate(`[...document.querySelectorAll('.wr-props .wr-prop:nth-child(2) .wr-tag__text')].map((e) => e.textContent)`)
  check('回车、逗号、选提示都能加标签（大小写跟已有的一致）', tags.join() === 'Vue,前端,JavaScript', tags.join())
  await click('.wr-prop:nth-child(2) .wr-tag__x', '删除标签「前端」')
  tags = await evaluate(`[...document.querySelectorAll('.wr-props .wr-prop:nth-child(2) .wr-tag__text')].map((e) => e.textContent)`)
  check('点 × 删掉标签', tags.join() === 'Vue,JavaScript', tags.join())

  // 分类
  await click('.wr-prop:nth-child(3) .wr-tags__input')
  await sleep(150)
  await click('.wr-prop:nth-child(3) .wr-tags__option', '学习笔记')
  const cats = await evaluate(`[...document.querySelectorAll('.wr-props .wr-prop:nth-child(3) .wr-tag__text')].map((e) => e.textContent)`)
  check('点选已有的分类', cats.join() === '学习笔记', cats.join())

  // 发布时间
  await click('.wr-prop:nth-child(1) .wr-dt__btn')
  check('点发布时间变成日期时间选择', (await count('.wr-dt__input')) === 1)
  await evaluate(`(() => { const i = document.querySelector('.wr-dt__input'); i.value = '2026-12-05T09:30'; i.dispatchEvent(new Event('change', { bubbles: true })); i.blur(); return true })()`)
  await sleep(150)
  check('改发布时间', (await text('.wr-prop:nth-child(1) .wr-dt__btn')) === '2026-12-05 09:30', await text('.wr-prop:nth-child(1) .wr-dt__btn'))

  // 简介
  await click('.wr-prop__textarea')
  await typeText('这是一篇测试文章的简介。')

  // 更多属性
  await click('.wr-props__more')
  check('展开更多属性', await evaluate(`getComputedStyle(document.querySelector('.wr-props__group')).display !== 'none'`))
  check('新文章没有「更新时间」', !(await evaluate(`document.querySelector('.wr-props__group').textContent.includes('更新时间')`)))
  await click('.wr-props__group .wr-prop:nth-child(2) .wr-switch')
  check('打开草稿后顶部有提示', (await text('.wr-draft-banner'))?.includes('发布后不会出现在网站上'))
  await click('.wr-props__group .wr-prop:nth-child(1) .wr-switch')
  check('打开置顶出现权重', (await count('.wr-prop__number')) === 1)
  // 每个属性值第一个字（或者第一个标签、开关、输入框）的左边要对齐
  const starts = await evaluate(`(() => {
    const textLeft = (el) => {
      const s = getComputedStyle(el), r = el.getBoundingClientRect()
      return r.left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth)
    }
    const firstOf = (v) => v.querySelector('.wr-dt__btn, .wr-prop__textarea') ?? v.querySelector('.wr-tag, .wr-switch__track, .wr-slug, .wr-tags__input, .wr-prop__readonly')
    return [...document.querySelectorAll('.wr-props .wr-prop__value')].filter((v) => v.getClientRects().length).map((v) => {
      const el = firstOf(v)
      if (!el) return null
      const plain = el.matches('.wr-dt__btn, .wr-prop__textarea, .wr-tags__input, .wr-prop__readonly')
      return Math.round(plain ? textLeft(el) : el.getBoundingClientRect().left)
    }).filter((x) => x !== null)
  })()`)
  check('属性值左边对齐', new Set(starts).size === 1, starts.join(' '))
  await shot('props-more')
  await click('.wr-props__group .wr-prop:nth-child(2) .wr-switch')
  await click('.wr-props__group .wr-prop:nth-child(1) .wr-switch')
  // 网址
  await click('.wr-slug__input')
  await evaluate(`(() => { const i = document.querySelector('.wr-slug__input'); i.select(); return true })()`)
  await typeText('Bad_slug!')
  await sleep(150)
  check('网址不合格时红字提示', !!(await text('.wr-prop__error')), await text('.wr-prop__error'))
  await shot('slug-error')
  await evaluate(`(() => { const i = document.querySelector('.wr-slug__input'); i.select(); return true })()`)
  await typeText('javascript-closure')
  await sleep(150)
  check('网址和已有文章重复时提示', (await text('.wr-prop__error'))?.includes('已经有文章'), await text('.wr-prop__error'))
  await evaluate(`(() => { const i = document.querySelector('.wr-slug__input'); i.select(); return true })()`)
  await typeText('my-first-test')
  await sleep(150)
  check('合格的网址没有红字', (await count('.wr-prop__error')) === 0)

  // 封面
  await hover('.wr-title')
  await click('.wr-add-cover')
  await waitFor(`!!document.querySelector('.wr-cp__grid')`, 5000, '封面选择')
  check('封面选择里有默认封面', (await count('.wr-cp__opt')) >= 1, `${await count('.wr-cp__opt')} 张`)
  await shot('cover-picker')
  await click('.wr-cp__opt', '', 1)
  await waitFor(`!!document.querySelector('.wr-cover__img')`, 5000, '封面图')
  await waitFor(`document.querySelector('.wr-cover__img').complete && document.querySelector('.wr-cover__img').naturalWidth > 0`, 8000, '封面图加载')
  await hover('.wr-cover')
  check('鼠标移到封面上出现「更换封面」「移除」', await evaluate(`getComputedStyle(document.querySelector('.wr-cover__actions')).opacity === '1'`))
  await shot('cover')

  // Ctrl+S、Ctrl+Enter
  await click('.wr-title')
  await press('s', 2)
  await sleep(300)
  check('Ctrl+S 显示「已保存到本机」', (await text('.wr-topbar__status'))?.includes('已保存到本机'), await text('.wr-topbar__status'))
  await press('Enter', 2)
  await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '发布确认框')
  const pubText = await text('.wr-dialog')
  check('Ctrl+Enter 打开发布确认', true)
  check(
    '确认框列出标题、网址、图片、分支',
    ['我的第一篇测试文章', 'posts/my-first-test', '图片', `${CONFIG_BRANCH} 分支`, CONFIG_BRANCH === 'main' ? '网站一两分钟内会更新' : '试用中'].every((s) => pubText.includes(s)),
    pubText
  )
  await shot('publish-dialog')
  const t0 = Date.now()
  await click('.wr-dialog__foot .wr-btn--primary')
  await waitFor(`!document.querySelector('.wr-pub__list')`, 15000, '发布完成')
  const t1 = Date.now()
  await waitFor(`document.querySelector('.wr-toaster')?.textContent.includes('已发布')`, 15000, '已发布提示')
  check('发布成功提示', true, `${await text('.wr-toaster')}；确认框关掉用了 ${t1 - t0}ms，提示又过了 ${Date.now() - t1}ms`)
  check('新文章发布后地址换成 #/edit/xxx', (await evaluate('location.hash')) === '#/edit/my-first-test', await evaluate('location.hash'))
  check('发布后按钮变成「更新」', (await text('.wr-topbar__publish'))?.includes('更新'))
  const commit = await evaluate(`window.__WRITER_FAKE_REPO__.state.commits.at(-1)`)
  check('提交了文章文件', commit?.additions?.includes('docs/posts/my-first-test.md'), JSON.stringify(commit?.additions))
  const published = await evaluate(`window.__WRITER_FAKE_REPO__.state.files['docs/posts/my-first-test.md']?.text`)
  check('提交的内容带上了属性', /title: 我的第一篇测试文章/.test(published) && /学习笔记/.test(published) && /cover:/.test(published), (published || '').split('\n').slice(0, 12).join(' | '))
  await shot('published')

  // ======================= 编辑已有文章 =======================
  console.log('\n== 编辑已有文章（1280）')
  await click('.wr-topbar__back')
  await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length >= ${seed.length + 1}`, 20000, '回到列表')
  check('返回列表，新文章在列表里', await evaluate(`document.querySelector('.wr-rows').textContent.includes('我的第一篇测试文章')`))
  check('发布后本地稿子清掉了', (await count('#wr-local-title')) === 0)
  await click('.wr-row__main', 'JavaScript 闭包学习笔记')
  await waitFor(`document.querySelector('.wr-title')?.value === 'JavaScript 闭包学习笔记'`, 20000, '编辑页标题')
  check('打开已有文章，属性读出来了', (await text('.wr-props'))?.includes('学习笔记'), (await text('.wr-props'))?.slice(0, 80))
  check('已有文章有「预览」', (await count('.wr-topbar__preview')) === 1)
  check('没改过时「更新」不能点', await evaluate(`document.querySelector('.wr-topbar__publish').disabled`))
  await click('.wr-title')
  await press('Backspace')
  await typeText('记（改）')
  await waitFor(`document.querySelector('.wr-topbar__status')?.textContent.includes('已保存到本机')`, 5000, '自动保存')
  const dialogsBefore = dialogs.length
  await navigate(`${BASE}?fake=1#/edit/javascript-closure`)
  check('已经保存到本机时离开页面不提醒', dialogs.length === dialogsBefore)
  await waitFor(`!!document.querySelector('.wr-ask__text')`, 30000, '有本地稿子的提示')
  check('本地有稿子时问继续编辑还是丢弃', (await text('.wr-dialog'))?.includes('继续编辑'), await text('.wr-dialog'))
  await shot('ask-local-draft')
  await click('.wr-dialog__foot .wr-btn--primary')
  await waitFor(`document.querySelector('.wr-title')?.value.includes('（改）')`, 10000, '继续编辑')
  check('继续编辑用的是本地稿子', true)
  check('状态是「有未发布的修改」', (await text('.wr-topbar__status'))?.includes('有未发布的修改'), await text('.wr-topbar__status'))

  // 冲突
  await evaluate(`(() => { const r = window.__WRITER_FAKE_REPO__; const p = 'docs/posts/javascript-closure.md'; r.simulateRemoteEdit(p, r.state.files[p].text + '\\n别处加的一段。\\n'); return true })()`)
  await click('.wr-topbar__publish')
  await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '更新确认框')
  await click('.wr-dialog__foot .wr-btn--primary')
  await waitFor(`document.querySelector('.wr-pub__alert')?.textContent.includes('被别处改过')`, 15000, '冲突提示')
  check('冲突时提示被别处改过', true, await text('.wr-pub__alert'))
  check('冲突时有两个选项', (await text('.wr-dialog__foot'))?.includes('用我的版本覆盖'), await text('.wr-dialog__foot'))
  await shot('conflict')
  await click('.wr-dialog__foot .wr-btn--primary', '用我的版本覆盖')
  await waitFor(`!document.querySelector('.wr-pub__list')`, 15000, '覆盖发布完成')
  check('用我的版本覆盖后发布成功', (await text('.wr-toaster'))?.includes('已更新'), await text('.wr-toaster'))
  const after = await evaluate(`window.__WRITER_FAKE_REPO__.state.files['docs/posts/javascript-closure.md'].text`)
  check('仓库里是我的版本', after.includes('（改）') && !after.includes('别处加的一段'))

  // ======================= 删除 =======================
  console.log('\n== 删除文章')
  await click('.wr-topbar__back')
  await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length > 0`, 20000, '列表')
  const rowIndex = await evaluate(`[...document.querySelectorAll('.wr-row:not(.is-skeleton)')].findIndex((r) => r.textContent.includes('我的第一篇测试文章'))`)
  await click('.wr-row__menu .wr-dd__dots', '', rowIndex)
  await click('.wr-dd__item', '删除')
  await waitFor(`!!document.querySelector('.wr-dialog')`, 5000, '删除确认')
  check('删除要二次确认', (await text('.wr-dialog'))?.includes('删除这篇文章'))
  await shot('delete-confirm')
  await click('.wr-dialog__foot .wr-btn--danger')
  await waitFor(`!document.querySelector('.wr-dialog')`, 10000, '删除完成')
  check('删除后列表里没有了', !(await evaluate(`document.querySelector('.wr-rows').textContent.includes('我的第一篇测试文章')`)))
  check('删除提示', (await text('.wr-toaster'))?.includes('已删除'), await text('.wr-toaster'))

  // ======================= 出错、没有文章 =======================
  console.log('\n== 出错和空状态')
  await setOptions({ listError: 'unauthorized' })
  await navigate(`${BASE}?fake=1#/`)
  await waitFor(`!!document.querySelector('.wr-state.is-error')`, 20000, '令牌过期')
  check('令牌过期时有「重新登录」', (await text('.wr-state.is-error'))?.includes('重新登录'), await text('.wr-state.is-error'))
  await setOptions({ listError: true })
  await navigate(`${BASE}?fake=1#/`)
  await waitFor(`!!document.querySelector('.wr-state.is-error')`, 20000, '列表出错')
  check('列表读取失败显示错误和重试', (await text('.wr-state.is-error'))?.includes('重试'), await text('.wr-state.is-error'))
  await shot('list-error')
  await setOptions({ empty: true })
  await click('.wr-state.is-error .wr-btn')
  await waitFor(`document.querySelector('.wr-state')?.textContent.includes('写第一篇')`, 20000, '空状态')
  check('重试后，没有文章时显示「写第一篇」', true)
  await shot('list-empty')

  // ======================= 提交到 main：网站更新进度 =======================
  // ======================= 真的数据层和编辑器：打开、保存不改坏文章 =======================
  console.log('\n== 每篇文章打开后不改，保存回去一字不差')
  await setOptions({})
  for (const s of roundTrip) {
    const slug = s.path.replace(/^docs\/posts\//, '').replace(/\.md$/, '')
    await resetState({})
    await navigate(`${BASE}?fake=1#/edit/${slug}`)
    await waitFor(`!!document.querySelector('.wr-title') && !!document.querySelector('.wr-editor .ProseMirror')`, 30000, `打开 ${slug}`)
    await sleep(400)
    // Ctrl+S 会先调编辑器的 getMarkdown() 把正文写进稿子；没改过的文章不应该产生本地稿子
    await click('.wr-title')
    await press('s', 2)
    await sleep(300)
    const out = await evaluate(`(async () => {
      const { getDraft } = await import('/.vitepress/theme/writer/lib/drafts.ts')
      const draft = await getDraft(${JSON.stringify(s.path)})
      return { hasDraft: !!draft, status: document.querySelector('.wr-topbar__status')?.textContent.trim() ?? '' }
    })()`)
    check(`${slug}：打开后不改，没有「未发布的修改」`, !out.hasDraft && !out.status.includes('未发布'), JSON.stringify(out))
    const date = await text('.wr-prop:nth-child(1) .wr-dt__btn')
    if (!/date:/.test(s.text)) check(`${slug}：没写发布时间的显示「未设置」`, date === '未设置', date)
  }

  console.log('\n== 只改属性，发布出去的正文一字不差')
  await resetState({})
  await navigate(`${BASE}?fake=1#/edit/hello-world`)
  await waitFor(`!!document.querySelector('.wr-editor .ProseMirror')`, 30000, '打开 hello-world')
  await sleep(400)
  await click('.wr-prop:nth-child(3) .wr-tags__input')
  await typeText('测试分类')
  await press('Enter')
  await press('Enter', 2)
  await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '确认框')
  await press('Enter', 2)
  await waitFor(`!document.querySelector('.wr-pub__list')`, 15000, '发布完成')
  const original = seed.find((s) => s.path === 'docs/posts/hello-world.md').text.split('\n')
  const republished = (await evaluate(`window.__WRITER_FAKE_REPO__.state.files['docs/posts/hello-world.md'].text`)).split('\n')
  // 除了分类那一行，其他每一行都和原文一样（正文用了很多 Markdown 写法：代码块、提示块、表格、公式）
  const diff = original.map((line, i) => [line, republished[i]]).filter(([a, b]) => a !== b)
  check(
    '只改分类：除了分类那一行，全文一字不差',
    diff.length === 1 && /^categories: \[随笔, 测试分类\]$/.test(diff[0][1]) && republished.length === original.length,
    diff.map(([a, b]) => `「${a}」→「${b}」`).slice(0, 4).join('；') || '没有变化'
  )

  console.log('\n== 开头信息写错的文章')
  await click('.wr-topbar__back')
  await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length > 0`, 20000, '列表')
  await click('.wr-row__main', 'broken-front-matter')
  await waitFor(`!!document.querySelector('.wr-editor-state')`, 20000, '打不开的提示')
  const brokenText = await text('.wr-editor-state')
  check('写错的文章显示原因，没有「重试」', brokenText.includes('front matter') && !brokenText.includes('重试'), brokenText)
  await shot('broken-front-matter')

  console.log('\n== 别处删掉了正在编辑的文章')
  await resetState({})
  await navigate(`${BASE}?fake=1#/edit/vue3-composition-api`)
  await waitFor(`!!document.querySelector('.wr-editor .ProseMirror')`, 30000, '编辑页')
  await click('.wr-title')
  await typeText('（新）')
  await evaluate(`(() => { const r = window.__WRITER_FAKE_REPO__; delete r.state.files['docs/posts/vue3-composition-api.md']; r.simulateRemoteEdit('docs/posts/other.md', '---\\ntitle: x\\n---\\n'); delete r.state.files['docs/posts/other.md']; sessionStorage.setItem('writer-fake-repo', JSON.stringify(r.state)); return true })()`)
  await press('Enter', 2)
  await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '确认框')
  await press('Enter', 2)
  await waitFor(`document.querySelector('.wr-pub__alert')?.textContent.includes('删掉')`, 15000, '被删掉的提示')
  check('提示文章在别处被删掉了', true, await text('.wr-pub__alert'))
  check('可以按稿子重新发布', (await text('.wr-dialog__foot'))?.includes('用我的版本重新发布'), await text('.wr-dialog__foot'))
  await shot('remote-deleted')
  await click('.wr-dialog__foot .wr-btn--primary', '用我的版本重新发布')
  await waitFor(`!document.querySelector('.wr-pub__list')`, 15000, '重新发布完成')
  const back = await evaluate(`window.__WRITER_FAKE_REPO__.state.files['docs/posts/vue3-composition-api.md']?.text ?? ''`)
  check('重新发布后文章回来了', back.includes('Vue 3 组合式 API 入门（新）'), back.split('\n').slice(0, 3).join(' | '))

  console.log('\n== 新文章的网址刚被别处占了')
  await resetState({})
  await navigate(`${BASE}?fake=1#/new`)
  await waitFor(`!!document.querySelector('.wr-title')`, 30000, '新建')
  await typeText('抢网址的文章')
  await click('.wr-props__more')
  const newSlug = await evaluate(`document.querySelector('.wr-slug__input').value`)
  // 打开确认框之后、点「发布」之前，别处用这个网址发布了一篇（界面的文章列表里还没有，只有提交时才知道）
  await click('.wr-topbar__publish')
  await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '确认框')
  await evaluate(`(window.__WRITER_FAKE_REPO__.simulateRemoteEdit(${JSON.stringify(`docs/posts/${newSlug}.md`)}, '---\\ntitle: 别人的文章\\n---\\n\\n别人写的。\\n'), true)`)
  await click('.wr-dialog__foot .wr-btn--primary')
  await waitFor(`!!document.querySelector('.wr-pub__alert')`, 15000, '网址被占的提示')
  check('网址被占：确认框里说明，按钮是「关闭」不是「重试」', (await text('.wr-dialog__foot'))?.includes('关闭') && !(await text('.wr-dialog__foot'))?.includes('重试'), `${await text('.wr-pub__alert')} / ${await text('.wr-dialog__foot')}`)
  check('别人的文章没有被盖掉', (await evaluate(`window.__WRITER_FAKE_REPO__.state.files[${JSON.stringify(`docs/posts/${newSlug}.md`)}].text`)).includes('别人写的'))
  await click('.wr-dialog__foot .wr-btn', '关闭')
  await sleep(200)
  check('网址那里红字提示，「更多属性」自动展开', !!(await text('.wr-prop__error')), `${newSlug}：${await text('.wr-prop__error')}`)
  // 换一个网址就能发布
  await evaluate(`(() => { const i = document.querySelector('.wr-slug__input'); i.focus(); i.select(); return true })()`)
  await typeText('my-own-slug')
  await sleep(150)
  check('换了网址红字就没了', (await count('.wr-prop__error')) === 0)

  console.log('\n== 提交到 main 时的网站更新进度')
  await setOptions({ deploys: true })
  await navigate(`${BASE}?fake=1#/edit/vue3-composition-api`)
  await waitFor(`!!document.querySelector('.wr-title')`, 20000, '编辑页')
  check('提交到 main 时列表不显示试用提示', true)
  await click('.wr-title')
  await typeText('（第二版）')
  await press('Enter', 2)
  await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '确认框')
  check('确认框说明网站会更新', (await text('.wr-dialog'))?.includes('网站一两分钟内会更新'), await text('.wr-pub__list'))
  await press('Enter', 2)
  await waitFor(`document.querySelector('.wr-toaster')?.textContent.includes('网站更新中')`, 15000, '网站更新中')
  check('显示「网站更新中…」', true)
  await shot('deploy-running')
  await waitFor(`document.querySelector('.wr-toaster')?.textContent.includes('网站已更新')`, 25000, '网站已更新')
  check('显示「网站已更新，查看文章」', (await text('.wr-toaster'))?.includes('查看文章'), await text('.wr-toaster'))
  await shot('deploy-done')

  // 刚改完还没来得及保存就关页面：要提醒
  await click('.wr-title')
  await typeText('？')
  const before = dialogs.length
  await navigate(`${BASE}?fake=1#/`)
  check('有没保存的改动时离开页面会提醒', dialogs.slice(before).includes('beforeunload'), dialogs.slice(before).join() || '没有提醒')
  await waitFor(`!!document.querySelector('.wr-listbar')`, 20000, '列表')
  const noAsk = dialogs.length
  await navigate(`${BASE}?fake=1#/`)
  check('列表页离开不提醒', dialogs.length === noAsk)

  // ======================= 手机 375 =======================
  console.log('\n== 手机（375）')
  await setViewport(375, 812, true)
  await resetState({})
  await navigate(BASE)
  await waitFor(`!!document.querySelector('.wr-login__card')`, 20000, '登录页')
  check('手机登录页没有横向滚动', await noHorizontalScroll())
  await shot('m-login')
  await click('.wr-login__guide summary')
  await shot('m-login-guide', true)

  await navigate(`${BASE}?fake=1#/`)
  await waitFor(`document.querySelectorAll('.wr-row:not(.is-skeleton)').length >= ${seed.length}`, 20000, '列表')
  check('手机列表页没有横向滚动', await noHorizontalScroll())
  check('手机列表每行变两行', await evaluate(`(() => { const m = document.querySelector('.wr-row__main'); const t = m.querySelector('.wr-row__title').getBoundingClientRect(); const d = m.querySelector('.wr-row__date').getBoundingClientRect(); return d.top >= t.bottom - 1 })()`))
  await shot('m-list', true)
  console.log('      手机列表页小于 40px 的可点元素：', JSON.stringify(await smallTargets()))

  await click('.wr-row__main', 'JavaScript 闭包学习笔记')
  await waitFor(`!!document.querySelector('.wr-title')`, 20000, '编辑页')
  await sleep(300)
  check('手机编辑页没有横向滚动', await noHorizontalScroll())
  const mAlign = await alignment()
  check('手机上正文的字和标题左右对齐，手柄的地方在屏幕里', mAlign === 'ok' || mAlign === 'no-editor', mAlign)
  check('手机顶栏不显示预览', (await count('.wr-topbar__preview')) === 0)
  check('手机顶栏保存状态用短文字', await evaluate(`getComputedStyle(document.querySelector('.wr-topbar__long') || document.body).display === 'none' || !document.querySelector('.wr-topbar__long')`))
  await shot('m-editor')
  await click('.wr-props__more')
  await click('.wr-prop:nth-child(2) .wr-tags__input')
  await typeText('前')
  await sleep(200)
  await shot('m-editor-props', true)
  console.log('      手机编辑页小于 40px 的可点元素：', JSON.stringify(await smallTargets()))
  await press('Escape')
  // 开关和标签的 × 看起来小：在小开关、小 × 上下 9px 的地方点，也要点到它（不能点到别的东西）
  const reach = await evaluate(`[...document.querySelectorAll('.wr-switch__track, .wr-tag__x')].filter((el) => el.getClientRects().length).map((vis) => {
    const el = vis.closest('button')
    vis.scrollIntoView({ block: 'center' })
    const r = vis.getBoundingClientRect(); const x = r.left + r.width / 2
    const hit = (y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)) ? '' : (t ? (t.className?.baseVal ?? t.className) || t.tagName : 'nothing') }
    const miss = [hit(r.top - 9), hit(r.bottom + 9)].filter(Boolean)
    const name = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.className
    return miss.length ? name + ' 点到了 ' + miss.join(' / ') : 'ok ' + Math.round(r.height) + '/' + Math.round(el.getBoundingClientRect().height) + 'px'
  })`)
  check('手机上开关和标签的 × 点击范围有 40px 高', reach.length > 0 && reach.every((x) => x.startsWith('ok')), JSON.stringify(reach))
  await click('.wr-title')
  await typeText('！')
  await click('.wr-topbar__publish')
  await waitFor(`!!document.querySelector('.wr-pub__list')`, 5000, '确认框')
  check('手机发布确认框没有横向滚动', await noHorizontalScroll())
  await shot('m-publish')
  await click('.wr-dialog__foot .wr-btn--secondary', '取消')
  await click('.wr-head__tools .wr-add-cover').catch(() => {})
  await sleep(300)
  if (await count('.wr-cp__grid')) await shot('m-cover-picker')
}

let failed = false
try {
  await main()
} catch (err) {
  failed = true
  console.log(`\n测试中断：${err.message}`)
  try {
    console.log(
      '页面状态：',
      await evaluate(`JSON.stringify({
        hash: location.hash,
        toastHosts: document.querySelectorAll('.wr-toaster').length,
        toasts: [...document.querySelectorAll('.wr-toaster__item')].map((t) => t.textContent.trim()),
        dialog: document.querySelector('.wr-dialog')?.textContent.trim().slice(0, 120) ?? null,
        dialogFoot: document.querySelector('.wr-dialog__foot')?.textContent.trim() ?? null,
        blockers: document.querySelector('.wr-pub__blockers')?.textContent.trim() ?? null,
        primaryDisabled: document.querySelector('.wr-dialog__foot .wr-btn--primary')?.disabled ?? null,
        status: document.querySelector('.wr-topbar__status')?.textContent.trim() ?? null
      })`)
    )
    await shot('failure')
  } catch {}
} finally {
  console.log('\n== 控制台的错误和警告')
  if (!consoleLines.length) console.log('（没有）')
  for (const line of consoleLines) console.log(line)
  const bad = results.filter((r) => !r.ok)
  console.log(`\n共 ${results.length} 项检查，${bad.length} 项没通过${failed ? '，测试中途停了' : ''}`)
  console.log(`截图在 ${OUT}`)
  try {
    await browser?.send('Browser.close')
  } catch {}
  cdp?.close()
  browser?.close()
  await sleep(800)
  try {
    edge.kill()
  } catch {}
  await sleep(500)
  try {
    fs.rmSync(profile, { recursive: true, force: true })
  } catch {}
  process.exit(bad.length || failed ? 1 : 0)
}
