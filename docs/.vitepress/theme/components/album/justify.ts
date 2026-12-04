/*
 * 照片墙怎么分行：每一行的照片一样高、左右撑满（两端对齐），照片不裁切。
 * 分行在渲染时就算好，构建出来的页面里已经排好，图片加载出来也不会跳。
 * 照片墙的宽度分三档，每档各算一种分法，样式里按照片墙的宽度选用（见 PhotoGrid.vue）。
 *
 * 每一档有一个目标：一行照片的宽高比加起来大约是多少（照片墙宽 ÷ 想要的行高）。
 * 用动态规划挑一种分法，让每一行的高度都尽量接近想要的高度（太高、太矮都算偏离）。
 * 最后一行照片不够时不拉伸，保持想要的高度靠左放；差得不多时（80% 以上）还是拉伸撑满。
 */

/** 三档的目标，从窄到宽：手机竖屏、手机横屏和小平板、电脑 */
export const TIER_TARGETS = [2.5, 3.2, 4] as const

/** 一行最多几张 */
const MAX_PER_ROW = 8
/** 最后一行的宽高比之和到目标的这么多以上时，拉伸撑满 */
const STRETCH_LAST = 0.8

/** 一张照片在某一档里的排法 */
export interface Slot {
  /** 占这一行（扣掉照片间的空隙后）宽度的几分之几 */
  f: number
  /** 这一行有几张，算空隙用 */
  k: number
  /** 1：这一行撑满（吸收取整剩下的零点几像素）；0：最后一行，不拉伸 */
  g: 0 | 1
}

const round = (n: number) => Math.round(n * 1e6) / 1e6

export function planRows(ratios: number[], target: number): Slot[] {
  const n = ratios.length
  if (!n) return []
  // best[i]：前 i 张分好行的最小偏离；from[i]：这种分法里最后一行从第几张开始
  const best = new Array<number>(n + 1).fill(Infinity)
  const from = new Array<number>(n + 1).fill(0)
  best[0] = 0
  for (let i = 1; i <= n; i++) {
    let sum = 0
    for (let j = i - 1; j >= 0 && i - j <= MAX_PER_ROW; j--) {
      sum += ratios[j]
      // 最后一行不够长时不拉伸，不算偏离
      const cost = i === n && sum <= target ? 0 : Math.log(sum / target) ** 2
      if (best[j] + cost < best[i]) {
        best[i] = best[j] + cost
        from[i] = j
      }
    }
  }
  const slots = new Array<Slot>(n)
  for (let end = n; end > 0; end = from[end]) {
    const start = from[end]
    let sum = 0
    for (let k = start; k < end; k++) sum += ratios[k]
    const short = end === n && sum < target * STRETCH_LAST
    const total = short ? target : sum
    for (let k = start; k < end; k++) slots[k] = { f: round(ratios[k] / total), k: end - start, g: short ? 0 : 1 }
  }
  return slots
}
