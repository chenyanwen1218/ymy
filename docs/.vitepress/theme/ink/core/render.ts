/*
 * 把一页手写画出来：画到 canvas 上（编辑器、导出图片），或者写成 SVG（网站上显示）。
 * 画的顺序固定分层（见 types.ts 的 InkDoc）：纸 → 图片 → 荧光笔 → 文字框 → 其他笔迹和形状 → 胶带。
 * 「手写核心」模块负责实现，不要改导出的函数名和参数；可以加新的导出。
 */
import type { ImageItem, InkDoc, InkItem, Paper, ShapeItem, StrokeItem, TapeItem, TextItem } from '../types'
import { HIGHLIGHTER_OPACITY, strokePathData } from './stroke'

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface DrawOptions {
  /** 页面单位 → 画布像素 */
  scale: number
  /** 已经加载好的图片，键是 ImageItem.src；没有的先画一个灰框 */
  images?: Map<string, CanvasImageSource>
  /** 不画这些（编辑器里正在拖动的东西） */
  skip?: Set<string>
  /** 胶带的不透明度。网站上、导出的图片里是 1；编辑器里调低一点，能看见胶带下面写了什么 */
  tapeOpacity?: number
  /** 画不画纸，默认画 */
  paper?: boolean
}

/** 文字框用的字体（导出的 SVG 在 <img> 里显示时用不了网页字体，只能用系统字体） */
export const INK_FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif'
/** 文字的行高是字号的几倍 */
export const TEXT_LINE_HEIGHT = 1.4
/** 横线、方格、点阵的间距（页面单位） */
export const PAPER_GAP = 40

/** 哪一层：数字小的先画（在下面） */
export function layerOf(item: InkItem): number {
  switch (item.type) {
    case 'image':
      return 0
    case 'stroke':
      return item.pen === 'highlighter' ? 1 : 3
    case 'text':
      return 2
    case 'shape':
      return 3
    case 'tape':
      return 4
  }
}

/** 按画的顺序排好（同一层里保持原来的先后） */
export function sortByLayer(items: InkItem[]): InkItem[] {
  return items
    .map((item, i) => ({ item, i, l: layerOf(item) }))
    .sort((a, b) => a.l - b.l || a.i - b.i)
    .map((x) => x.item)
}

/* ---------- 颜色 ---------- */

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1, 7), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

/** 纸上横线、格子的颜色：浅色纸上用淡淡的灰蓝，深色纸上用淡淡的白 */
export function paperLineColor(paper: Paper): string {
  return luminance(paper.color) > 0.4 ? 'rgba(70, 90, 120, 0.18)' : 'rgba(255, 255, 255, 0.16)'
}

/* ---------- 文字换行 ---------- */

type Measure = (text: string, fontSize: number) => number

let measureCtx: Ctx2D | null | undefined
function defaultMeasure(): Measure {
  if (measureCtx === undefined) {
    measureCtx = null
    try {
      if (typeof OffscreenCanvas !== 'undefined') measureCtx = new OffscreenCanvas(1, 1).getContext('2d')
      else if (typeof document !== 'undefined') measureCtx = document.createElement('canvas').getContext('2d')
    } catch {
      measureCtx = null
    }
  }
  const ctx = measureCtx
  if (ctx) {
    return (text, size) => {
      ctx.font = `${size}px ${INK_FONT}`
      return ctx.measureText(text).width
    }
  }
  // 没有 canvas（例如在 Node 里）：汉字按一个字号宽，其他按半个
  return (text, size) => [...text].reduce((w, ch) => w + (/[⺀-￿]/.test(ch) ? size : size * 0.55), 0)
}

/** 按文字框的宽度把文字分成一行一行（遇到换行符一定换行；英文单词尽量不从中间断开） */
export function wrapText(text: string, width: number, fontSize: number, measure: Measure = defaultMeasure()): string[] {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    const tokens = para.match(/[A-Za-z0-9'’\-.,!?:;]+|\s+|./gu) ?? []
    for (const tok of tokens) {
      const next = line + tok
      if (line && measure(next, fontSize) > width) {
        lines.push(line.trimEnd())
        line = tok.trimStart()
        // 一个词比整行还宽：按字拆开
        while (line && measure(line, fontSize) > width && line.length > 1) {
          let cut = line.length - 1
          while (cut > 1 && measure(line.slice(0, cut), fontSize) > width) cut--
          lines.push(line.slice(0, cut))
          line = line.slice(cut)
        }
      } else {
        line = next
      }
    }
    lines.push(line)
  }
  return lines
}

/* ---------- 胶带的形状 ---------- */

/** 胶带的四个角 [x, y, x, y, ...]（沿着起点到终点的中线，左右各一半宽） */
export function tapeCorners(t: Pick<TapeItem, 'x1' | 'y1' | 'x2' | 'y2' | 'width'>): number[] {
  const dx = t.x2 - t.x1
  const dy = t.y2 - t.y1
  const len = Math.hypot(dx, dy) || 1
  const nx = (-dy / len) * (t.width / 2)
  const ny = (dx / len) * (t.width / 2)
  return [t.x1 + nx, t.y1 + ny, t.x2 + nx, t.y2 + ny, t.x2 - nx, t.y2 - ny, t.x1 - nx, t.y1 - ny]
}

/* ---------- canvas ---------- */

function drawPaperPattern(ctx: Ctx2D, doc: InkDoc, s: number) {
  const { width: w, height: h, paper } = doc
  ctx.fillStyle = paper.color
  ctx.fillRect(0, 0, w * s, h * s)
  if (paper.kind === 'blank') return
  const g = PAPER_GAP
  ctx.save()
  ctx.strokeStyle = paperLineColor(paper)
  ctx.fillStyle = paperLineColor(paper)
  ctx.lineWidth = Math.max(1, 1.2 * s)
  ctx.beginPath()
  if (paper.kind === 'lined') {
    for (let y = g * 3; y < h; y += g) {
      ctx.moveTo(0, y * s)
      ctx.lineTo(w * s, y * s)
    }
    ctx.stroke()
  } else if (paper.kind === 'grid') {
    for (let x = g; x < w; x += g) {
      ctx.moveTo(x * s, 0)
      ctx.lineTo(x * s, h * s)
    }
    for (let y = g; y < h; y += g) {
      ctx.moveTo(0, y * s)
      ctx.lineTo(w * s, y * s)
    }
    ctx.stroke()
  } else {
    const r = Math.max(1, 2 * s)
    for (let x = g; x < w; x += g) for (let y = g; y < h; y += g) {
      ctx.moveTo(x * s + r, y * s)
      ctx.arc(x * s, y * s, r, 0, Math.PI * 2)
    }
    ctx.globalAlpha = 1.6
    ctx.fill()
  }
  ctx.restore()
}

/** 只画纸 */
export function drawPaper(ctx: Ctx2D, doc: InkDoc, scale: number) {
  drawPaperPattern(ctx, doc, scale)
}

function drawStroke(ctx: Ctx2D, it: StrokeItem, s: number) {
  ctx.save()
  ctx.scale(s, s)
  ctx.fillStyle = it.color
  if (it.pen === 'highlighter') ctx.globalAlpha = HIGHLIGHTER_OPACITY
  ctx.fill(new Path2D(strokePathData(it)))
  ctx.restore()
}

function shapePath(it: ShapeItem): Path2D {
  const p = new Path2D()
  const pts = it.points
  if (it.shape === 'ellipse') {
    const [cx, cy, rx, ry, rot = 0] = pts
    p.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), (rot * Math.PI) / 180, 0, Math.PI * 2)
    return p
  }
  if (it.shape === 'line' || it.shape === 'arrow') {
    const [x1, y1, x2, y2] = pts
    p.moveTo(x1, y1)
    p.lineTo(x2, y2)
    if (it.shape === 'arrow') {
      const a = Math.atan2(y2 - y1, x2 - x1)
      const len = Math.max(it.size * 4, 18)
      for (const da of [Math.PI - 0.5, Math.PI + 0.5]) {
        p.moveTo(x2, y2)
        p.lineTo(x2 + Math.cos(a + da) * len, y2 + Math.sin(a + da) * len)
      }
    }
    return p
  }
  for (let i = 0; i + 1 < pts.length; i += 2) (i ? p.lineTo(pts[i], pts[i + 1]) : p.moveTo(pts[i], pts[i + 1]))
  p.closePath()
  return p
}

function drawShape(ctx: Ctx2D, it: ShapeItem, s: number) {
  ctx.save()
  ctx.scale(s, s)
  const path = shapePath(it)
  if (it.fill && it.shape !== 'line' && it.shape !== 'arrow') {
    ctx.fillStyle = it.fill
    ctx.fill(path)
  }
  ctx.strokeStyle = it.color
  ctx.lineWidth = it.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke(path)
  ctx.restore()
}

function drawImage(ctx: Ctx2D, it: ImageItem, s: number, images?: Map<string, CanvasImageSource>) {
  ctx.save()
  ctx.scale(s, s)
  const cx = it.x + it.width / 2
  const cy = it.y + it.height / 2
  ctx.translate(cx, cy)
  if (it.rotation) ctx.rotate((it.rotation * Math.PI) / 180)
  const img = images?.get(it.src)
  if (img) ctx.drawImage(img, -it.width / 2, -it.height / 2, it.width, it.height)
  else {
    ctx.fillStyle = 'rgba(120, 120, 140, 0.15)'
    ctx.fillRect(-it.width / 2, -it.height / 2, it.width, it.height)
  }
  ctx.restore()
}

function drawText(ctx: Ctx2D, it: TextItem, s: number) {
  ctx.save()
  ctx.scale(s, s)
  ctx.fillStyle = it.color
  ctx.font = `${it.fontSize}px ${INK_FONT}`
  ctx.textBaseline = 'top'
  const lh = it.fontSize * TEXT_LINE_HEIGHT
  const measure: Measure = (t, size) => {
    ctx.font = `${size}px ${INK_FONT}`
    return ctx.measureText(t).width
  }
  wrapText(it.text, it.width, it.fontSize, measure).forEach((line, i) => {
    ctx.fillText(line, it.x, it.y + i * lh + (lh - it.fontSize) / 2)
  })
  ctx.restore()
}

function drawTape(ctx: Ctx2D, it: TapeItem, s: number, opacity: number) {
  const c = tapeCorners(it)
  ctx.save()
  ctx.scale(s, s)
  ctx.globalAlpha = opacity
  const p = new Path2D()
  for (let i = 0; i < c.length; i += 2) (i ? p.lineTo(c[i], c[i + 1]) : p.moveTo(c[i], c[i + 1]))
  p.closePath()
  ctx.fillStyle = it.color
  ctx.fill(p)
  if (it.pattern && it.pattern !== 'solid') {
    ctx.clip(p)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'
    const minX = Math.min(c[0], c[2], c[4], c[6])
    const maxX = Math.max(c[0], c[2], c[4], c[6])
    const minY = Math.min(c[1], c[3], c[5], c[7])
    const maxY = Math.max(c[1], c[3], c[5], c[7])
    const g = 16
    if (it.pattern === 'stripes') {
      ctx.beginPath()
      for (let x = minX - (maxY - minY); x < maxX; x += g) {
        ctx.moveTo(x, maxY)
        ctx.lineTo(x + (maxY - minY), minY)
      }
      ctx.lineWidth = g / 2
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)'
      ctx.stroke()
    } else if (it.pattern === 'grid') {
      ctx.beginPath()
      for (let x = minX; x < maxX; x += g) ctx.rect(x, minY, 2, maxY - minY)
      for (let y = minY; y < maxY; y += g) ctx.rect(minX, y, maxX - minX, 2)
      ctx.fill()
    } else {
      ctx.beginPath()
      for (let x = minX; x < maxX; x += g) for (let y = minY; y < maxY; y += g) {
        ctx.moveTo(x + 3, y)
        ctx.arc(x, y, 3, 0, Math.PI * 2)
      }
      ctx.fill()
    }
  }
  ctx.restore()
}

/** 画一样东西（不管分层，调用方自己排好顺序） */
export function drawItem(ctx: Ctx2D, item: InkItem, opts: DrawOptions) {
  const s = opts.scale
  switch (item.type) {
    case 'stroke':
      return drawStroke(ctx, item, s)
    case 'shape':
      return drawShape(ctx, item, s)
    case 'image':
      return drawImage(ctx, item, s, opts.images)
    case 'text':
      return drawText(ctx, item, s)
    case 'tape':
      return drawTape(ctx, item, s, opts.tapeOpacity ?? 1)
  }
}

/** 按分层顺序画一批东西 */
export function drawItems(ctx: Ctx2D, items: InkItem[], opts: DrawOptions) {
  for (const item of sortByLayer(items)) if (!opts.skip?.has(item.id)) drawItem(ctx, item, opts)
}

/** 画整页：纸 + 所有东西。画布左上角就是页面左上角 */
export function drawDoc(ctx: Ctx2D, doc: InkDoc, opts: DrawOptions) {
  if (opts.paper !== false) drawPaperPattern(ctx, doc, opts.scale)
  drawItems(ctx, doc.items, opts)
}

/* ---------- SVG ---------- */

const r1 = (n: number) => String(Math.round(n * 10) / 10)
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function svgPaper(doc: InkDoc): { defs: string; body: string } {
  const { width: w, height: h, paper } = doc
  const g = PAPER_GAP
  const color = paperLineColor(paper)
  let defs = ''
  let fill = ''
  if (paper.kind === 'lined' || paper.kind === 'grid') {
    // 横线从第 3 格开始（上面留出写标题的地方），方格铺满整页
    let d = ''
    for (let y = paper.kind === 'lined' ? g * 3 : g; y < h; y += g) d += `M0 ${y}H${w}`
    if (paper.kind === 'grid') for (let x = g; x < w; x += g) d += `M${x} 0V${h}`
    fill = `<path d="${d}" stroke="${color}" stroke-width="1.2" fill="none"/>`
  } else if (paper.kind === 'dotted') {
    defs = `<pattern id="ink-paper" width="${g}" height="${g}" patternUnits="userSpaceOnUse"><circle cx="${g}" cy="${g}" r="2" fill="${color}"/></pattern>`
    fill = `<rect width="${w}" height="${h}" fill="url(#ink-paper)"/>`
  }
  return { defs, body: `<rect width="${w}" height="${h}" fill="${paper.color}"/>${fill}` }
}

function svgShape(it: ShapeItem): string {
  const common = `stroke="${it.color}" stroke-width="${r1(it.size)}" stroke-linecap="round" stroke-linejoin="round"`
  const pts = it.points
  if (it.shape === 'ellipse') {
    const [cx, cy, rx, ry, rot = 0] = pts
    return `<ellipse cx="${r1(cx)}" cy="${r1(cy)}" rx="${r1(Math.abs(rx))}" ry="${r1(Math.abs(ry))}"${rot ? ` transform="rotate(${r1(rot)} ${r1(cx)} ${r1(cy)})"` : ''} fill="${it.fill ?? 'none'}" ${common}/>`
  }
  if (it.shape === 'line' || it.shape === 'arrow') {
    const [x1, y1, x2, y2] = pts
    let d = `M${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}`
    if (it.shape === 'arrow') {
      const a = Math.atan2(y2 - y1, x2 - x1)
      const len = Math.max(it.size * 4, 18)
      for (const da of [Math.PI - 0.5, Math.PI + 0.5]) d += `M${r1(x2)} ${r1(y2)}L${r1(x2 + Math.cos(a + da) * len)} ${r1(y2 + Math.sin(a + da) * len)}`
    }
    return `<path d="${d}" fill="none" ${common}/>`
  }
  const list = []
  for (let i = 0; i + 1 < pts.length; i += 2) list.push(`${r1(pts[i])},${r1(pts[i + 1])}`)
  return `<polygon points="${list.join(' ')}" fill="${it.fill ?? 'none'}" ${common}/>`
}

function svgImage(it: ImageItem): string {
  const cx = it.x + it.width / 2
  const cy = it.y + it.height / 2
  return `<image href="${esc(it.src)}" x="${r1(it.x)}" y="${r1(it.y)}" width="${r1(it.width)}" height="${r1(it.height)}" preserveAspectRatio="none"${it.rotation ? ` transform="rotate(${r1(it.rotation)} ${r1(cx)} ${r1(cy)})"` : ''}/>`
}

function svgText(it: TextItem, measure: Measure): string {
  const lh = it.fontSize * TEXT_LINE_HEIGHT
  const lines = wrapText(it.text, it.width, it.fontSize, measure)
  const spans = lines
    .map((line, i) => `<tspan x="${r1(it.x)}" y="${r1(it.y + i * lh + lh / 2)}">${esc(line) || ' '}</tspan>`)
    .join('')
  return `<text font-size="${r1(it.fontSize)}" fill="${it.color}" dominant-baseline="central" xml:space="preserve">${spans}</text>`
}

function svgTape(it: TapeItem): string {
  const c = tapeCorners(it)
  const pts = []
  for (let i = 0; i < c.length; i += 2) pts.push(`${r1(c[i])},${r1(c[i + 1])}`)
  const poly = pts.join(' ')
  const pattern = it.pattern && it.pattern !== 'solid' ? `<polygon points="${poly}" fill="url(#ink-tape-${it.pattern})"/>` : ''
  return `<g class="ink-tape" data-id="${esc(it.id)}"><polygon points="${poly}" fill="${it.color}"/>${pattern}</g>`
}

const TAPE_PATTERNS =
  '<pattern id="ink-tape-stripes" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="16" fill="#fff" fill-opacity=".35"/></pattern>' +
  '<pattern id="ink-tape-grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 0H16M0 0V16" stroke="#fff" stroke-opacity=".35" stroke-width="2"/></pattern>' +
  '<pattern id="ink-tape-dots" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="8" cy="8" r="3" fill="#fff" fill-opacity=".35"/></pattern>'

/**
 * 整页写成 SVG 文字。
 * - 图片的地址原样写（例如 /ink/images/a.webp，不带网站前缀），显示的地方自己加上前缀
 * - 胶带都在最上面的 <g class="ink-tapes"> 里，每条是 <g class="ink-tape" data-id="...">，网站上点它揭开
 * - 文字按导出时这台设备的字体换行
 */
export function renderSvg(doc: InkDoc, opts: { title?: string } = {}): string {
  const measure = defaultMeasure()
  const paper = svgPaper(doc)
  const items = sortByLayer(doc.items)
  const body: string[] = []
  const tapes: string[] = []
  for (const it of items) {
    switch (it.type) {
      case 'stroke':
        body.push(`<path d="${strokePathData(it)}" fill="${it.color}"${it.pen === 'highlighter' ? ` fill-opacity="${HIGHLIGHTER_OPACITY}"` : ''}/>`)
        break
      case 'shape':
        body.push(svgShape(it))
        break
      case 'image':
        body.push(svgImage(it))
        break
      case 'text':
        body.push(svgText(it, measure))
        break
      case 'tape':
        tapes.push(svgTape(it))
        break
    }
  }
  const title = opts.title ? `<title>${esc(opts.title)}</title>` : ''
  const hasTapes = tapes.length > 0
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${doc.width} ${doc.height}" width="${doc.width}" height="${doc.height}" font-family='${INK_FONT}'>` +
    title +
    `<defs>${paper.defs}${hasTapes ? TAPE_PATTERNS : ''}</defs>` +
    paper.body +
    `<g class="ink-content">${body.join('')}</g>` +
    (hasTapes ? `<g class="ink-tapes">${tapes.join('')}</g>` : '') +
    '</svg>'
  )
}
