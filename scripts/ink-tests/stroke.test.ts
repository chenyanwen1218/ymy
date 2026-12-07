/*
 * 笔迹：四支笔的粗细、鼠标（没有压感）、缓存、路径的写法。
 * 运行：node --test scripts/ink-tests/stroke.test.ts
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const CORE = new URL('../../docs/.vitepress/theme/ink/core/', import.meta.url)
const mod = (name: string) => new URL(`${name}.ts`, CORE).href
const stroke: typeof import('../../docs/.vitepress/theme/ink/core/stroke.ts') = await import(mod('stroke'))
type Pen = 'fountain' | 'ball' | 'brush' | 'highlighter'

/** 一条从 x=100 到 x=400 的横线，压力都是 p（第一个点稍微轻一点，免得压力全一样被当成鼠标） */
function line(pen: Pen, size: number, p: number, len = 300) {
  const points: number[] = []
  for (let x = 0; x <= len; x += 2) points.push(100 + x, 200, x === 0 ? p - 0.05 : p)
  return { pen, size, points }
}

/** 轮廓在 x = at 这条竖线上的粗细：竖线和轮廓各条边的交点，最上到最下的距离 */
function widthAtMiddle(item: { pen: Pen; size: number; points: number[] }, at = 250) {
  const o = stroke.strokeOutline(item)
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < o.length; i++) {
    const [x1, y1] = o[i]
    const [x2, y2] = o[(i + 1) % o.length]
    if ((x1 - at) * (x2 - at) > 0 || x1 === x2) continue
    const y = y1 + ((at - x1) / (x2 - x1)) * (y2 - y1)
    min = Math.min(min, y)
    max = Math.max(max, y)
  }
  return max > min ? max - min : 0
}

test('钢笔：压感明显，轻写细、重按粗', () => {
  const light = widthAtMiddle(line('fountain', 4, 0.1))
  const normal = widthAtMiddle(line('fountain', 4, 0.3))
  const heavy = widthAtMiddle(line('fountain', 4, 1))
  console.log(`  钢笔 4：轻 ${light.toFixed(2)}，平常 ${normal.toFixed(2)}，重 ${heavy.toFixed(2)}`)
  assert.ok(Math.abs(normal - 4) < 0.6, '平常写字（Pencil 压力 0.3 左右）大约是设定的粗细')
  assert.ok(heavy / light > 2, '重按至少是轻写的两倍粗')
})

test('圆珠笔：粗细几乎不变', () => {
  const light = widthAtMiddle(line('ball', 4, 0.1))
  const heavy = widthAtMiddle(line('ball', 4, 1))
  console.log(`  圆珠笔 4：轻 ${light.toFixed(2)}，重 ${heavy.toFixed(2)}`)
  assert.ok(heavy / light < 1.4)
  assert.ok(light > 3.3 && heavy < 5)
})

/** 像 Pencil 那样：轻轻落笔，压力几个点里升到 peak，最后轻轻提笔 */
function natural(pen: Pen, size: number, peak: number) {
  const points: number[] = []
  const n = 151
  for (let i = 0; i < n; i++) {
    const ramp = Math.min(1, i / 4, (n - 1 - i) / 4)
    points.push(100 + i * 2, 200, Math.round((0.08 + (peak - 0.08) * ramp) * 100) / 100)
  }
  return { pen, size, points }
}

test('毛笔：压感很强，轻轻落笔、提笔的两头收尖', () => {
  const light = widthAtMiddle(line('brush', 8, 0.1))
  const heavy = widthAtMiddle(line('brush', 8, 1))
  console.log(`  毛笔 8：轻 ${light.toFixed(2)}，重 ${heavy.toFixed(2)}`)
  assert.ok(heavy / light > 3)
  // 收尖：起笔、收笔的地方比中间细得多，笔尖也不会像圆头那样超出起点
  const item = natural('brush', 8, 0.4)
  const mid = widthAtMiddle(item)
  console.log(`  毛笔 8 收尖：起笔 ${widthAtMiddle(item, 104).toFixed(2)}，中间 ${mid.toFixed(2)}，收笔 ${widthAtMiddle(item, 396).toFixed(2)}`)
  assert.ok(widthAtMiddle(item, 104) < mid * 0.5, '起笔是尖的')
  assert.ok(widthAtMiddle(item, 396) < mid * 0.5, '收笔是尖的')
  assert.ok(Math.min(...stroke.strokeOutline(item).map(([x]) => x)) > 99, '尖头不超出起点')
})

test('毛笔被橡皮擦断：断口是圆头，不会也收成尖', async () => {
  const geo: typeof import('../../docs/.vitepress/theme/ink/core/geometry.ts') = await import(mod('geometry'))
  const item = { type: 'stroke' as const, id: 'b', color: '#000000', ...natural('brush', 8, 0.4) }
  const [left, right] = geo.eraseFromStroke(item, 250, 200, 10)
  const full = widthAtMiddle(item, 200)
  // 左段断在 x = 236（250 - 10 - 4），断口前 4 个单位还是差不多全粗
  const cut = widthAtMiddle(left, 232)
  console.log(`  毛笔断口：全粗 ${full.toFixed(2)}，断口旁 ${cut.toFixed(2)}，原来的起笔 ${widthAtMiddle(left, 104).toFixed(2)}`)
  assert.ok(cut > full * 0.8, '断口不收尖')
  assert.ok(widthAtMiddle(left, 104) < full * 0.5, '原来的起笔还是尖的')
  assert.ok(widthAtMiddle(right, 268) > full * 0.8, '右段的断口也不收尖')
})

test('荧光笔：粗细不变，平头', () => {
  const a = widthAtMiddle(line('highlighter', 24, 0.1))
  const b = widthAtMiddle(line('highlighter', 24, 1))
  assert.ok(Math.abs(a - 24) < 0.5 && Math.abs(b - 24) < 0.5)
  // 平头：笔头不会超出第一个点太多（圆头会超出半个笔粗）
  const minX = Math.min(...stroke.strokeOutline(line('highlighter', 24, 0.5)).map(([x]) => x))
  assert.ok(minX > 100 - 2, `平头（最左边 ${minX.toFixed(1)}）`)
})

test('鼠标画的（压力都是 0.5）：钢笔按速度模拟粗细，圆珠笔保持均匀', () => {
  // 先慢后快
  const pts: number[] = []
  let x = 100
  for (let i = 0; i < 80; i++) {
    pts.push(x, 300, 0.5)
    x += i < 40 ? 0.6 : 5
  }
  assert.equal(stroke.hasRealPressure(pts), false)
  const fountain = { pen: 'fountain' as Pen, size: 4, points: pts }
  const slow = widthAtMiddle(fountain, 110)
  const fast = widthAtMiddle(fountain, 260)
  console.log(`  鼠标钢笔：慢 ${slow.toFixed(2)}，快 ${fast.toFixed(2)}`)
  assert.ok(slow > fast * 1.15, '慢的地方粗一些')
  const ball = { pen: 'ball' as Pen, size: 4, points: pts }
  assert.ok(Math.abs(widthAtMiddle(ball, 260) - 4) < 0.05, '圆珠笔就是设定的粗细')
})

test('只点了一下：画成一个圆点', () => {
  const dot = { pen: 'fountain' as Pen, size: 4, points: [50, 50, 0.4] }
  const o = stroke.strokeOutline(dot)
  assert.ok(o.length > 6)
  const d = stroke.strokePathData(dot)
  assert.ok(d.startsWith('M') && d.endsWith('z'))
})

test('画完的一笔按对象缓存；点数变了（正在画）就重算', () => {
  const it = line('fountain', 4, 0.4)
  const d1 = stroke.strokePathData(it)
  assert.equal(stroke.strokeOutline(it), stroke.strokeOutline(it), '同一个对象拿到同一个轮廓')
  assert.equal(stroke.strokePathData(it), d1)
  it.points.push(500, 260, 0.4)
  assert.notEqual(stroke.strokePathData(it), d1, '加了点就重算')
  const b = stroke.strokeBounds(it)
  assert.ok(b.y + b.height > 258, '范围也跟着更新')
})

/* ---------- 路径 ---------- */

/** 把我们写的路径（M q t l h v z，绝对或相对）解回绝对坐标的点（终点） */
function parsePath(d: string): { cmd: string; x: number; y: number }[] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  const out: { cmd: string; x: number; y: number }[] = []
  let i = 0
  let cmd = ''
  let x = 0
  let y = 0
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++]
    const rel = cmd === cmd.toLowerCase()
    switch (cmd.toLowerCase()) {
      case 'm':
      case 'l':
      case 't': {
        const a = num()
        const b = num()
        x = rel ? x + a : a
        y = rel ? y + b : b
        break
      }
      case 'q': {
        num()
        num()
        const a = num()
        const b = num()
        x = rel ? x + a : a
        y = rel ? y + b : b
        break
      }
      case 'h':
        x = rel ? x + num() : num()
        break
      case 'v':
        y = rel ? y + num() : num()
        break
      case 'z':
        break
      default:
        throw new Error('没见过的命令 ' + cmd)
    }
    out.push({ cmd, x, y })
    if (cmd.toLowerCase() === 'z') continue
  }
  return out
}

test('路径用相对坐标、精确到 0.1，长的笔画也没有误差累积', () => {
  // 一条很长的螺旋线，轮廓有上千个点
  const pts: number[] = []
  for (let i = 0; i < 1500; i++) {
    const a = i * 0.05
    pts.push(500 + Math.cos(a) * (20 + i * 0.2), 700 + Math.sin(a) * (20 + i * 0.2), 0.3 + 0.2 * Math.sin(i * 0.01))
  }
  const item = { pen: 'fountain' as Pen, size: 4, points: pts }
  const d = stroke.strokePathData(item)
  assert.match(d, /^M[\d.]+[ -][\d.]+q/)
  assert.ok(!/\d\.\d\d/.test(d), '最多 1 位小数')
  const ends = parsePath(d)
  // 每个终点都应该在轮廓附近（简化 0.1 + 取整 0.1 + 中点），误差不会越走越大
  const outline = stroke.strokeOutline(item)
  let worst = 0
  for (const p of ends.slice(-200)) {
    let best = Infinity
    for (const [ox, oy] of outline) best = Math.min(best, Math.hypot(ox - p.x, oy - p.y))
    worst = Math.max(worst, best)
  }
  // 终点是相邻两个顶点的中点，离最近的顶点不超过半段轮廓的间距
  assert.ok(worst < 3, `最后 200 个终点离轮廓最远 ${worst.toFixed(2)}`)
  const last = ends.at(-1)!
  const first = ends[0]
  assert.ok(Math.hypot(last.x - first.x, last.y - first.y) < 0.11, '首尾正好接上')
})

test('数字的写法：能省的空格和 0 都省掉', () => {
  assert.equal(stroke.tenthsToString(5), '.5')
  assert.equal(stroke.tenthsToString(-5), '-.5')
  assert.equal(stroke.tenthsToString(123), '12.3')
  assert.equal(stroke.tenthsToString(-30), '-3')
  assert.equal(stroke.tenthsToString(0), '0')
  const w = new stroke.PathWriter()
  w.cmd('M')
  w.pair(15, 5) // 1.5 .5
  w.cmd('l')
  w.pair(-5, 12) // -.5 1.2
  w.pair(10, -10)
  assert.equal(w.toString(), 'M1.5.5l-.5 1.2 1-1')
})
