/*
 * 一笔的样子：用 perfect-freehand 按压感算出笔画的轮廓（一个多边形），SVG 和 canvas 都用这个轮廓画。
 * 「手写核心」模块负责调各支笔的手感，不要改函数名和参数。
 */
import { getStroke } from 'perfect-freehand'
import type { PenKind, StrokeItem } from '../types'

/** 荧光笔的透明度（颜色本身不带透明度，画的时候统一加） */
export const HIGHLIGHTER_OPACITY = 0.35

/** 各支笔的手感：thinning 压感对粗细的影响，越大越明显；smoothing、streamline 让线更顺 */
const PEN_OPTIONS: Record<PenKind, { thinning: number; smoothing: number; streamline: number; taper?: number }> = {
  fountain: { thinning: 0.6, smoothing: 0.5, streamline: 0.45 },
  ball: { thinning: 0.15, smoothing: 0.5, streamline: 0.4 },
  brush: { thinning: 0.85, smoothing: 0.6, streamline: 0.5, taper: 0.6 },
  highlighter: { thinning: 0, smoothing: 0.6, streamline: 0.6 }
}

/** [x, y, 压力, x, y, 压力, ...] → [[x, y, 压力], ...] */
export function toPointTriples(points: number[]): [number, number, number][] {
  const out: [number, number, number][] = []
  for (let i = 0; i + 2 < points.length; i += 3) out.push([points[i], points[i + 1], points[i + 2]])
  return out
}

/**
 * 一笔的轮廓。last：这一笔已经画完了（画完的笔尾会收得更好看）。
 * 返回多边形的顶点 [[x, y], ...]，页面单位。
 */
export function strokeOutline(item: Pick<StrokeItem, 'pen' | 'size' | 'points'>, last = true): number[][] {
  const o = PEN_OPTIONS[item.pen] ?? PEN_OPTIONS.fountain
  const len = item.size * 6
  return getStroke(toPointTriples(item.points), {
    size: item.size,
    thinning: o.thinning,
    smoothing: o.smoothing,
    streamline: o.streamline,
    simulatePressure: false,
    last,
    start: o.taper ? { taper: len * o.taper, cap: true } : { cap: true },
    end: o.taper ? { taper: len * o.taper, cap: true } : { cap: true }
  })
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** 多边形顶点 → SVG 路径（用二次曲线连起来，比直线更圆滑）。坐标保留 1 位小数 */
export function outlineToPath(outline: number[][]): string {
  const n = outline.length
  if (n < 2) return ''
  if (n < 4) return `M${outline.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`
  const [x0, y0] = outline[0]
  const [x1, y1] = outline[1]
  let d = `M${r1(x0)} ${r1(y0)}Q${r1(x1)} ${r1(y1)} ${r1((x1 + outline[2][0]) / 2)} ${r1((y1 + outline[2][1]) / 2)}T`
  for (let i = 2; i < n - 1; i++) {
    const [ax, ay] = outline[i]
    const [bx, by] = outline[i + 1]
    d += `${r1((ax + bx) / 2)} ${r1((ay + by) / 2)} `
  }
  return d.trimEnd() + 'Z'
}

/** 一笔的 SVG 路径（canvas 上用 new Path2D(这个字符串) 画） */
export function strokePathData(item: Pick<StrokeItem, 'pen' | 'size' | 'points'>, last = true): string {
  return outlineToPath(strokeOutline(item, last))
}
