/*
 * 新建一页、起名字、检查从仓库读出来的 JSON。
 * Node 端和浏览器端都能用（不碰 window、document）。
 * 接口由协调者定，「手写核心」模块可以改实现，不要改函数名和参数。
 */
import { PAGE_SIZES, type InkDoc, type InkItem, type PageSizeKind, type Paper, type PaperKind, type PenKind } from '../types'

/** 默认的纸：白色方格 */
export const DEFAULT_PAPER: Paper = { kind: 'grid', color: '#ffffff' }

/** 新建一页空白的手写 */
export function createDoc(size: PageSizeKind = 'a4-portrait', paper: Partial<Paper> = {}): InkDoc {
  const { width, height } = PAGE_SIZES[size]
  return { version: 1, width, height, paper: { ...DEFAULT_PAPER, ...paper }, items: [] }
}

/** 8 位小写字母和数字，第一位是字母，例如 k3j9x2ab（笔迹、图片、手写页的名字都用它） */
export function randomInkId(length = 8): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz'
  const chars = letters + '0123456789'
  const bytes = new Uint8Array(length)
  globalThis.crypto.getRandomValues(bytes)
  let out = letters[bytes[0] % letters.length]
  for (let i = 1; i < length; i++) out += chars[bytes[i] % chars.length]
  return out
}

const PAPER_KINDS: PaperKind[] = ['blank', 'lined', 'grid', 'dotted']
const PENS: PenKind[] = ['fountain', 'ball', 'brush', 'highlighter']
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)
const nums = (v: unknown): number[] | null => (Array.isArray(v) && v.every(isNum) ? (v as number[]) : null)

/**
 * 检查从仓库读出来的手写 JSON，去掉认不出来的东西，返回能放心用的 InkDoc。
 * 整个文件都不对（不是手写数据）时抛出 Error，message 是给人看的中文。
 */
export function normalizeDoc(raw: unknown): InkDoc {
  const r = raw as Partial<InkDoc> | null
  if (!r || typeof r !== 'object' || r.version !== 1 || !isNum(r.width) || !isNum(r.height)) {
    throw new Error('这不是能打开的手写文件（格式不对，或者是更新的版本写的）。')
  }
  const paper: Paper = {
    kind: PAPER_KINDS.includes(r.paper?.kind as PaperKind) ? (r.paper!.kind as PaperKind) : DEFAULT_PAPER.kind,
    color: isColor(r.paper?.color) ? r.paper!.color : DEFAULT_PAPER.color
  }
  const items: InkItem[] = []
  for (const it of Array.isArray(r.items) ? r.items : []) {
    const item = it as InkItem
    if (!item || typeof item !== 'object' || typeof item.id !== 'string') continue
    switch (item.type) {
      case 'stroke':
        if (PENS.includes(item.pen) && isColor(item.color) && isNum(item.size) && nums(item.points) && item.points.length % 3 === 0) items.push(item)
        break
      case 'shape':
        if (isColor(item.color) && isNum(item.size) && nums(item.points) && (item.fill === undefined || isColor(item.fill))) items.push(item)
        break
      case 'image':
        if (typeof item.src === 'string' && /^\/ink\/images\/[a-z0-9]+\.(webp|jpg|png)$/.test(item.src) && [item.x, item.y, item.width, item.height].every(isNum)) items.push(item)
        break
      case 'text':
        if (typeof item.text === 'string' && isColor(item.color) && [item.x, item.y, item.width, item.fontSize].every(isNum)) items.push(item)
        break
      case 'tape':
        if (isColor(item.color) && [item.x1, item.y1, item.x2, item.y2, item.width].every(isNum)) items.push(item)
        break
    }
  }
  return { version: 1, width: r.width, height: r.height, paper, items }
}

/** 这一页有没有画东西 */
export function isEmptyDoc(doc: InkDoc): boolean {
  return doc.items.length === 0
}
