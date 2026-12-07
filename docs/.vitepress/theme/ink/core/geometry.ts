/*
 * 位置和形状的计算：范围、点中了没有、套索圈住了哪些、移动缩放旋转、局部擦除。
 * 现在是能用的简单版本，「手写核心」模块会把它做准。不要改导出的函数名和参数。
 */
import type { InkItem, StrokeItem } from '../types'
import { randomInkId } from './doc'
import { tapeCorners } from './render'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

/** 仿射变换 [a, b, c, d, e, f]：x' = a·x + c·y + e，y' = b·x + d·y + f（和 canvas 的 setTransform 一样） */
export type Matrix = [number, number, number, number, number, number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

export function translate(dx: number, dy: number): Matrix {
  return [1, 0, 0, 1, dx, dy]
}
/** 以 (cx, cy) 为中心缩放 */
export function scaleAround(s: number, cx: number, cy: number): Matrix {
  return [s, 0, 0, s, cx - s * cx, cy - s * cy]
}
/** 以 (cx, cy) 为中心旋转（角度） */
export function rotateAround(deg: number, cx: number, cy: number): Matrix {
  const r = (deg * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  return [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy]
}
/** 先做 m1 再做 m2 */
export function multiply(m1: Matrix, m2: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = m1
  const [a2, b2, c2, d2, e2, f2] = m2
  return [a2 * a1 + c2 * b1, b2 * a1 + d2 * b1, a2 * c1 + c2 * d1, b2 * c1 + d2 * d1, a2 * e1 + c2 * f1 + e2, b2 * e1 + d2 * f1 + f2]
}
export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

function boundsOfPoints(xy: number[], step: number, pad = 0): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i + 1 < xy.length; i += step) {
    minX = Math.min(minX, xy[i])
    maxX = Math.max(maxX, xy[i])
    minY = Math.min(minY, xy[i + 1])
    maxY = Math.max(maxY, xy[i + 1])
  }
  if (minX === Infinity) return { x: 0, y: 0, width: 0, height: 0 }
  return { x: minX - pad, y: minY - pad, width: maxX - minX + pad * 2, height: maxY - minY + pad * 2 }
}

/** 一样东西占的范围（页面单位，没旋转的外框） */
export function itemBounds(item: InkItem): Rect {
  switch (item.type) {
    case 'stroke':
      return boundsOfPoints(item.points, 3, item.size / 2)
    case 'shape': {
      if (item.shape === 'ellipse') {
        const [cx, cy, rx, ry] = item.points
        const r = Math.max(Math.abs(rx), Math.abs(ry))
        return { x: cx - r - item.size / 2, y: cy - r - item.size / 2, width: r * 2 + item.size, height: r * 2 + item.size }
      }
      return boundsOfPoints(item.points, 2, item.size / 2 + (item.shape === 'arrow' ? Math.max(item.size * 4, 18) : 0))
    }
    case 'image':
    case 'text': {
      const h = item.type === 'image' ? item.height : item.fontSize * 1.4 * Math.max(1, item.text.split('\n').length)
      return { x: item.x, y: item.y, width: item.width, height: h }
    }
    case 'tape':
      return boundsOfPoints(tapeCorners(item), 2)
  }
}

/** 一批东西合起来的范围；空的返回 null */
export function boundsOf(items: InkItem[]): Rect | null {
  if (!items.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const it of items) {
    const b = itemBounds(it)
    minX = Math.min(minX, b.x)
    minY = Math.min(minY, b.y)
    maxX = Math.max(maxX, b.x + b.width)
    maxY = Math.max(maxY, b.y + b.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const len2 = dx * dx + dy * dy
  const t = len2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)) : 0
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

/** (x, y) 是不是点中了这样东西（tolerance：允许偏差多少页面单位） */
export function hitTest(item: InkItem, x: number, y: number, tolerance: number): boolean {
  if (item.type === 'stroke') {
    const p = item.points
    const t = tolerance + item.size / 2
    if (p.length === 3) return Math.hypot(x - p[0], y - p[1]) <= t
    for (let i = 0; i + 5 < p.length; i += 3) if (distToSegment(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]) <= t) return true
    return false
  }
  const b = itemBounds(item)
  return x >= b.x - tolerance && x <= b.x + b.width + tolerance && y >= b.y - tolerance && y <= b.y + b.height + tolerance
}

/** 点在不在多边形里（polygon：[x, y, x, y, ...]） */
export function pointInPolygon(x: number, y: number, polygon: number[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
    const xi = polygon[i]
    const yi = polygon[i + 1]
    const xj = polygon[j]
    const yj = polygon[j + 1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** 套索圈住了哪些东西（返回 id）。笔迹有一大半的点在圈里就算圈住 */
export function itemsInLasso(items: InkItem[], polygon: number[]): string[] {
  const out: string[] = []
  for (const it of items) {
    if (it.type === 'stroke') {
      let inside = 0
      let total = 0
      for (let i = 0; i + 1 < it.points.length; i += 3) {
        total++
        if (pointInPolygon(it.points[i], it.points[i + 1], polygon)) inside++
      }
      if (total && inside / total >= 0.6) out.push(it.id)
    } else {
      const b = itemBounds(it)
      if (pointInPolygon(b.x + b.width / 2, b.y + b.height / 2, polygon)) out.push(it.id)
    }
  }
  return out
}

/** 变换的缩放倍数（等比例缩放时就是倍数） */
function scaleOf(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]))
}
function rotationOf(m: Matrix): number {
  return (Math.atan2(m[1], m[0]) * 180) / Math.PI
}

/** 移动、缩放、旋转一样东西，返回新的（id 不变）。只支持等比例缩放和旋转 */
export function transformItem<T extends InkItem>(item: T, m: Matrix): T {
  const s = scaleOf(m)
  const rot = rotationOf(m)
  switch (item.type) {
    case 'stroke': {
      const p = item.points.slice()
      for (let i = 0; i + 1 < p.length; i += 3) [p[i], p[i + 1]] = apply(m, p[i], p[i + 1])
      return { ...item, points: p, size: item.size * s }
    }
    case 'shape': {
      if (item.shape === 'ellipse') {
        const [cx, cy, rx, ry, r = 0] = item.points
        const [ncx, ncy] = apply(m, cx, cy)
        return { ...item, points: [ncx, ncy, rx * s, ry * s, r + rot], size: item.size * s }
      }
      const p = item.points.slice()
      for (let i = 0; i + 1 < p.length; i += 2) [p[i], p[i + 1]] = apply(m, p[i], p[i + 1])
      return { ...item, points: p, size: item.size * s }
    }
    case 'image': {
      const [cx, cy] = apply(m, item.x + item.width / 2, item.y + item.height / 2)
      const w = item.width * s
      const h = item.height * s
      return { ...item, x: cx - w / 2, y: cy - h / 2, width: w, height: h, rotation: ((item.rotation ?? 0) + rot) % 360 || undefined }
    }
    case 'text': {
      const [x, y] = apply(m, item.x, item.y)
      return { ...item, x, y, width: item.width * s, fontSize: item.fontSize * s }
    }
    case 'tape': {
      const [x1, y1] = apply(m, item.x1, item.y1)
      const [x2, y2] = apply(m, item.x2, item.y2)
      return { ...item, x1, y1, x2, y2, width: item.width * s }
    }
  }
  return item
}

/**
 * 局部擦除：橡皮是以 (x, y) 为圆心、半径 radius 的圆。
 * 返回这一笔剩下的几段（擦断了就是两段，全擦掉就是空的，没碰到就原样返回 [item]）。新分出来的段用新的 id。
 */
export function eraseFromStroke(item: StrokeItem, x: number, y: number, radius: number): StrokeItem[] {
  const p = item.points
  const r = radius + item.size / 2
  const segments: number[][] = []
  let cur: number[] = []
  let touched = false
  for (let i = 0; i + 2 < p.length; i += 3) {
    if (Math.hypot(p[i] - x, p[i + 1] - y) <= r) {
      touched = true
      if (cur.length) segments.push(cur)
      cur = []
    } else cur.push(p[i], p[i + 1], p[i + 2])
  }
  if (cur.length) segments.push(cur)
  if (!touched) return [item]
  return segments.filter((s) => s.length >= 6).map((points, i) => ({ ...item, id: i === 0 ? item.id : randomInkId(), points }))
}
