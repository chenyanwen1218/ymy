// 生成「示例笔记本」：两页手写（闭包的学习笔记、作用域链的小图），用网站真正的 exportInk 在无窗口的 Edge 里导出，
// 写进 docs/public/ink/notebooks/sample-notebook/ 和 docs/data/notebooks/sample-notebook.yml。
// 手写的笔迹由 font.mjs 里的单线字形加上抖动、倾斜、压感算出来，每次生成都一样。
//
// 用法：先开本地开发服务器 npx vitepress dev docs --port 4193 --strictPort，然后
//   node scripts/notebook-sample/make.mjs [http://localhost:4193/]
// （本地的网站前缀是 /；只有 GitHub Actions 构建时才设 BASE_PATH=/ymy）
// 手写核心（ink/core）改了画法以后重新跑一次，示例的文件就和网站上导出的一样了。
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPages, SLUG } from './pages.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const BASE = (process.argv[2] || 'http://localhost:4193/').replace(/\/*$/, '/')
const sitePath = new URL(BASE).pathname // /ymy/

const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((p) => fs.existsSync(p))
const PORT = 9353
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-nb-sample-'))
const proc = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, '--no-first-run', '--disable-extensions', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const cleanup = () => {
  try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }) } catch {}
  try { fs.rmSync(userDir, { recursive: true, force: true }) } catch {}
}
process.on('exit', cleanup)

async function getJSON(url) {
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(url); if (r.ok) return await r.json() } catch {}
    await sleep(250)
  }
  throw new Error('连不上无窗口的 Edge')
}
const target = (await getJSON(`http://127.0.0.1:${PORT}/json/list`)).find((t) => t.type === 'page')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
let seq = 0
const pending = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? rej(new Error(m.error.message)) : res(m.result)
  }
})
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })) })
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}

await send('Page.enable')
await send('Page.navigate', { url: BASE })
await sleep(4000)

const { notebook, pages } = buildPages()
const outDir = path.join(ROOT, 'docs/public/ink/notebooks', SLUG)
fs.mkdirSync(outDir, { recursive: true })

for (const page of pages) {
  const result = await evaluate(`(async () => {
    const { exportInk } = await import(${JSON.stringify(sitePath + '.vitepress/theme/ink/core/export.ts')})
    const { normalizeDoc } = await import(${JSON.stringify(sitePath + '.vitepress/theme/ink/core/doc.ts')})
    // 和网站读仓库里的文件一样先检查一遍：有东西被去掉说明示例写得不对
    const raw = ${JSON.stringify(page.doc)}
    const doc = normalizeDoc(raw)
    if (doc.items.length !== raw.items.length) throw new Error('第 ${page.n} 页有 ' + (raw.items.length - doc.items.length) + ' 样东西没通过检查')
    const out = await exportInk(doc, { resolveImage: async () => null, title: ${JSON.stringify(page.title)} })
    const b64 = async (blob) => {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let s = ''
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return btoa(s)
    }
    return {
      json: out.json,
      svg: out.svg,
      preview: { ext: out.preview.ext, data: await b64(out.preview.blob), width: out.preview.width, height: out.preview.height },
      thumb: { ext: out.thumb.ext, data: await b64(out.thumb.blob) }
    }
  })()`)
  const base = path.join(outDir, page.id)
  fs.writeFileSync(`${base}.json`, result.json)
  fs.writeFileSync(`${base}.svg`, result.svg)
  fs.writeFileSync(`${base}.${result.preview.ext}`, Buffer.from(result.preview.data, 'base64'))
  fs.writeFileSync(`${base}-thumb.${result.thumb.ext}`, Buffer.from(result.thumb.data, 'base64'))
  page.entry.preview = `/ink/notebooks/${SLUG}/${page.id}.${result.preview.ext}`
  page.entry.thumb = `/ink/notebooks/${SLUG}/${page.id}-thumb.${result.thumb.ext}`
  console.log(`第 ${page.n} 页：json ${result.json.length} 字，svg ${result.svg.length} 字，整页 ${result.preview.ext} ${result.preview.width}×${result.preview.height}`)
}

// 笔记本的数据文件：用网站自己的写法（notebookYaml.ts）写，和博主在网页上改出来的一模一样
const yaml = await evaluate(`(async () => {
  const { notebookToYaml } = await import(${JSON.stringify(sitePath + '.vitepress/theme/components/notebooks/notebookYaml.ts')})
  return notebookToYaml(${JSON.stringify({ ...notebook, pages: pages.map((p) => p.entry) })})
})()`)
fs.mkdirSync(path.join(ROOT, 'docs/data/notebooks'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'docs/data/notebooks', `${SLUG}.yml`), yaml)
console.log('写好了', path.join('docs/data/notebooks', `${SLUG}.yml`))

ws.close()
cleanup()
process.exit(0)
