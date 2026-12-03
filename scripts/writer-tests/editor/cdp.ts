/*
 * 用 Chrome DevTools Protocol 控制无窗口的 Edge（只用 Node 自带的 WebSocket 和 fetch，不装别的包）。
 * 给 browser.test.ts 用。
 */
import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const EDGE = process.env.EDGE_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function killTree(child: ChildProcess | null | undefined) {
  if (!child || child.exitCode !== null || !child.pid) return
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else child.kill('SIGKILL')
  } catch {
    /* 已经退出了 */
  }
}

export interface ConsoleEntry {
  type: string
  text: string
}

export class Page {
  private ws!: WebSocket
  private id = 0
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>()
  private listeners = new Map<string, ((params: any) => void)[]>()
  readonly console: ConsoleEntry[] = []

  static async connect(wsUrl: string) {
    const page = new Page()
    await page.open(wsUrl)
    return page
  }

  private open(wsUrl: string) {
    return new Promise<void>((resolve, reject) => {
      this.ws = new WebSocket(wsUrl)
      this.ws.onopen = () => resolve()
      this.ws.onerror = (e) => reject(e)
      this.ws.onmessage = (msg) => {
        const data = JSON.parse(String(msg.data))
        if (data.id && this.pending.has(data.id)) {
          const p = this.pending.get(data.id)!
          this.pending.delete(data.id)
          if (data.error) p.reject(new Error(`${data.error.message} ${data.error.data ?? ''}`))
          else p.resolve(data.result)
        } else if (data.method) {
          for (const fn of this.listeners.get(data.method) ?? []) fn(data.params)
        }
      }
    })
  }

  send<T = any>(method: string, params: Record<string, any> = {}): Promise<T> {
    const id = ++this.id
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }))
  }

  on(method: string, fn: (params: any) => void) {
    const list = this.listeners.get(method) ?? []
    list.push(fn)
    this.listeners.set(method, list)
  }

  once(method: string, timeout = 10000): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`等 ${method} 超时`)), timeout)
      const fn = (p: any) => {
        clearTimeout(timer)
        const list = this.listeners.get(method) ?? []
        this.listeners.set(
          method,
          list.filter((f) => f !== fn),
        )
        resolve(p)
      }
      this.on(method, fn)
    })
  }

  async init() {
    await this.send('Runtime.enable')
    await this.send('Page.enable')
    await this.send('Log.enable')
    this.on('Runtime.consoleAPICalled', (p) => {
      const text = (p.args ?? []).map((a: any) => a.value ?? a.description ?? '').join(' ')
      this.console.push({ type: p.type, text })
    })
    this.on('Runtime.exceptionThrown', (p) => {
      this.console.push({ type: 'exception', text: p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? '' })
    })
    this.on('Log.entryAdded', (p) => {
      if (p.entry.level === 'error' || p.entry.level === 'warning') this.console.push({ type: `log-${p.entry.level}`, text: `${p.entry.text} ${p.entry.url ?? ''}` })
    })
  }

  async goto(url: string) {
    const loaded = this.once('Page.loadEventFired', 30000)
    await this.send('Page.navigate', { url })
    await loaded
  }

  /** 在页面里执行，返回结果（可以是 Promise） */
  async eval<T = any>(expression: string): Promise<T> {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error(`页面里出错：${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
    return r.result.value as T
  }

  async waitFor(expression: string, timeout = 5000, what = expression): Promise<any> {
    const start = Date.now()
    let last: any
    while (Date.now() - start < timeout) {
      try {
        last = await this.eval(expression)
        if (last) return last
      } catch (e) {
        last = e
      }
      await sleep(50)
    }
    throw new Error(`等待超时：${what}（最后的值：${last instanceof Error ? last.message : JSON.stringify(last)}）`)
  }

  async setViewport(width: number, height: number, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile })
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: mobile ? 5 : 1 })
    await this.send('Emulation.setEmitTouchEventsForMouse', { enabled: mobile, configuration: mobile ? 'mobile' : 'desktop' })
  }

  async screenshot(file: string) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'))
    return file
  }

  /* ---------- 输入 ---------- */

  async type(text: string) {
    for (const ch of text) {
      await this.send('Input.insertText', { text: ch })
      await sleep(15)
    }
  }

  async key(key: string, opts: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) {
    const codes: Record<string, [string, number]> = {
      Enter: ['Enter', 13],
      Escape: ['Escape', 27],
      Tab: ['Tab', 9],
      Backspace: ['Backspace', 8],
      ArrowDown: ['ArrowDown', 40],
      ArrowUp: ['ArrowUp', 38],
      ArrowLeft: ['ArrowLeft', 37],
      ArrowRight: ['ArrowRight', 39],
      Home: ['Home', 36],
      End: ['End', 35],
    }
    let code = codes[key]?.[0]
    let vk = codes[key]?.[1]
    if (!code) {
      code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key
      vk = key.toUpperCase().charCodeAt(0)
    }
    const modifiers = (opts.alt ? 1 : 0) | (opts.ctrl ? 2 : 0) | (opts.shift ? 8 : 0)
    const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers }
    const text = key === 'Enter' ? '\r' : undefined
    await this.send('Input.dispatchKeyEvent', { type: text && !opts.ctrl ? 'keyDown' : 'rawKeyDown', ...base, text: opts.ctrl ? undefined : text })
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
    await sleep(40)
  }

  private pressed = false

  async mouse(type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', x: number, y: number, clickCount = 1) {
    if (type === 'mousePressed') this.pressed = true
    if (type === 'mouseReleased') this.pressed = false
    // 按住左键拖动时，移动事件也要带上左键，浏览器才会当成拖选
    const held = type === 'mousePressed' || (type === 'mouseMoved' && this.pressed)
    await this.send('Input.dispatchMouseEvent', {
      type,
      x,
      y,
      button: type === 'mouseMoved' && !this.pressed ? 'none' : 'left',
      buttons: held ? 1 : 0,
      clickCount,
    })
  }

  /** 把元素滚到屏幕中间，返回它的中心点（expr 是页面里求出这个元素的表达式） */
  async center(expr: string): Promise<{ x: number; y: number }> {
    const r = await this.eval(
      `(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } })()`,
    )
    if (!r) throw new Error(`找不到元素：${expr}`)
    await sleep(80)
    return r
  }

  async click(x: number, y: number, clickCount = 1) {
    await this.mouse('mouseMoved', x, y)
    await this.mouse('mousePressed', x, y, clickCount)
    await this.mouse('mouseReleased', x, y, clickCount)
    await sleep(60)
  }

  /** 点一个元素的中心（selector 在页面里 querySelector）。浮层里的按钮不滚动，免得浮层跟着跑 */
  async clickSelector(selector: string, scroll = false) {
    if (scroll) await this.center(`document.querySelector(${JSON.stringify(selector)})`)
    const box = await this.rect(selector)
    if (!box) throw new Error(`找不到 ${selector}`)
    await this.click(box.x + box.width / 2, box.y + box.height / 2)
    return box
  }

  async rect(selector: string): Promise<{ x: number; y: number; width: number; height: number } | null> {
    return this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } })()`)
  }

  async tap(x: number, y: number) {
    await this.send('Input.synthesizeTapGesture', { x, y, duration: 50, tapCount: 1, gestureSourceType: 'touch' })
    await sleep(120)
  }

  close() {
    try {
      this.ws.close()
    } catch {
      /* 忽略 */
    }
  }
}

export async function launchEdge(port = 9333): Promise<{ child: ChildProcess; page: Page; profile: string }> {
  if (!fs.existsSync(EDGE)) throw new Error(`找不到 Edge：${EDGE}`)
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wr-edge-'))
  const child = spawn(
    EDGE,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-sync',
      '--disable-features=msEdgeSidebarV2,msImplicitSignin,Translate',
      '--window-size=1280,900',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )
  let target: any = null
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(150)
    try {
      const list = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as any[]
      target = list.find((t) => t.type === 'page')
    } catch {
      /* 还没起来 */
    }
  }
  if (!target) {
    killTree(child)
    throw new Error('Edge 没有启动起来')
  }
  const page = await Page.connect(target.webSocketDebuggerUrl)
  await page.init()
  return { child, page, profile }
}
