/*
 * 工具、颜色、粗细。每个工具记住自己上次用的颜色和粗细，存在这台设备的浏览器里，下次打开还是那样。
 * 颜色挑的是樱花粉主题里的颜色，白纸、米黄纸、粉色纸、深色纸上都看得清（深色纸上用最后一个「月白」）。
 */
import { effectScope, reactive, watch } from 'vue'
import type { PaperKind, TapeItem } from '../types'

export type ToolId = 'pen' | 'highlighter' | 'eraser' | 'lasso' | 'shape' | 'tape' | 'text'
/** 三支有压感的笔 */
export type DrawPen = 'fountain' | 'ball' | 'brush'
/** 整笔擦掉，还是只擦碰到的那一段 */
export type EraserMode = 'stroke' | 'partial'
export type TapePattern = NonNullable<TapeItem['pattern']>
/** 记颜色和粗细用的键：三支笔各记各的 */
export type ToolKey = DrawPen | 'highlighter' | 'shape' | 'tape' | 'eraser' | 'text'

export interface Swatch {
  color: string
  name: string
}

/** 笔、形状、文字的颜色 */
export const INK_COLORS: Swatch[] = [
  { color: '#2b2140', name: '墨黑' },
  { color: '#e0508a', name: '樱粉' },
  { color: '#e0603c', name: '珊瑚橙' },
  { color: '#2e9873', name: '竹青' },
  { color: '#3377d0', name: '天蓝' },
  { color: '#8a5ad3', name: '紫藤' },
  { color: '#fbf6f1', name: '月白' }
]

/** 荧光笔的颜色（画的时候半透明） */
export const HIGHLIGHT_COLORS: Swatch[] = [
  { color: '#ffe04a', name: '柠檬黄' },
  { color: '#ff8fbc', name: '樱花粉' },
  { color: '#ffb066', name: '蜜桃橙' },
  { color: '#7fe0a6', name: '薄荷绿' },
  { color: '#7cc6ff', name: '天空蓝' },
  { color: '#c4a4ff', name: '薰衣草' },
  { color: '#ff8a80', name: '珊瑚红' }
]

/** 胶带的颜色 */
export const TAPE_COLORS: Swatch[] = [
  { color: '#f4a7c3', name: '樱粉' },
  { color: '#f3dca6', name: '奶油黄' },
  { color: '#a9dcc4', name: '薄荷绿' },
  { color: '#a9c7ec', name: '雾蓝' },
  { color: '#cdb9ee', name: '薰衣草' },
  { color: '#f6c2a1', name: '蜜桃' },
  { color: '#8f8189', name: '烟灰' }
]

/**
 * 每个工具的三档粗细。
 * 笔、荧光笔、形状：线的粗细（页面单位）；胶带：宽度（页面单位）；
 * 文字：字号（页面单位）；橡皮：半径（屏幕像素，放大缩小时手感一样）
 */
/*
 * 怎么定的：A4 竖版一页宽 1000，横线纸一行高 40（PAPER_GAP），整页放进 iPad 屏幕时一行字大约 15 ~ 20 高。
 * 笔按平常写字的力度（Apple Pencil 压力 0.3 左右）画出来正好是这个粗细，按重了变粗。
 * 中档的钢笔 3.5 差不多是 8 毫米横线本上的 0.5 毫米笔；荧光笔中档盖住半行字，粗档盖住一整行；
 * 胶带中档正好盖住一行字；文字中档 28，行高 1.4 倍差不多就是一行横线
 */
export const SIZES: Record<ToolKey, [number, number, number]> = {
  fountain: [2, 3.5, 6],
  ball: [1.6, 2.8, 4.8],
  brush: [4, 8, 14],
  highlighter: [14, 22, 34],
  shape: [2, 3.5, 6],
  tape: [28, 44, 66],
  eraser: [8, 16, 32],
  text: [20, 28, 40]
}

export const SIZE_NAMES = ['细', '中', '粗'] as const

export const PEN_NAMES: Record<DrawPen, string> = { fountain: '钢笔', ball: '圆珠笔', brush: '毛笔' }

export const TOOL_NAMES: Record<ToolId, string> = {
  pen: '笔',
  highlighter: '荧光笔',
  eraser: '橡皮',
  lasso: '套索',
  shape: '形状',
  tape: '胶带',
  text: '文字'
}

export const TAPE_PATTERNS: { id: TapePattern; name: string }[] = [
  { id: 'solid', name: '纯色' },
  { id: 'stripes', name: '斜条纹' },
  { id: 'grid', name: '格子' },
  { id: 'dots', name: '圆点' }
]

export const PAPER_KINDS: { id: PaperKind; name: string }[] = [
  { id: 'blank', name: '空白' },
  { id: 'lined', name: '横线' },
  { id: 'grid', name: '方格' },
  { id: 'dotted', name: '点阵' },
  { id: 'cornell', name: '康奈尔' }
]

export const PAPER_COLORS: Swatch[] = [
  { color: '#ffffff', name: '白色' },
  { color: '#fbf5e6', name: '米黄' },
  { color: '#fdf0f4', name: '樱粉' },
  { color: '#2a2330', name: '深色' }
]

export function paletteOf(key: ToolKey): Swatch[] {
  if (key === 'highlighter') return HIGHLIGHT_COLORS
  if (key === 'tape') return TAPE_COLORS
  return INK_COLORS
}

interface ToolMemory {
  color: string
  /** 第几档粗细（0、1、2） */
  size: number
}

const STORAGE_KEY = 'ink-editor:settings'

function defaults() {
  const memory = {} as Record<ToolKey, ToolMemory>
  for (const key of Object.keys(SIZES) as ToolKey[]) memory[key] = { color: paletteOf(key)[0].color, size: 1 }
  memory.highlighter.size = 1
  return {
    tool: 'pen' as ToolId,
    pen: 'fountain' as DrawPen,
    eraserMode: 'partial' as EraserMode,
    tapePattern: 'stripes' as TapePattern,
    memory,
    /** 用手指画：没有笔的设备上默认开着；见过 Apple Pencil 以后自动关掉 */
    fingerDraw: true,
    /** 这台设备上用过笔 */
    penSeen: false
  }
}

export type InkSettings = ReturnType<typeof defaults>

function load(): InkSettings {
  const d = defaults()
  if (typeof localStorage === 'undefined') return d
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return d
    if (Object.keys(TOOL_NAMES).includes(raw.tool)) d.tool = raw.tool
    if (raw.pen in PEN_NAMES) d.pen = raw.pen
    if (raw.eraserMode === 'stroke' || raw.eraserMode === 'partial') d.eraserMode = raw.eraserMode
    if (TAPE_PATTERNS.some((p) => p.id === raw.tapePattern)) d.tapePattern = raw.tapePattern
    if (typeof raw.fingerDraw === 'boolean') d.fingerDraw = raw.fingerDraw
    if (typeof raw.penSeen === 'boolean') d.penSeen = raw.penSeen
    for (const key of Object.keys(d.memory) as ToolKey[]) {
      const m = raw.memory?.[key]
      if (!m) continue
      if (paletteOf(key).some((s) => s.color === m.color)) d.memory[key].color = m.color
      if ([0, 1, 2].includes(m.size)) d.memory[key].size = m.size
    }
  } catch {
    /* 存的东西坏了：用默认的 */
  }
  return d
}

let store: InkSettings | null = null

/** 工具设置（整个网站共用一份，打开过一次编辑器以后一直在内存里） */
export function useInkSettings(): InkSettings {
  if (store) return store
  const s = reactive(load()) as InkSettings
  store = s
  if (typeof localStorage !== 'undefined') {
    // 放在单独的作用域里：第一次打开的编辑器关掉以后，改了设置也照样存（不跟着那个编辑器一起停掉）
    effectScope(true).run(() =>
      watch(
        s,
        () => {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
          } catch {
            /* 存不了（隐私模式）：只在这次打开期间记住 */
          }
        },
        { deep: true }
      )
    )
  }
  return s
}

/** 现在这个工具记颜色、粗细用的键；套索没有 */
export function toolKey(s: InkSettings): ToolKey | null {
  switch (s.tool) {
    case 'pen':
      return s.pen
    case 'lasso':
      return null
    default:
      return s.tool
  }
}

export function currentColor(s: InkSettings, key: ToolKey): string {
  return s.memory[key].color
}

export function currentSize(s: InkSettings, key: ToolKey): number {
  return SIZES[key][s.memory[key].size] ?? SIZES[key][1]
}
