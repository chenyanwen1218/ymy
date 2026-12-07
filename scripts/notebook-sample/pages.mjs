// 示例笔记本两页的内容：第 1 页是 JavaScript 闭包的学习笔记（手写的代码、荧光笔、方框、箭头、文字框，答案贴着胶带），
// 第 2 页是方格纸上的作用域链小图。
import { rng, scribble, write } from './font.mjs'

export const SLUG = 'sample-notebook'
const DATE = '2026-12-07'

const INK = '#2f2a44'
const ROSE = '#c0476e'
const BLUE = '#3f6fb5'
const GREEN = '#3e8e6a'

/** 固定的名字：字母开头的 8 位小写字母和数字 */
function idMaker(seed) {
  const rand = rng(seed)
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const chars = letters + '0123456789'
  return () => {
    let s = letters[Math.floor(rand() * 26)]
    for (let i = 1; i < 8; i++) s += chars[Math.floor(rand() * chars.length)]
    return s
  }
}

/** 包住一块地方的矩形（四个顶点），四周留 pad，稍微歪一点像手画的 */
function boxAround(b, pad, tilt = 0) {
  const x0 = b.x - pad
  const y0 = b.y - pad
  const x1 = b.x + b.width + pad
  const y1 = b.y + b.height + pad
  return [x0, y0 + tilt, x1, y0 - tilt, x1 + tilt, y1, x0, y1 + tilt]
}

function page1() {
  const id = idMaker(11)
  const items = []
  let seed = 100
  const line = (text, x, baseline, opts = {}) => {
    const r = write(text, x, baseline, { size: 44, color: INK, width: 3.3, id, seed: seed++, ...opts })
    items.push(...r.strokes)
    return r
  }

  // 标题，下面压一道荧光笔
  const title = write('Closures', 72, 96, { size: 80, pen: 'fountain', color: ROSE, width: 6, id, seed: 1, slant: 0.16 })
  items.push(scribble([[60, 78], [title.end + 8, 74]], { color: '#ffd84d', width: 38, id, seed: 2 }))
  items.push(...title.strokes)

  items.push({
    type: 'text',
    id: id(),
    x: 72,
    y: 132,
    width: 860,
    text: '闭包 = 函数 + 它被创建时能访问到的外部变量。外面的函数执行完了，这些变量也不会消失，一直跟着里面的函数走。',
    color: '#6b4a5c',
    fontSize: 25
  })

  // 手写的代码
  line('function counter() {', 90, 280, { size: 40 })
  const letN = line('let n = 0', 150, 320, { size: 40 })
  const ret = line('return () => ++n', 150, 360, { size: 40 })
  line('}', 90, 400, { size: 40 })
  line('const next = counter()', 90, 480)
  line('next()  // 1', 90, 520, { color: '#4a4560' })
  line('next()  // 2', 90, 560, { color: '#4a4560' })

  // ++n 下面再划一道粉色荧光笔
  const plus = ret.bounds
  items.unshift(scribble([[plus.x + plus.width - 92, plus.y + plus.height * 0.62], [plus.x + plus.width + 6, plus.y + plus.height * 0.6]], { color: '#ff9fbd', width: 26, id, seed: 3 }))

  // 「let n = 0」画个框，箭头指过去，旁边写一句
  items.push({ type: 'shape', id: id(), shape: 'rect', color: ROSE, size: 3, points: boxAround(letN.bounds, 5, 1.2).map((v) => Math.round(v * 10) / 10) })
  const note = write('still here!', 600, 322, { size: 40, pen: 'ball', color: BLUE, width: 3.2, id, seed: 40 })
  items.push(...note.strokes)
  const boxRight = letN.bounds.x + letN.bounds.width + 14
  items.push({ type: 'shape', id: id(), shape: 'arrow', color: BLUE, size: 3, points: [590, 306, Math.round(boxRight + 6), 304] })

  // 问题和答案，答案贴着胶带
  line('Q: next() = ?', 90, 640, { color: ROSE, size: 46 })
  const a = line('A:', 90, 700, { color: ROSE, size: 46 })
  const ans = line('3', a.end + 30, 700, { color: INK, size: 50, width: 3.8 })
  const ay = ans.bounds.y + ans.bounds.height / 2
  items.push({
    type: 'tape',
    id: id(),
    x1: Math.round(ans.bounds.x - 26),
    y1: Math.round(ay + 3),
    x2: Math.round(ans.bounds.x + ans.bounds.width + 30),
    y2: Math.round(ay - 2),
    width: 54,
    color: '#f4a9c0',
    pattern: 'stripes'
  })
  items.push({
    type: 'text',
    id: id(),
    x: 300,
    y: 668,
    width: 600,
    text: '← 先想一想，再点一下胶带看答案',
    color: '#8a6a7a',
    fontSize: 22
  })

  // 再造一个计数器：它有自己的一份 n
  items.push({
    type: 'text',
    id: id(),
    x: 72,
    y: 812,
    width: 860,
    text: '再调用一次 counter()，会造出一份新的 n，和 next 记着的那份互不影响：',
    color: '#6b4a5c',
    fontSize: 25
  })
  line('const b = counter()', 90, 920, { size: 40 })
  const bCall = line('b()', 90, 960, { color: '#4a4560', size: 40 })
  const bOne = line('// 1', bCall.end + 26, 960, { color: '#4a4560', size: 40 })
  const ob = bOne.bounds
  items.push({
    type: 'shape',
    id: id(),
    shape: 'ellipse',
    color: GREEN,
    size: 2.6,
    points: [Math.round(ob.x + ob.width / 2), Math.round(ob.y + ob.height / 2), Math.round(ob.width / 2 + 22), Math.round(ob.height / 2 + 12), -6]
  })
  const fresh = write('fresh n!', ob.x + ob.width + 150, 962, { size: 40, pen: 'ball', color: GREEN, width: 3.2, id, seed: 60 })
  items.push(...fresh.strokes)
  items.push({ type: 'shape', id: id(), shape: 'arrow', color: GREEN, size: 3, points: [Math.round(ob.x + ob.width + 138), 948, Math.round(ob.x + ob.width + 32), 948] })

  // 角落里一颗小爱心
  items.push(
    scribble(
      [[860, 1300], [836, 1276], [828, 1258], [838, 1244], [852, 1244], [860, 1256], [868, 1244], [882, 1244], [892, 1258], [884, 1276], [860, 1300]],
      { pen: 'ball', color: ROSE, width: 3.4, id, seed: 9, step: 2.5, wobble: 0.6 }
    )
  )

  return { version: 1, width: 1000, height: 1414, paper: { kind: 'lined', color: '#fdf6e6' }, items }
}

function page2() {
  const id = idMaker(22)
  const items = []
  let seed = 300
  const label = (text, x, baseline, opts = {}) => {
    const r = write(text, x, baseline, { size: 40, color: INK, width: 3.2, id, seed: seed++, ...opts })
    items.push(...r.strokes)
    return r
  }

  const title = write('Scope chain', 72, 112, { size: 76, pen: 'fountain', color: ROSE, width: 5.6, id, seed: 5, slant: 0.16 })
  items.push(...title.strokes)
  items.push({
    type: 'text',
    id: id(),
    x: 72,
    y: 150,
    width: 860,
    text: '找一个变量的时候，先在自己这一层找，找不到就到外面一层去找，一直找到最外面（全局）为止。',
    color: '#6b4a5c',
    fontSize: 25
  })

  // 三层套在一起的作用域
  const rect = (x0, y0, x1, y1, color, fill) =>
    items.push({ type: 'shape', id: id(), shape: 'rect', color, size: 3.2, points: [x0, y0, x1, y0 + 2, x1 - 2, y1, x0 + 1, y1 - 1], ...(fill ? { fill } : {}) })
  rect(80, 280, 920, 880, BLUE, '#3f6fb50d')
  rect(150, 400, 850, 820, GREEN, '#3e8e6a10')
  rect(230, 540, 770, 760, ROSE, '#c0476e12')

  label('global', 100, 340, { color: BLUE })
  label('next', 700, 340, { color: BLUE })
  label('counter()', 172, 460, { color: GREEN })
  const nDecl = label('n = 0', 600, 462, { color: GREEN, size: 44 })
  label('() => ++n', 252, 600, { color: ROSE })
  const q = label('n ?', 330, 700, { color: ROSE, size: 44 })

  // 圈出 n = 0，下面一道薄荷色荧光笔
  const b = nDecl.bounds
  items.push({
    type: 'shape',
    id: id(),
    shape: 'ellipse',
    color: GREEN,
    size: 2.6,
    points: [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2), Math.round(b.width / 2 + 26), Math.round(b.height / 2 + 18), -4]
  })
  items.unshift(scribble([[b.x - 6, b.y + b.height - 4], [b.x + b.width + 8, b.y + b.height - 6]], { color: '#8fe3c0', width: 20, id, seed: 6 }))

  // 里面找不到 n，箭头指到外面一层
  items.push({ type: 'shape', id: id(), shape: 'arrow', color: ROSE, size: 3, points: [Math.round(q.end + 16), 682, Math.round(b.x - 34), Math.round(b.y + b.height + 14)] })

  items.push({
    type: 'text',
    id: id(),
    x: 100,
    y: 910,
    width: 800,
    text: '箭头：最里面的箭头函数自己没有 n，就去外面的 counter() 里找到了它。',
    color: '#6b4a5c',
    fontSize: 23
  })

  // 右下角画一颗小星星
  const star = []
  for (let i = 0; i <= 10; i++) {
    const r = i % 2 ? 16 : 38
    const a = (-90 + i * 36) * (Math.PI / 180)
    star.push([840 + r * Math.cos(a), 1290 + r * Math.sin(a)])
  }
  items.push({ type: 'shape', id: id(), shape: 'polygon', color: '#e0a21b', size: 3, points: star.slice(0, 10).flatMap(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]), fill: '#ffd84d66' })

  return { version: 1, width: 1000, height: 1414, paper: { kind: 'grid', color: '#ffffff' }, items }
}

export function buildPages() {
  const docs = [
    { id: 'k7q2m9xa', title: '示例笔记本 · 第 1 页', doc: page1() },
    { id: 'p3v8n1tc', title: '示例笔记本 · 第 2 页', doc: page2() }
  ]
  const pages = docs.map((d, i) => ({
    ...d,
    n: i + 1,
    entry: {
      id: d.id,
      width: d.doc.width,
      height: d.doc.height,
      json: `/ink/notebooks/${SLUG}/${d.id}.json`,
      svg: `/ink/notebooks/${SLUG}/${d.id}.svg`,
      preview: '',
      thumb: '',
      updated: `${DATE} 10:30:00`
    }
  }))
  const notebook = {
    slug: SLUG,
    title: '示例笔记本',
    description: '演示手写笔记的样子：一页 JavaScript 闭包的学习笔记，一页作用域链的小图。这是示例，博主可以随时删掉它。',
    cover: { color: '#f4b6c8', style: 'sakura' },
    paper: { kind: 'lined', color: '#fdf6e6' },
    size: 'a4-portrait',
    created: DATE,
    updated: DATE,
    example: true,
    pages: []
  }
  return { notebook, pages }
}
