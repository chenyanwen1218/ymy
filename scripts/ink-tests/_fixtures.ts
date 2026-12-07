/*
 * 测试用的手写页：用固定种子的随机数「写」出像手写的笔画，结果每次都一样。
 * 单元测试（Node）和浏览器里的对照测试都用它。不引入 core 里的模块，只用类型。
 */
import type { InkDoc, InkItem, PenKind, StrokeItem } from '../../docs/.vitepress/theme/ink/types'

/** 固定种子的随机数（mulberry32） */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * 一笔像写字的笔画：从 (x, y) 出发，朝 angle 方向写 len 长，路上慢慢拐弯，
 * 每隔 step 个单位一个点（iPad 上 120Hz 大约 2 ~ 3 个单位），压力先升后降。
 */
export function handStroke(
  rand: () => number,
  x: number,
  y: number,
  angle: number,
  len: number,
  opts: { step?: number; pen?: PenKind; size?: number; color?: string; id: string; mouse?: boolean }
): StrokeItem {
  const step = opts.step ?? 2.5
  const n = Math.max(2, Math.round(len / step))
  const bend = (rand() - 0.5) * 0.12
  const peak = 0.28 + rand() * 0.25
  const points: number[] = []
  let a = angle
  let px = x
  let py = y
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const p = opts.mouse ? 0.5 : Math.min(1, 0.12 + (peak - 0.12) * Math.sin(Math.PI * Math.min(1, t * 1.15)) + (rand() - 0.5) * 0.03)
    points.push(r1(px), r1(py), r2(Math.max(0.05, p)))
    a += bend + (rand() - 0.5) * 0.05
    px += Math.cos(a) * step
    py += Math.sin(a) * step
  }
  return { type: 'stroke', id: opts.id, pen: opts.pen ?? 'fountain', color: opts.color ?? '#2b2140', size: opts.size ?? 3.5, points }
}

/** 写满一页的字：一行一行，每个字 3 ~ 7 笔，共 count 笔 */
export function denseDoc(count: number, seed = 7, size: { width: number; height: number } = { width: 1000, height: 1414 }): InkDoc {
  const rand = rng(seed)
  const items: InkItem[] = []
  const colors = ['#2b2140', '#2b2140', '#2b2140', '#c04a68', '#3a6ea5']
  let x = 40
  let y = 130
  let k = 0
  let color = colors[0]
  while (k < count) {
    const strokes = 3 + Math.floor(rand() * 5)
    if (rand() < 0.08) color = colors[Math.floor(rand() * colors.length)]
    for (let s = 0; s < strokes && k < count; s++) {
      const angle = [0, Math.PI / 2, Math.PI / 4, (3 * Math.PI) / 4][Math.floor(rand() * 4)] + (rand() - 0.5) * 0.3
      const len = 8 + rand() * 24
      items.push(handStroke(rand, x + rand() * 22, y - 30 + rand() * 22, angle, len, { id: `s${k}`, color, step: 1.8 + rand() * 1.4 }))
      k++
    }
    x += 32
    if (x > size.width - 60) {
      x = 40
      y += 40
      if (y > size.height - 30) y = 130
    }
  }
  return { version: 1, width: size.width, height: size.height, paper: { kind: 'lined', color: '#ffffff' }, items }
}

/** 一页什么都有：四种笔、形状、图片（转过的）、文字、四种胶带 */
export function sampleDoc(paper: InkDoc['paper'] = { kind: 'grid', color: '#ffffff' }): InkDoc {
  const rand = rng(3)
  const items: InkItem[] = []
  const pens: PenKind[] = ['fountain', 'ball', 'brush', 'highlighter']
  pens.forEach((pen, i) => {
    const size = pen === 'highlighter' ? 22 : pen === 'brush' ? 9 : 4
    const color = pen === 'highlighter' ? '#ffd84d' : i === 1 ? '#3a6ea5' : '#2b2140'
    // 一条波浪线和一个「之」字
    const pts: number[] = []
    for (let j = 0; j <= 60; j++) {
      const t = j / 60
      pts.push(r1(80 + t * 380), r1(110 + i * 70 + Math.sin(t * Math.PI * 3) * 18), r2(0.15 + 0.4 * Math.sin(Math.PI * t)))
    }
    items.push({ type: 'stroke', id: `p${i}`, pen, color, size, points: pts })
    items.push(handStroke(rand, 520, 100 + i * 70, 0.3, 120, { id: `q${i}`, pen, size, color }))
  })
  // 用鼠标画的（压力都是 0.5）
  items.push(handStroke(rand, 700, 120, 0.1, 160, { id: 'm1', mouse: true, size: 4 }))
  items.push(
    { type: 'shape', id: 'sh1', shape: 'rect', color: '#c04a68', size: 3, points: [80, 420, 300, 420, 300, 560, 80, 560], fill: '#c04a6822' },
    { type: 'shape', id: 'sh2', shape: 'rect', color: '#2b2140', size: 3, points: [420, 400, 560, 440, 520, 580, 380, 540] },
    { type: 'shape', id: 'sh3', shape: 'ellipse', color: '#3a6ea5', size: 4, points: [720, 490, 120, 60, 20] },
    { type: 'shape', id: 'sh4', shape: 'ellipse', color: '#2b2140', size: 2, points: [880, 470, 50, 50] },
    { type: 'shape', id: 'sh5', shape: 'triangle', color: '#2b2140', size: 3, points: [100, 760, 220, 620, 300, 760], fill: '#ffd84d88' },
    { type: 'shape', id: 'sh6', shape: 'polygon', color: '#2b2140', size: 3, points: [420, 640, 500, 620, 560, 690, 520, 770, 430, 760] },
    { type: 'shape', id: 'sh7', shape: 'line', color: '#2b2140', size: 3, points: [620, 640, 940, 640] },
    { type: 'shape', id: 'sh8', shape: 'arrow', color: '#c04a68', size: 4, points: [620, 760, 900, 680] },
    { type: 'shape', id: 'sh9', shape: 'arrow', color: '#2b2140', size: 2, points: [940, 720, 940, 780] }
  )
  items.push(
    { type: 'image', id: 'im1', src: '/ink/images/test0001.webp', x: 80, y: 830, width: 260, height: 170 },
    { type: 'image', id: 'im2', src: '/ink/images/test0002.webp', x: 400, y: 840, width: 220, height: 160, rotation: -12 }
  )
  items.push(
    {
      type: 'text',
      id: 'tx1',
      x: 660,
      y: 820,
      width: 280,
      text: '闭包会记住它被创建时的环境。A closure remembers its lexical scope, even when called elsewhere.\n第二段',
      color: '#2b2140',
      fontSize: 22
    },
    { type: 'text', id: 'tx2', x: 80, y: 1040, width: 500, text: 'Hello 手写 & <测试>   三个空格', color: '#c04a68', fontSize: 30 }
  )
  items.push(
    { type: 'tape', id: 'tp1', x1: 80, y1: 1150, x2: 420, y2: 1150, width: 40, color: '#f3a6bd', pattern: 'stripes' },
    { type: 'tape', id: 'tp2', x1: 480, y1: 1120, x2: 900, y2: 1200, width: 46, color: '#9fd3c7', pattern: 'grid' },
    { type: 'tape', id: 'tp3', x1: 80, y1: 1260, x2: 420, y2: 1320, width: 36, color: '#b9a5e3', pattern: 'dots' },
    { type: 'tape', id: 'tp4', x1: 500, y1: 1300, x2: 900, y2: 1260, width: 40, color: '#fff4b8', pattern: 'stripes' },
    { type: 'tape', id: 'tp5', x1: 700, y1: 1340, x2: 940, y2: 1340, width: 30, color: '#e8a87c' }
  )
  return { version: 1, width: 1000, height: 1414, paper, items }
}
