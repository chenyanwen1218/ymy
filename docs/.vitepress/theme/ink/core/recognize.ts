/*
 * 形状识别：一笔画完、笔停住不动时调用，认得出是直线、箭头、矩形、椭圆、三角形、多边形，
 * 就返回规整的图形，认不出返回 null。
 * 现在是占位（总是认不出），「手写核心」模块来实现。不要改函数名和参数。
 */
import type { ShapeItem } from '../types'

/**
 * points：这一笔的点 [x, y, 压力, ...]（页面单位）
 * 返回不带 id 的 ShapeItem，颜色和粗细由调用方填（style 里给的）
 */
export function recognizeShape(
  points: number[],
  style: { color: string; size: number }
): Omit<ShapeItem, 'id'> | null {
  void points
  void style
  return null
}
