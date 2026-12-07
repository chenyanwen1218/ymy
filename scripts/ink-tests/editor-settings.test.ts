/*
 * 编辑器的工具设置（ink/editor/tools.ts）存在浏览器里：字体记住、最近调的颜色、以前存的颜色照样能读。
 * Node 里没有 localStorage：先放一个假的，再引入 tools.ts（它在第一次 useInkSettings 时才读）。
 */
import '../writer-tests/_setup.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const mem = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k)
  }
})

const KEY = 'ink-editor:settings'
// 以前版本存的设置：颜色是旧的颜色表里的，没有 font、recentColors
mem.set(
  KEY,
  JSON.stringify({
    tool: 'text',
    pen: 'brush',
    eraserMode: 'stroke',
    tapePattern: 'dots',
    memory: {
      fountain: { color: '#2e9873', size: 2 },
      ball: { color: '#E0508A', size: 0 },
      brush: { color: 'not-a-color', size: 1 },
      text: { color: '#fbf6f1', size: 1 },
      tape: { color: '#f4a7c3', size: 1 },
      highlighter: { color: '#ffe04a', size: 1 }
    },
    font: 'longcang',
    recentColors: ['#123456', 'bad', '#ABCDEF'],
    fingerDraw: false,
    penSeen: true
  })
)

const tools: typeof import('../../docs/.vitepress/theme/ink/editor/tools.ts') = await import(
  new URL('../../docs/.vitepress/theme/ink/editor/tools.ts', import.meta.url).href
)
const { nextTick } = await import('vue')

test('以前存的设置照样能读：旧颜色表里的颜色留着（当成自己调的颜色），坏的用默认', () => {
  const s = tools.useInkSettings()
  assert.equal(s.tool, 'text')
  assert.equal(s.pen, 'brush')
  assert.equal(s.memory.fountain.color, '#2e9873')
  assert.equal(s.memory.fountain.size, 2)
  assert.equal(s.memory.ball.color, '#e0508a')
  assert.equal(s.memory.brush.color, '#2b2140')
  assert.equal(s.memory.tape.color, '#f4a7c3')
  assert.equal(s.memory.highlighter.color, '#ffe04a')
  assert.equal(s.fingerDraw, false)
})

test('文字工具记住上次的字体；最近调的颜色去掉坏的', async () => {
  const s = tools.useInkSettings()
  assert.equal(s.font, 'longcang')
  assert.deepEqual(s.recentColors, ['#123456', '#abcdef'])
  s.font = 'kuaile'
  s.recentColors = ['#ee90b1', ...s.recentColors]
  await nextTick()
  const saved = JSON.parse(mem.get(KEY)!)
  assert.equal(saved.font, 'kuaile')
  assert.deepEqual(saved.recentColors, ['#ee90b1', '#123456', '#abcdef'])
})

test('顶栏的颜色：笔两排（深色纸上是亮的版本），荧光笔、胶带各一排', () => {
  const light = tools.paletteOf('fountain', false)
  const dark = tools.paletteOf('fountain', true)
  assert.equal(light.length, 2)
  assert.equal(light[0][0].color, '#2b2140')
  assert.equal(dark[0][0].color, '#fbf6f1')
  assert.equal(tools.paletteOf('highlighter').length, 1)
  assert.equal(tools.paletteOf('tape')[0], tools.TAPE_COLORS)
  assert.equal(tools.INK_COLORS.length, 8)
  assert.equal(tools.PAPER_COLORS.length, 10)
})
