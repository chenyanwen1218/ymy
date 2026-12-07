/*
 * 形状识别的测试：用固定种子的随机数画出带抖动的图形（大小、方向、采样密度、封口不严、末尾停顿、手抖都不一样），
 * 再画一批像手写的笔画（字母、数字、汉字笔画、乱涂、对勾、折线、弧线、螺旋、波浪线、爱心、星星、云朵）当反例，
 * 统计每类认对的比例和反例被误认的比例。
 * 运行：node --test scripts/ink-tests/recognize.test.ts
 *   INK_SEED=3   换一批随机图形（默认那批是固定的）
 *   INK_DEBUG=1  打印没认对、误认的每一笔在各步骤的中间结果；INK_DEBUG=箭头（类名）再打印那一笔的点
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const rec: typeof import('../../docs/.vitepress/theme/ink/core/recognize.ts') = await import(new URL('recognize.ts', CORE).href)

type Pt = { x: number; y: number }
const STYLE = { color: '#2b2140', size: 3 }

/* ---------- 随机数和画笔 ---------- */

/** 固定种子的随机数（mulberry32） */
function rng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const range = (lo: number, hi: number) => lo + (hi - lo) * next()
  const gauss = () => Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next())
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)]
  return { next, range, gauss, pick }
}
type Rng = ReturnType<typeof rng>

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const rot = (p: Pt, deg: number, c: Pt = { x: 0, y: 0 }): Pt => {
  const r = (deg * Math.PI) / 180
  const x = p.x - c.x
  const y = p.y - c.y
  return { x: c.x + x * Math.cos(r) - y * Math.sin(r), y: c.y + x * Math.sin(r) + y * Math.cos(r) }
}

/** 每隔 1 个单位取一个点（让理想的线足够密） */
function densify(path: Pt[]): Pt[] {
  const out: Pt[] = [path[0]]
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]
    const b = path[i]
    const n = Math.max(1, Math.ceil(dist(a, b)))
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n })
  }
  return out
}

/** 一圈（首尾相连的折线）上从 u0（0~1）开始，走 cover 圈（大于 1 是画过头，小于 1 是留了缝） */
function portion(loop: Pt[], u0: number, cover: number): Pt[] {
  const pts = densify([...loop, loop[0]])
  const run = [0]
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + dist(pts[i - 1], pts[i]))
  const P = run[run.length - 1]
  const at = (s: number): Pt => {
    s = ((s % P) + P) % P
    let lo = 0
    let hi = run.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (run[mid] <= s) lo = mid
      else hi = mid
    }
    const t = (s - run[lo]) / (run[hi] - run[lo] || 1)
    return { x: pts[lo].x + (pts[hi].x - pts[lo].x) * t, y: pts[lo].y + (pts[hi].y - pts[lo].y) * t }
  }
  const out: Pt[] = []
  for (let s = u0 * P; s <= (u0 + cover) * P; s += 1) out.push(at(s))
  return out
}

/** 多边形的一圈，拐角按 round（页面单位）稍微倒圆 */
function polygonLoop(v: Pt[], round: number): Pt[] {
  const out: Pt[] = []
  const n = v.length
  for (let i = 0; i < n; i++) {
    const a = v[(i - 1 + n) % n]
    const b = v[i]
    const c = v[(i + 1) % n]
    const ra = Math.min(round, dist(a, b) / 3)
    const rc = Math.min(round, dist(b, c) / 3)
    const p1 = { x: b.x + ((a.x - b.x) / dist(a, b)) * ra, y: b.y + ((a.y - b.y) / dist(a, b)) * ra }
    const p2 = { x: b.x + ((c.x - b.x) / dist(b, c)) * rc, y: b.y + ((c.y - b.y) / dist(b, c)) * rc }
    for (let k = 0; k <= 6; k++) {
      const t = k / 6
      out.push({
        x: (1 - t) ** 2 * p1.x + 2 * (1 - t) * t * b.x + t * t * p2.x,
        y: (1 - t) ** 2 * p1.y + 2 * (1 - t) * t * b.y + t * t * p2.y
      })
    }
  }
  return out
}

/**
 * 按理想的线「画」出一笔：随机的采样间隔（模拟 60~240Hz 和快慢），手抖（慢的晃动 + 每个点的小抖动），
 * 开头落笔时的几个点，末尾停住时的一团点。返回 [x, y, 压力, ...]，x、y 保留 1 位小数。
 */
function draw(path: Pt[], r: Rng, o: { wobble?: number; jitter?: number; dwell?: boolean } = {}): number[] {
  const pts = densify(path)
  const run = [0]
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + dist(pts[i - 1], pts[i]))
  const L = run[run.length - 1] || 1
  const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), x1: Math.max(m.x1, p.x), y0: Math.min(m.y0, p.y), y1: Math.max(m.y1, p.y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity })
  const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 1)
  // 采样间隔：大多是 iPad 上慢慢画（1.2 ~ 6），也有画得快、或者用鼠标的（8 ~ 16）
  const spacing = r.next() < 0.8 ? r.range(1.2, 6) : r.range(8, 16)
  // 手的晃动：随位置慢慢变的偏移，幅度最多是图形大小的 3%。
  // 按位置而不是按时间变：画回同一个地方时偏得一样（人会看着已经画好的线去对齐，比如箭头回到尖上）
  const amp = (o.wobble ?? r.range(0.003, 0.03)) * size
  const field = [0, 1].map(() =>
    [0.6, 0.3, 0.1].map((share, k) => ({ a: amp * share, lam: (size * r.range(0.6, 1.4)) / (k + 1), ang: r.range(0, Math.PI), ph: r.range(0, 7) }))
  )
  const wob = (axis: number, x: number, y: number) =>
    field[axis].reduce((s, w) => s + w.a * Math.sin((2 * Math.PI * (x * Math.cos(w.ang) + y * Math.sin(w.ang))) / w.lam + w.ph), 0)
  // 再加一点快的抖动（沿着笔画走）和每个点的小偏差
  const tremor = r.range(0.1, 0.5)
  const [l1, l2] = [r.range(8, 25), r.range(8, 25)]
  const [f1, f2] = [r.range(0, 7), r.range(0, 7)]
  const jit = o.jitter ?? r.range(0.15, 0.6)
  const out: number[] = []
  const push = (x: number, y: number) => out.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(r.range(0.3, 0.8) * 100) / 100)
  let j = 0
  for (let s = 0; s <= L; s += spacing * r.range(0.6, 1.4)) {
    while (j < run.length - 2 && run[j + 1] < s) j++
    const t = (s - run[j]) / (run[j + 1] - run[j] || 1)
    const x = pts[j].x + (pts[j + 1].x - pts[j].x) * t
    const y = pts[j].y + (pts[j + 1].y - pts[j].y) * t
    const wx = x + wob(0, x, y) + tremor * Math.sin((2 * Math.PI * s) / l1 + f1)
    const wy = y + wob(1, x, y) + tremor * Math.sin((2 * Math.PI * s) / l2 + f2)
    push(wx + jit * r.gauss(), wy + jit * r.gauss())
    if (s === 0) for (let k = Math.floor(r.range(0, 5)); k > 0; k--) push(wx + 0.6 * r.gauss(), wy + 0.6 * r.gauss())
  }
  const last = pts[pts.length - 1]
  const end = { x: last.x + wob(0, last.x, last.y), y: last.y + wob(1, last.x, last.y) }
  push(end.x, end.y)
  if (o.dwell ?? true) {
    const dx = r.range(-1.5, 1.5)
    const dy = r.range(-1.5, 1.5)
    const n = Math.floor(r.range(8, 60))
    for (let k = 0; k < n; k++) push(end.x + (dx * k) / n + 0.6 * r.gauss(), end.y + (dy * k) / n + 0.6 * r.gauss())
  }
  return out
}

/** 页面上随便一个位置（A4 竖版 1000 × 1414） */
const somewhere = (r: Rng): Pt => ({ x: r.range(250, 750), y: r.range(300, 1100) })
/** 方向：一半接近横平竖直（会被摆正），一半随便 */
const someAngle = (r: Rng) => (r.next() < 0.5 ? r.pick([0, 90, 180, 270]) + r.range(-6, 6) : r.range(0, 360))
const at = (c: Pt, p: Pt, deg: number): Pt => {
  const q = rot(p, deg)
  return { x: c.x + q.x, y: c.y + q.y }
}

/** 封口的图形：一半留一点缝（不超过短边的 30%），一半画过头（不超过一圈的 12%） */
function drawClosed(r: Rng, loop: Pt[], short: number): number[] {
  let P = 0
  for (let i = 0; i < loop.length; i++) P += dist(loop[i], loop[(i + 1) % loop.length])
  const cover = r.next() < 0.5 ? 1 - (r.range(0, 0.3) * short) / P : 1 + r.range(0, 0.12)
  return draw(portion(r.next() < 0.5 ? loop : [...loop].reverse(), r.next(), cover), r)
}

/* ---------- 正例：各种形状 ---------- */

type Got = ReturnType<typeof rec.recognizeShape>
interface Case {
  points: number[]
  ok: (got: Got) => boolean
}

function genLine(r: Rng): Case {
  const len = r.range(80, 500)
  const c = somewhere(r)
  const ang = someAngle(r)
  const A = at(c, { x: -len / 2, y: 0 }, ang)
  const B = at(c, { x: len / 2, y: 0 }, ang)
  return {
    points: draw([A, B], r),
    ok: (g) => g?.shape === 'line' && dist({ x: g.points[0], y: g.points[1] }, A) < len * 0.1 && dist({ x: g.points[2], y: g.points[3] }, B) < len * 0.1
  }
}

function genArrow(r: Rng, style = r.pick(['out-back', 'triangle', 'head-first', 'near-tip'])): Case & { A: Pt; B: Pt } {
  const S = r.range(100, 400)
  const c = somewhere(r)
  const ang = someAngle(r)
  const A = at(c, { x: -S / 2, y: 0 }, ang)
  const B = at(c, { x: S / 2, y: 0 }, ang)
  const wing = S * r.range(0.12, 0.3)
  const th = r.range(22, 45)
  // 两个翼不一样长、张开的角度也不完全一样
  const W1 = at(B, { x: -wing * r.range(0.8, 1.2), y: 0 }, ang + th + r.range(-8, 8))
  const W2 = at(B, { x: -wing * r.range(0.8, 1.2), y: 0 }, ang - th + r.range(-8, 8))
  const B2 = at(B, { x: -wing * r.range(0, 0.15), y: wing * r.range(-0.1, 0.1) }, ang)
  const path =
    style === 'out-back' ? [A, B, W1, B, W2] : style === 'triangle' ? [A, B, W1, W2, B] : style === 'head-first' ? [W1, B, W2, B, A] : [A, B, W1, B2, W2]
  return {
    A,
    B,
    points: draw(path, r),
    ok: (g) => g?.shape === 'arrow' && dist({ x: g.points[2], y: g.points[3] }, B) < S * 0.08 && dist({ x: g.points[0], y: g.points[1] }, A) < S * 0.08
  }
}

function genRect(r: Rng, square: boolean): Case {
  const w = r.range(80, 400)
  const h = square ? w * r.range(0.95, 1.05) : w * (r.next() < 0.5 ? r.range(0.3, 0.75) : r.range(1.35, 2.5))
  const c = somewhere(r)
  const ang = someAngle(r)
  const v = [
    { x: -w / 2, y: -h / 2 },
    { x: w / 2, y: -h / 2 },
    { x: w / 2, y: h / 2 },
    { x: -w / 2, y: h / 2 }
  ].map((p) => at(c, p, ang))
  const points = drawClosed(r, polygonLoop(v, r.range(0, 0.06) * Math.min(w, h)), Math.min(w, h))
  return {
    points,
    ok: (g) => {
      if (g?.shape !== 'rect' || g.points.length !== 8) return false
      const p = g.points
      const s1 = Math.hypot(p[2] - p[0], p[3] - p[1])
      const s2 = Math.hypot(p[4] - p[2], p[5] - p[3])
      const [lo, hi] = [Math.min(s1, s2), Math.max(s1, s2)]
      return square ? Math.abs(s1 - s2) < 0.3 : Math.abs(lo / Math.min(w, h) - 1) < 0.15 && Math.abs(hi / Math.max(w, h) - 1) < 0.15
    }
  }
}

function genEllipse(r: Rng, circle: boolean): Case {
  const a = r.range(circle ? 30 : 60, 250)
  const b = circle ? a * r.range(0.94, 1) : a * r.range(0.3, 0.75)
  const c = somewhere(r)
  const ang = r.range(0, 180)
  const amp = r.range(0.005, 0.025)
  const k = Math.floor(r.range(2, 5))
  const ph = r.range(0, 7)
  const loop: Pt[] = []
  for (let i = 0; i < 160; i++) {
    const t = (i / 160) * 2 * Math.PI
    const e = 1 + amp * Math.sin(k * t + ph)
    loop.push(at(c, { x: a * e * Math.cos(t), y: b * e * Math.sin(t) }, ang))
  }
  return {
    points: drawClosed(r, loop, 2 * b),
    ok: (g) => {
      if (g?.shape !== 'ellipse') return false
      const [, , rx, ry] = g.points
      const [lo, hi] = [Math.min(rx, ry), Math.max(rx, ry)]
      return circle ? rx === ry && Math.abs(rx / ((a + b) / 2) - 1) < 0.1 : rx !== ry && Math.abs(lo / b - 1) < 0.15 && Math.abs(hi / a - 1) < 0.15
    }
  }
}

function genTriangle(r: Rng): Case {
  let A1 = 0
  let A2 = 0
  do {
    A1 = r.range(30, 110)
    A2 = r.range(30, 110)
  } while (180 - A1 - A2 < 30)
  const rad = Math.PI / 180
  const side = r.range(100, 400)
  // 底边 side，两个底角 A1、A2
  const h = (side * Math.sin(A1 * rad) * Math.sin(A2 * rad)) / Math.sin((A1 + A2) * rad)
  const apexX = h / Math.tan(A1 * rad)
  const c = somewhere(r)
  const ang = someAngle(r)
  const v = [
    { x: -side / 2, y: h / 3 },
    { x: side / 2, y: h / 3 },
    { x: -side / 2 + apexX, y: (-2 * h) / 3 }
  ].map((p) => at(c, p, ang))
  const sides = [dist(v[0], v[1]), dist(v[1], v[2]), dist(v[2], v[0])]
  // 最矮的那条高：缝最多留它的 30%
  const lowest = (side * h) / Math.max(...sides)
  return {
    points: drawClosed(r, polygonLoop(v, r.range(0, 0.05) * Math.min(...sides)), lowest),
    ok: (g) => g?.shape === 'triangle' && g.points.length === 6
  }
}

function genPolygon(r: Rng): Case {
  const k = r.pick([5, 6])
  const R = r.range(70, 220)
  const c = somewhere(r)
  const a0 = r.range(0, 360)
  const v: Pt[] = []
  for (let i = 0; i < k; i++) v.push(at(c, { x: R * r.range(0.94, 1.06), y: 0 }, a0 + (360 / k) * i + r.range(-5, 5)))
  return {
    points: drawClosed(r, polygonLoop(v, r.range(0, 0.04) * R), R * 1.5),
    ok: (g) => g?.shape === 'polygon' && g.points.length === k * 2
  }
}

/* ---------- 反例：像手写的笔画 ---------- */

/** Catmull-Rom 曲线穿过这些点 */
function spline(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts
  const out: Pt[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    for (let k = 0; k < 12; k++) {
      const t = k / 12
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t)
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) })
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/**
 * 字的写法：几段，每段是单位方框里的几个点（三个点以上画成曲线），段和段之间是折角。
 * 一笔写完的字母、数字、汉字笔画。
 */
const GLYPHS: Record<string, number[][][]> = {
  s: [[[0.8, 0.15], [0.5, 0], [0.15, 0.15], [0.2, 0.4], [0.5, 0.5], [0.8, 0.6], [0.85, 0.85], [0.5, 1], [0.15, 0.85]]],
  '3': [[[0.15, 0.1], [0.5, 0], [0.85, 0.15], [0.8, 0.38], [0.45, 0.5]], [[0.45, 0.5], [0.85, 0.62], [0.9, 0.85], [0.5, 1], [0.1, 0.9]]],
  '2': [[[0.15, 0.25], [0.4, 0], [0.8, 0.1], [0.8, 0.4], [0.1, 1]], [[0.1, 1], [0.9, 1]]],
  z: [[[0.1, 0], [0.9, 0]], [[0.9, 0], [0.1, 1]], [[0.1, 1], [0.9, 1]]],
  N: [[[0, 1], [0, 0]], [[0, 0], [1, 1]], [[1, 1], [1, 0]]],
  M: [[[0, 1], [0.1, 0]], [[0.1, 0], [0.5, 0.7]], [[0.5, 0.7], [0.9, 0]], [[0.9, 0], [1, 1]]],
  W: [[[0, 0], [0.25, 1]], [[0.25, 1], [0.5, 0.3]], [[0.5, 0.3], [0.75, 1]], [[0.75, 1], [1, 0]]],
  e: [[[0.1, 0.5], [0.9, 0.5], [0.8, 0.1], [0.45, 0], [0.1, 0.35], [0.15, 0.85], [0.5, 1], [0.9, 0.85]]],
  a: [[[0.85, 0.2], [0.5, 0], [0.1, 0.3], [0.15, 0.85], [0.5, 1], [0.85, 0.6], [0.85, 0.2]], [[0.85, 0.2], [0.85, 0.9], [0.95, 1]]],
  g: [[[0.85, 0.15], [0.5, 0], [0.1, 0.25], [0.2, 0.55], [0.6, 0.55], [0.85, 0.15]], [[0.85, 0.15], [0.85, 1.1], [0.6, 1.35], [0.2, 1.2]]],
  '6': [[[0.75, 0], [0.3, 0.2], [0.1, 0.6], [0.3, 1], [0.7, 0.95], [0.8, 0.65], [0.5, 0.5], [0.15, 0.65]]],
  '9': [[[0.85, 0.25], [0.5, 0], [0.15, 0.25], [0.35, 0.5], [0.85, 0.3]], [[0.85, 0.3], [0.8, 1]]],
  '8': [[[0.5, 0.5], [0.85, 0.25], [0.5, 0], [0.15, 0.25], [0.5, 0.5], [0.85, 0.75], [0.5, 1], [0.15, 0.75], [0.5, 0.5]]],
  D: [[[0.1, 1], [0.1, 0]], [[0.1, 0], [0.6, 0.08], [0.9, 0.5], [0.6, 0.92], [0.1, 1]]],
  U: [[[0.1, 0], [0.1, 0.65], [0.3, 0.95], [0.7, 0.95], [0.9, 0.65], [0.9, 0]]],
  J: [[[0.75, 0], [0.75, 0.75], [0.6, 0.98], [0.3, 0.98], [0.15, 0.8]]],
  n: [[[0.1, 1], [0.1, 0.1]], [[0.1, 0.1], [0.4, 0], [0.8, 0.15], [0.9, 1]]],
  '4': [[[0.65, 0], [0.05, 0.68]], [[0.05, 0.68], [0.95, 0.68]]],
  '5': [[[0.85, 0], [0.2, 0]], [[0.2, 0], [0.15, 0.45]], [[0.15, 0.45], [0.5, 0.38], [0.85, 0.6], [0.8, 0.9], [0.45, 1], [0.1, 0.88]]],
  '7': [[[0.05, 0], [0.95, 0]], [[0.95, 0], [0.4, 1]]],
  b: [[[0.15, 0], [0.15, 1]], [[0.15, 1], [0.15, 0.6], [0.5, 0.45], [0.85, 0.72], [0.5, 1], [0.15, 0.9]]],
  p: [[[0.15, 1.3], [0.15, 0.1]], [[0.15, 0.1], [0.5, 0], [0.85, 0.3], [0.5, 0.6], [0.15, 0.5]]],
  q: [[[0.85, 0.15], [0.5, 0], [0.15, 0.3], [0.5, 0.6], [0.85, 0.4]], [[0.85, 0.4], [0.85, 0.1]], [[0.85, 0.1], [0.85, 1.3]]],
  m: [[[0, 1], [0, 0.2]], [[0, 0.2], [0.25, 0], [0.45, 0.2], [0.5, 1]], [[0.5, 1], [0.55, 0.2], [0.75, 0], [0.95, 0.2], [1, 1]]],
  k: [[[0.1, 0], [0.1, 1]], [[0.1, 1], [0.15, 0.6], [0.5, 0.35], [0.6, 0.5], [0.15, 0.65]], [[0.15, 0.65], [0.7, 1]]],
  y: [[[0, 0], [0.15, 0.5], [0.5, 0.55], [0.75, 0]], [[0.75, 0], [0.7, 1.2], [0.4, 1.4], [0.1, 1.25]]],
  l: [[[0, 1], [0.6, 0.2], [0.5, 0], [0.3, 0.2], [0.4, 1], [0.7, 0.9]]],
  の: [[[0.45, 0.3], [0.4, 0.7], [0.25, 0.95], [0.05, 0.75], [0.1, 0.3], [0.45, 0.05], [0.85, 0.2], [0.95, 0.6], [0.7, 0.95]]],
  乙: [[[0.1, 0.05], [0.85, 0.05]], [[0.85, 0.05], [0.2, 0.7]], [[0.2, 0.7], [0.3, 0.95], [0.7, 0.97], [0.95, 0.9]], [[0.95, 0.9], [0.95, 0.7]]],
  了: [[[0.1, 0.05], [0.85, 0.05]], [[0.85, 0.05], [0.5, 0.35]], [[0.5, 0.35], [0.55, 0.45], [0.55, 0.95]], [[0.55, 0.95], [0.35, 0.8]]],
  横折: [[[0, 0], [1, 0]], [[1, 0], [1, 1]]],
  横折钩: [[[0, 0], [0.9, 0]], [[0.9, 0], [0.9, 0.9], [0.85, 1]], [[0.85, 1], [0.65, 0.85]]],
  竖钩: [[[0.6, 0], [0.6, 0.9], [0.55, 1]], [[0.55, 1], [0.3, 0.85]]],
  竖弯钩: [[[0.1, 0], [0.1, 0.8], [0.25, 1]], [[0.25, 1], [0.9, 1]], [[0.9, 1], [0.95, 0.75]]],
  横撇: [[[0.1, 0.05], [0.85, 0.05]], [[0.85, 0.05], [0.6, 0.5], [0.1, 1]]],
  撇折: [[[0.5, 0], [0.15, 0.6]], [[0.15, 0.6], [0.9, 0.5]]],
  横折折撇: [[[0, 0], [0.6, 0]], [[0.6, 0], [0.3, 0.45]], [[0.3, 0.45], [0.8, 0.45]], [[0.8, 0.45], [0.5, 0.8], [0, 1]]],
  竖提: [[[0.3, 0], [0.3, 1]], [[0.3, 1], [0.9, 0.7]]],
  横折弯钩: [[[0, 0.1], [0.6, 0.1]], [[0.6, 0.1], [0.6, 0.85], [0.75, 1], [1, 1]], [[1, 1], [1, 0.8]]],
  竖折折钩: [[[0.2, 0], [0.2, 0.4]], [[0.2, 0.4], [0.9, 0.4]], [[0.9, 0.4], [0.85, 0.95], [0.75, 1]], [[0.75, 1], [0.55, 0.9]]],
  卧钩: [[[0, 0.4], [0.3, 0.9], [0.7, 1], [1, 0.7]], [[1, 0.7], [0.85, 0.75]]],
  已: [[[0.1, 0], [0.9, 0]], [[0.9, 0], [0.9, 0.45]], [[0.9, 0.45], [0.1, 0.45]], [[0.1, 0.45], [0.1, 0.9], [0.3, 1], [0.95, 1]], [[0.95, 1], [0.95, 0.8]]]
}

/** 写一个字：随机大小（正常写字的大小，偶尔写得很大）、稍微歪一点、每个点有点偏 */
function genGlyph(r: Rng, name: string): number[] {
  const size = r.next() < 0.8 ? r.range(25, 70) : r.range(70, 120)
  const c = somewhere(r)
  const ang = r.range(-12, 12)
  const sx = size * r.range(0.75, 1.25)
  const path: Pt[] = []
  for (const run of GLYPHS[name]) {
    const pts = run.map(([x, y]) => at(c, { x: (x - 0.5 + r.range(-0.04, 0.04)) * sx, y: (y - 0.5 + r.range(-0.04, 0.04)) * size }, ang))
    if (path.length) pts[0] = path[path.length - 1]
    path.push(...spline(pts))
  }
  return draw(path, r)
}

/** 其他不该认成形状的：对勾、L 形、V 形、C 形弧、螺旋、波浪线、乱涂、来回涂、太小的圈和方框、带大钩的线、只有一边的箭头、横着的 8 */
const OTHERS: Record<string, (r: Rng) => number[]> = {
  对勾: (r) => {
    const s = r.range(25, 200)
    const c = somewhere(r)
    const ang = r.range(-15, 15)
    return draw([at(c, { x: -0.5 * s, y: 0 }, ang), at(c, { x: -0.2 * s, y: 0.35 * s }, ang), at(c, { x: 0.5 * s, y: -0.5 * s }, ang)], r)
  },
  L形: (r) => {
    const s = r.range(60, 300)
    const c = somewhere(r)
    const ang = r.range(0, 360)
    return draw([at(c, { x: 0, y: -s }, ang), c, at(c, { x: s * r.range(0.4, 1), y: 0 }, ang)], r)
  },
  V形: (r) => {
    const s = r.range(60, 300)
    const c = somewhere(r)
    const ang = r.range(0, 360)
    const open = r.range(30, 100) / 2
    return draw([at(c, { x: s, y: 0 }, ang + open), c, at(c, { x: s * r.range(0.6, 1), y: 0 }, ang - open)], r)
  },
  C形弧: (r) => {
    const R = r.range(40, 200)
    const c = somewhere(r)
    const t0 = r.range(0, 360)
    const sweep = r.range(180, 285)
    const path: Pt[] = []
    for (let t = 0; t <= sweep; t += 2) path.push(at(c, { x: R, y: 0 }, t0 + t))
    return draw(path, r)
  },
  螺旋: (r) => {
    const R = r.range(40, 200)
    const c = somewhere(r)
    const turns = r.range(2, 3)
    const t0 = r.range(0, 360)
    const path: Pt[] = []
    for (let t = 0; t <= turns * 360; t += 3) path.push(at(c, { x: R * (0.15 + (0.85 * t) / (turns * 360)), y: 0 }, t0 + t))
    return draw(r.next() < 0.5 ? path : path.reverse(), r)
  },
  波浪线: (r) => {
    const len = r.range(100, 400)
    const periods = Math.floor(r.range(2, 5))
    const amp = (len / periods) * r.range(0.12, 0.3)
    const c = somewhere(r)
    const ang = someAngle(r)
    const path: Pt[] = []
    for (let x = 0; x <= len; x += 2) path.push(at(c, { x: x - len / 2, y: amp * Math.sin((2 * Math.PI * periods * x) / len) }, ang))
    return draw(path, r)
  },
  乱涂: (r) => {
    const s = r.range(40, 200)
    const c = somewhere(r)
    const pts: Pt[] = []
    for (let i = Math.floor(r.range(15, 40)); i > 0; i--) pts.push({ x: c.x + r.range(-s / 2, s / 2), y: c.y + r.range(-s / 2, s / 2) })
    return draw(spline(pts), r)
  },
  来回涂: (r) => {
    const w = r.range(60, 200)
    const rows = Math.floor(r.range(5, 11))
    const step = r.range(4, 12)
    const c = somewhere(r)
    const ang = r.range(-20, 20)
    const pts: Pt[] = []
    for (let i = 0; i < rows; i++) pts.push(at(c, { x: i % 2 ? w / 2 : -w / 2, y: i * step }, ang))
    return draw(pts, r)
  },
  小圈: (r) => {
    // 字一样大的 o、0、。（直径 16 ~ 40，横线纸一行高 40）
    const R = r.range(8, 20)
    const c = somewhere(r)
    const loop: Pt[] = []
    for (let i = 0; i < 60; i++) loop.push(at(c, { x: R * Math.cos((i / 60) * 2 * Math.PI), y: R * 0.9 * Math.sin((i / 60) * 2 * Math.PI) }, 0))
    return drawClosed(r, loop, R)
  },
  小方框: (r) => {
    // 字一样大的 口、□（边长 15 ~ 40）
    const s = r.range(15, 40)
    const c = somewhere(r)
    const v = [
      { x: -s / 2, y: -s / 2 },
      { x: s / 2, y: -s / 2 },
      { x: s / 2, y: s / 2 },
      { x: -s / 2, y: s / 2 }
    ].map((p) => at(c, p, r.range(-5, 5)))
    return drawClosed(r, polygonLoop(v, 1), s)
  },
  带大钩的线: (r) => {
    const len = r.range(80, 300)
    const c = somewhere(r)
    const ang = someAngle(r)
    const hook = len * r.range(0.18, 0.35)
    const B = at(c, { x: len / 2, y: 0 }, ang)
    return draw(spline([at(c, { x: -len / 2, y: 0 }, ang), at(c, { x: len / 2 - hook * 0.3, y: 0 }, ang), B, at(B, { x: -hook, y: -hook * 0.7 }, ang)]), r)
  },
  单边箭头: (r) => {
    const S = r.range(100, 300)
    const c = somewhere(r)
    const ang = someAngle(r)
    const B = at(c, { x: S / 2, y: 0 }, ang)
    return draw([at(c, { x: -S / 2, y: 0 }, ang), B, at(B, { x: -S * r.range(0.15, 0.3), y: 0 }, ang + r.pick([-1, 1]) * r.range(25, 45))], r)
  },
  爱心: (r) => {
    const s = r.range(60, 250) / 32
    const c = somewhere(r)
    const ang = r.range(-15, 15)
    const loop: Pt[] = []
    for (let i = 0; i < 160; i++) {
      const t = (i / 160) * 2 * Math.PI
      loop.push(at(c, { x: s * 16 * Math.sin(t) ** 3, y: -s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) }, ang))
    }
    return drawClosed(r, loop, s * 20)
  },
  五角星: (r) => {
    const R = r.range(60, 220)
    const c = somewhere(r)
    const a0 = r.range(0, 72)
    const v = [0, 2, 4, 1, 3].map((i) => at(c, { x: R, y: 0 }, a0 + i * 72))
    return draw(densify([...v, v[0]]), r)
  },
  云朵: (r) => {
    // 沿着一个椭圆画一圈往外鼓的小半圆，小半圆之间是凹进去的尖
    const R = r.range(60, 200)
    const c = somewhere(r)
    const bumps = Math.floor(r.range(5, 10))
    const base: Pt[] = []
    for (let i = 0; i <= bumps; i++) {
      const t = (i / bumps) * 2 * Math.PI
      base.push({ x: c.x + R * Math.cos(t), y: c.y + R * 0.7 * Math.sin(t) })
    }
    const loop: Pt[] = []
    for (let i = 0; i < bumps; i++) {
      const a = base[i]
      const b = base[i + 1]
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const half = dist(a, b) / 2
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      for (let k = 0; k <= 16; k++) {
        const t = Math.PI - (k / 16) * Math.PI
        // 往外鼓（这一圈是顺着 y 向下为正的方向画的，外面在左手边）
        loop.push({ x: m.x + half * Math.cos(ang + t), y: m.y + half * Math.sin(ang + t) })
      }
    }
    return drawClosed(r, loop, R)
  },
  横着的8: (r) => {
    const a = r.range(50, 150)
    const c = somewhere(r)
    const ang = r.range(-20, 20)
    const path: Pt[] = []
    for (let i = 0; i <= 200; i++) {
      const t = (i / 200) * 2 * Math.PI
      path.push(at(c, { x: a * Math.sin(t), y: a * 0.45 * Math.sin(t) * Math.cos(t) }, ang))
    }
    return draw(path, r)
  }
}
/* ---------- 测试 ---------- */

const PER_CLASS = 60
const pct = (a: number, b: number) => `${((a / b) * 100).toFixed(1)}%`

test('正例：每类形状大多能认对', () => {
  // INK_SEED=数字 可以换一批随机图形试试（默认的这批是固定的）
  const r = rng(20261207 + Number(process.env.INK_SEED ?? 0))
  const gens: Record<string, () => Case> = {
    直线: () => genLine(r),
    箭头: () => genArrow(r),
    矩形: () => genRect(r, false),
    正方形: () => genRect(r, true),
    椭圆: () => genEllipse(r, false),
    圆: () => genEllipse(r, true),
    三角形: () => genTriangle(r),
    多边形: () => genPolygon(r)
  }
  const lines: string[] = []
  const low: string[] = []
  for (const [name, gen] of Object.entries(gens)) {
    let ok = 0
    const wrong: Record<string, number> = {}
    for (let i = 0; i < PER_CLASS; i++) {
      const c = gen()
      const got = rec.recognizeShape(c.points, STYLE)
      if (c.ok(got)) ok++
      else {
        wrong[got?.shape ?? '认不出'] = (wrong[got?.shape ?? '认不出'] ?? 0) + 1
        // INK_DEBUG=1 时打印没认对的那一笔在各步骤的中间结果
        if (process.env.INK_DEBUG) {
          console.log('没认对', name, got?.shape, JSON.stringify(got?.points), rec.diagnoseStroke(c.points).steps.join(' | '))
          if (process.env.INK_DEBUG === name) console.log('POINTS', JSON.stringify(c.points))
        }
      }
    }
    lines.push(`  ${name}：${pct(ok, PER_CLASS)}（${ok}/${PER_CLASS}）${Object.keys(wrong).length ? ' 错的：' + JSON.stringify(wrong) : ''}`)
    if (ok / PER_CLASS < 0.92) low.push(name)
  }
  console.log('形状识别正例：\n' + lines.join('\n'))
  assert.deepEqual(low, [], '这些形状认对的不到 92%')
})

test('反例：写字、乱涂、折线、弧线不会被认成形状', () => {
  const r = rng(77 + Number(process.env.INK_SEED ?? 0))
  const N = 30
  let bad = 0
  let total = 0
  const lines: string[] = []
  const all: [string, () => number[]][] = [
    ...Object.keys(GLYPHS).map((g): [string, () => number[]] => [g, () => genGlyph(r, g)]),
    ...Object.entries(OTHERS).map(([k, f]): [string, () => number[]] => [k, () => f(r)])
  ]
  for (const [name, gen] of all) {
    const got: Record<string, number> = {}
    for (let i = 0; i < N; i++) {
      const pts = gen()
      const g = rec.recognizeShape(pts, STYLE)
      total++
      if (g) {
        bad++
        got[g.shape] = (got[g.shape] ?? 0) + 1
        if (process.env.INK_DEBUG) {
          console.log('误认', name, g.shape, JSON.stringify(g.points), rec.diagnoseStroke(pts).steps.join(' | '))
          if (process.env.INK_DEBUG === name) console.log(JSON.stringify(pts))
        }
      }
    }
    if (Object.keys(got).length) lines.push(`  ${name}：${JSON.stringify(got)}`)
  }
  console.log(`形状识别反例：${total} 笔里误认 ${bad} 笔（${pct(bad, total)}）${lines.length ? '\n' + lines.join('\n') : ''}`)
  assert.ok(bad / total <= 0.01, `误认的比例 ${pct(bad, total)} 太高`)
})

test('规整：直线摆正、矩形横平竖直、正方形等边、圆、斜的矩形保留角度', () => {
  const r = rng(5)
  // 差 5° 的直线 → 正好水平
  const c = { x: 500, y: 600 }
  const line = rec.recognizeShape(draw([at(c, { x: -150, y: 0 }, 5), at(c, { x: 150, y: 0 }, 5)], r), STYLE)
  assert.equal(line?.shape, 'line')
  assert.equal(line!.points[1], line!.points[3], '水平线的两头 y 一样')
  // 差 4° 的竖线 → 正好竖直
  const vline = rec.recognizeShape(draw([at(c, { x: -150, y: 0 }, 94), at(c, { x: 150, y: 0 }, 94)], r), STYLE)
  assert.equal(vline?.shape, 'line')
  assert.equal(vline!.points[0], vline!.points[2], '竖线的两头 x 一样')
  // 歪了 6° 的矩形 → 横平竖直
  const rv = [
    { x: -150, y: -80 },
    { x: 150, y: -80 },
    { x: 150, y: 80 },
    { x: -150, y: 80 }
  ]
  const rect = rec.recognizeShape(draw(portion(polygonLoop(rv.map((p) => at(c, p, 6)), 4), 0.1, 1.03), r), STYLE)
  assert.equal(rect?.shape, 'rect')
  const p = rect!.points
  assert.equal(p[1], p[3])
  assert.equal(p[2], p[4])
  assert.equal(p[5], p[7])
  assert.equal(p[6], p[0])
  // 斜 30° 的矩形 → 还是斜 30°
  const tilted = rec.recognizeShape(draw(portion(polygonLoop(rv.map((q) => at(c, q, 30)), 4), 0.3, 1.05), r), STYLE)
  assert.equal(tilted?.shape, 'rect')
  const t = tilted!.points
  const edgeAngle = (Math.atan2(t[3] - t[1], t[2] - t[0]) * 180) / Math.PI
  const off = ((edgeAngle % 90) + 90) % 90
  assert.ok(Math.abs(off - 30) < 3 || Math.abs(off - 60) < 3, `斜的矩形角度变了：${edgeAngle}`)
  // 差一点的正方形 → 四条边一样长
  const sq = rec.recognizeShape(draw(portion(polygonLoop([{ x: 300, y: 300 }, { x: 492, y: 304 }, { x: 490, y: 495 }, { x: 298, y: 490 }], 3), 0, 1.02), r), STYLE)
  assert.equal(sq?.shape, 'rect')
  const s = sq!.points
  const sides = [0, 2, 4, 6].map((i) => Math.hypot(s[(i + 2) % 8] - s[i], s[(i + 3) % 8] - s[i + 1]))
  assert.ok(Math.max(...sides) - Math.min(...sides) < 0.3, `正方形的边不一样长：${sides}`)
  // 有点扁的圆 → 圆
  const loop: Pt[] = []
  for (let i = 0; i < 100; i++) loop.push({ x: 500 + 120 * Math.cos((i / 100) * 2 * Math.PI), y: 600 + 112 * Math.sin((i / 100) * 2 * Math.PI) })
  const circle = rec.recognizeShape(draw(portion(loop, 0.2, 1.04), r), STYLE)
  assert.equal(circle?.shape, 'ellipse')
  assert.equal(circle!.points[2], circle!.points[3], '圆的两个半径一样')
  assert.equal(circle!.points[4], 0)
  // 颜色、粗细照搬，坐标保留 1 位小数
  assert.equal(circle!.color, STYLE.color)
  assert.equal(circle!.size, STYLE.size)
  for (const n of [...circle!.points, ...p, ...t]) assert.equal(Math.round(n * 10) / 10, n)
})

test('箭头：终点在箭头那头（先画杆、先画箭头都一样）', () => {
  const r = rng(9)
  for (const style of ['out-back', 'triangle', 'head-first', 'near-tip']) {
    for (let i = 0; i < 5; i++) {
      const c = genArrow(r, style)
      const got = rec.recognizeShape(c.points, STYLE)
      assert.equal(got?.shape, 'arrow', `${style} 没认成箭头`)
      const tip = { x: got!.points[2], y: got!.points[3] }
      const tail = { x: got!.points[0], y: got!.points[1] }
      assert.ok(dist(tip, c.B) < dist(tip, c.A), `${style}：箭头画反了`)
      assert.ok(dist(tail, c.A) < dist(tail, c.B))
    }
  }
  // 接近水平的箭头摆正
  const c = { x: 500, y: 500 }
  const A = at(c, { x: -150, y: 0 }, 3)
  const B = at(c, { x: 150, y: 0 }, 3)
  const got = rec.recognizeShape(draw([A, B, at(B, { x: -50, y: 0 }, 33), B, at(B, { x: -50, y: 0 }, -27)], r), STYLE)
  assert.equal(got?.shape, 'arrow')
  assert.equal(got!.points[1], got!.points[3])
  assert.ok(got!.points[2] > got!.points[0], '箭头朝右')
})

test('不像样的输入：空的、点太少、坐标不是数', () => {
  assert.equal(rec.recognizeShape([], STYLE), null)
  assert.equal(rec.recognizeShape([100, 100, 0.5], STYLE), null)
  assert.equal(rec.recognizeShape([100, 100, 0.5, 100.2, 100.1, 0.5, 100, 100, 0.5], STYLE), null)
  const pts: number[] = []
  for (let i = 0; i < 50; i++) pts.push(100 + i * 5, i === 20 ? NaN : 300, 0.5)
  const got = rec.recognizeShape(pts, STYLE)
  assert.ok(got === null || got.points.every(Number.isFinite))
  // 停在原地的一大团点
  const still: number[] = []
  for (let i = 0; i < 300; i++) still.push(500 + Math.sin(i) * 1.5, 500 + Math.cos(i * 1.3) * 1.5, 0.5)
  assert.equal(rec.recognizeShape(still, STYLE), null)
})

test('速度：几百个点的一笔几毫秒以内', () => {
  const r = rng(3)
  const cases = [...Array(40)].flatMap(() => [genEllipse(r, false).points, genRect(r, false).points, genArrow(r).points, genGlyph(r, 'の')])
  const start = performance.now()
  for (const c of cases) rec.recognizeShape(c, STYLE)
  const each = (performance.now() - start) / cases.length
  const avgPts = cases.reduce((s, c) => s + c.length / 3, 0) / cases.length
  console.log(`形状识别速度：平均每笔 ${avgPts.toFixed(0)} 个点，${each.toFixed(2)} 毫秒`)
  assert.ok(each < 5, `太慢了：每笔 ${each.toFixed(2)} 毫秒`)
})
