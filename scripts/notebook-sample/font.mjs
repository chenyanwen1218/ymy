// 示例笔记本用的「手写」：一套单线字形（只有示例里用到的字母、数字和符号），
// 写的时候每个字随机歪一点、大小高低差一点、笔画轻轻抖，压力两头轻中间重，看起来像拿笔写的。
// 坐标以字号为 1：基线 y = 0，往下是正；小写字母高 0.5，带竖的字母高 0.8，往下伸的到 0.28。

/** 固定种子的随机数，每次生成都一样 */
export function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rad = (d) => (d * Math.PI) / 180
/** 椭圆弧，角度从 a0 走到 a1（度，0 是右边，90 是下边） */
function arc(cx, cy, rx, ry, a0, a1) {
  const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 10))
  const pts = []
  for (let i = 0; i <= n; i++) {
    const a = rad(a0 + ((a1 - a0) * i) / n)
    pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)])
  }
  return pts
}
/** 折线 */
function L(...xy) {
  const pts = []
  for (let i = 0; i < xy.length; i += 2) pts.push([xy[i], xy[i + 1]])
  return pts
}
/** 圆滑的曲线（Catmull-Rom） */
function S(...xy) {
  const p = L(...xy)
  const out = []
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)]
    const p1 = p[i]
    const p2 = p[i + 1]
    const p3 = p[Math.min(p.length - 1, i + 2)]
    for (let k = 0; k < 8; k++) {
      const t = k / 8
      const t2 = t * t
      const t3 = t2 * t
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      ])
    }
  }
  out.push(p[p.length - 1])
  return out
}
/** 一个点（很短的一笔） */
const dot = (x, y) => L(x, y, x + 0.008, y + 0.012)
/** 几段接成一笔 */
const J = (...parts) => parts.flat()

/** 字形：w 是字宽，s 是笔画（每一笔是一串点） */
export const GLYPHS = {
  a: { w: 0.52, s: [arc(0.22, -0.25, 0.19, 0.25, -30, -350), L(0.42, -0.5, 0.42, -0.05, 0.47, 0)] },
  b: { w: 0.5, s: [L(0.07, -0.8, 0.07, 0), arc(0.26, -0.25, 0.19, 0.25, 200, 520)] },
  c: { w: 0.44, s: [arc(0.23, -0.25, 0.2, 0.25, -35, -325)] },
  e: { w: 0.47, s: [J(L(0.05, -0.25, 0.41, -0.25), arc(0.23, -0.25, 0.19, 0.25, -2, -320))] },
  f: { w: 0.34, s: [J(arc(0.25, -0.66, 0.1, 0.12, -30, -180), L(0.15, -0.66, 0.15, 0)), L(0.03, -0.47, 0.3, -0.47)] },
  g: { w: 0.5, s: [arc(0.21, -0.25, 0.18, 0.25, -30, -350), J(L(0.4, -0.48, 0.4, 0.12), arc(0.22, 0.12, 0.18, 0.15, 0, 160))] },
  h: { w: 0.5, s: [L(0.07, -0.8, 0.07, 0), J(arc(0.25, -0.3, 0.18, 0.2, 180, 360), L(0.43, -0.3, 0.43, 0))] },
  i: { w: 0.2, s: [L(0.08, -0.48, 0.08, -0.02), dot(0.08, -0.68)] },
  l: { w: 0.2, s: [J(L(0.08, -0.8, 0.08, -0.06), arc(0.14, -0.06, 0.06, 0.06, 180, 90))] },
  n: { w: 0.5, s: [L(0.07, -0.5, 0.07, 0), J(arc(0.25, -0.3, 0.18, 0.2, 180, 360), L(0.43, -0.3, 0.43, 0))] },
  o: { w: 0.48, s: [arc(0.24, -0.25, 0.2, 0.25, -100, -455)] },
  p: { w: 0.5, s: [L(0.07, -0.5, 0.07, 0.28), arc(0.26, -0.25, 0.19, 0.25, 200, 520)] },
  r: { w: 0.34, s: [L(0.07, -0.5, 0.07, 0), arc(0.22, -0.28, 0.15, 0.2, 180, 300)] },
  s: { w: 0.4, s: [J(arc(0.2, -0.375, 0.15, 0.125, -25, -270), arc(0.2, -0.125, 0.16, 0.125, -90, 150))] },
  t: { w: 0.34, s: [J(L(0.15, -0.72, 0.15, -0.08), arc(0.23, -0.08, 0.08, 0.08, 180, 90)), L(0.03, -0.48, 0.31, -0.48)] },
  u: { w: 0.5, s: [J(L(0.07, -0.5, 0.07, -0.2), arc(0.25, -0.2, 0.18, 0.2, 180, 0), L(0.43, -0.2, 0.43, -0.5)), L(0.43, -0.5, 0.43, 0)] },
  x: { w: 0.44, s: [L(0.05, -0.5, 0.39, 0), L(0.39, -0.5, 0.05, 0)] },
  A: { w: 0.62, s: [L(0.04, 0, 0.31, -0.72, 0.58, 0), L(0.15, -0.26, 0.47, -0.26)] },
  C: { w: 0.6, s: [arc(0.33, -0.36, 0.28, 0.36, -38, -322)] },
  Q: { w: 0.66, s: [arc(0.33, -0.36, 0.29, 0.36, -95, -460), L(0.38, -0.14, 0.62, 0.05)] },
  S: { w: 0.52, s: [J(arc(0.26, -0.54, 0.2, 0.18, -25, -270), arc(0.26, -0.18, 0.22, 0.18, -90, 150))] },
  0: { w: 0.48, s: [arc(0.24, -0.36, 0.19, 0.36, -95, -460)] },
  1: { w: 0.3, s: [L(0.04, -0.56, 0.18, -0.72, 0.18, 0)] },
  2: { w: 0.48, s: [J(arc(0.23, -0.52, 0.19, 0.2, 200, 395), L(0.386, -0.405, 0.04, 0, 0.45, 0))] },
  3: { w: 0.46, s: [J(arc(0.21, -0.54, 0.17, 0.18, 215, 450), arc(0.21, -0.18, 0.2, 0.18, -90, 150))] },
  '(': { w: 0.26, s: [arc(0.27, -0.3, 0.17, 0.52, -122, -238)] },
  ')': { w: 0.26, s: [arc(-0.01, -0.3, 0.17, 0.52, -58, 58)] },
  '{': { w: 0.32, s: [S(0.26, -0.76, 0.17, -0.72, 0.16, -0.45, 0.07, -0.3, 0.16, -0.15, 0.17, 0.1, 0.26, 0.14)] },
  '}': { w: 0.32, s: [S(0.06, -0.76, 0.15, -0.72, 0.16, -0.45, 0.25, -0.3, 0.16, -0.15, 0.15, 0.1, 0.06, 0.14)] },
  '=': { w: 0.42, s: [L(0.05, -0.34, 0.37, -0.34), L(0.05, -0.16, 0.37, -0.16)] },
  '+': { w: 0.42, s: [L(0.05, -0.25, 0.37, -0.25), L(0.21, -0.42, 0.21, -0.08)] },
  '>': { w: 0.38, s: [L(0.05, -0.45, 0.33, -0.25, 0.05, -0.05)] },
  '/': { w: 0.32, s: [L(0.28, -0.76, 0.04, 0.08)] },
  ':': { w: 0.18, s: [dot(0.09, -0.4), dot(0.09, -0.06)] },
  '?': { w: 0.42, s: [J(arc(0.21, -0.56, 0.16, 0.17, 195, 430), L(0.265, -0.4, 0.21, -0.22)), dot(0.21, -0.03)] },
  '!': { w: 0.18, s: [L(0.09, -0.75, 0.09, -0.22), dot(0.09, -0.03)] },
  '.': { w: 0.16, s: [dot(0.08, -0.03)] },
  ',': { w: 0.16, s: [L(0.09, -0.05, 0.06, 0.08)] },
  ' ': { w: 0.28, s: [] }
}

/** 按弧长重新取点，相邻两点相距 step（页面单位） */
function resample(pts, step) {
  if (pts.length < 2) return pts
  const out = [pts[0]]
  let carry = 0
  for (let i = 1; i < pts.length; i++) {
    let [x0, y0] = pts[i - 1]
    const [x1, y1] = pts[i]
    let seg = Math.hypot(x1 - x0, y1 - y0)
    if (!seg) continue
    let pos = step - carry
    while (pos <= seg) {
      const t = pos / seg
      out.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t])
      pos += step
    }
    carry = seg - (pos - step)
  }
  const last = pts[pts.length - 1]
  const tail = out[out.length - 1]
  if (Math.hypot(last[0] - tail[0], last[1] - tail[1]) > step * 0.3) out.push(last)
  return out
}

const r1 = (n) => Math.round(n * 10) / 10
const r2 = (n) => Math.round(n * 100) / 100

/**
 * 写一行字，返回笔迹（StrokeItem 的 points 等）和这一行占的范围。
 * opts：size 字号，pen、color、width 笔的粗细，slant 往右斜多少，jitter 抖动的程度，seed 随机种子，id 起名字用的函数
 */
export function write(text, x, baseline, opts) {
  const { size, pen = 'ball', color = '#2f2a44', width = 3.4, slant = 0.14, jitter = 1, seed = 1, id } = opts
  const rand = rng(seed)
  const jit = (amp) => (rand() * 2 - 1) * amp * jitter
  const strokes = []
  let cx = x
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const ch of text) {
    const g = GLYPHS[ch]
    if (!g) throw new Error(`示例的手写字形里没有「${ch}」`)
    const scale = size * (1 + jit(0.035))
    const dy = jit(0.018) * size
    const rot = rad(jit(1.6))
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    for (const stroke of g.s) {
      // 每一笔轻轻抖：低频的小起伏
      const phase = rand() * Math.PI * 2
      const amp = 0.012 * jitter
      const pts = stroke.map(([gx, gy], i) => {
        const t = i / Math.max(1, stroke.length - 1)
        const wob = Math.sin(phase + t * Math.PI * 2) * amp
        const lx = (gx + wob) * scale
        const ly = (gy + wob * 0.6) * scale
        // 字转一点点，再整体往右斜
        const rx = lx * cos - ly * sin
        const ry = lx * sin + ly * cos
        return [cx + rx - ry * slant, baseline + dy + ry]
      })
      const dense = resample(pts, Math.max(1.6, size * 0.045))
      const flat = []
      dense.forEach(([px, py], i) => {
        const t = i / Math.max(1, dense.length - 1)
        const p = 0.42 + 0.26 * Math.sin(Math.PI * t) + jit(0.05)
        flat.push(r1(px), r1(py), r2(Math.min(0.95, Math.max(0.2, p))))
        minX = Math.min(minX, px)
        maxX = Math.max(maxX, px)
        minY = Math.min(minY, py)
        maxY = Math.max(maxY, py)
      })
      strokes.push({ type: 'stroke', id: id(), pen, color, size: width, points: flat })
    }
    cx += (g.w + 0.04 + jit(0.02)) * size
  }
  return { strokes, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY }, end: cx }
}

/** 一条手画的线（荧光笔、下划线、小涂鸦），在 pts 上加一点抖动和压感 */
export function scribble(pts, opts) {
  const { pen = 'highlighter', color, width, seed = 7, id, step = 4, wobble = 1.5 } = opts
  const rand = rng(seed)
  const dense = resample(S(...pts.flat()), step)
  const flat = []
  dense.forEach(([x, y], i) => {
    const t = i / Math.max(1, dense.length - 1)
    flat.push(r1(x + (rand() * 2 - 1) * wobble * 0.3), r1(y + Math.sin(t * Math.PI * 3) * wobble), r2(pen === 'highlighter' ? 0.5 : 0.4 + 0.3 * Math.sin(Math.PI * t)))
  })
  return { type: 'stroke', id: id(), pen, color, size: width, points: flat }
}
