/*
 * 即刻的时间。文件里写的是北京时间（'YYYY-MM-DD HH:mm:ss'，和文章一样），
 * 不管看的人在哪个时区，「昨天」「12月1日」都按北京时间算，和写的时候看到的一样。
 * Node 端和浏览器端都用，不要在这里引入 Vue。
 */

const HOUR = 3600_000
/** 北京时间比 UTC 早 8 小时 */
const BEIJING = 8 * HOUR

const pad = (n: number) => String(n).padStart(2, '0')

export interface Parts {
  y: number
  mo: number
  d: number
  h: number
  mi: number
  s: number
}

const DATE_RE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/

/** 'YYYY-MM-DD HH:mm:ss' 拆成数字；格式不对返回 null */
export function parseParts(value: string): Parts | null {
  const m = DATE_RE.exec(value.trim())
  if (!m) return null
  const [y, mo, d, h = '0', mi = '0', s = '0'] = m.slice(1)
  return { y: +y, mo: +mo, d: +d, h: +h, mi: +mi, s: +s }
}

/** 北京时间的年月日时分秒 → 真正的时间戳（毫秒） */
export function beijingToTimestamp(p: Parts): number {
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - BEIJING
}

/** 时间戳 → 北京时间的年月日时分秒 */
export function timestampToBeijing(ms: number): Parts {
  const d = new Date(ms + BEIJING)
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    s: d.getUTCSeconds()
  }
}

/** 'YYYY-MM-DD HH:mm:ss' */
export function formatParts(p: Parts): string {
  return `${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`
}

/** <time datetime> 用的写法：2026-12-04T21:30:00+08:00 */
export function isoBeijing(ms: number): string {
  const p = timestampToBeijing(ms)
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}+08:00`
}

/** 鼠标移上去时显示的完整时间：2026-12-04 21:30 */
export function fullTime(ms: number): string {
  const p = timestampToBeijing(ms)
  return `${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}`
}

/** 北京时间的「第几天」，用来判断是不是同一天、是不是昨天 */
function dayNumber(ms: number): number {
  return Math.floor((ms + BEIJING) / (24 * HOUR))
}

/**
 * 好读的时间：刚刚 / 5 分钟前 / 3 小时前 / 昨天 21:30 / 12月1日 / 2025年12月1日。
 * now 为 null 时（服务端渲染、页面刚加载还没挂载时）不知道现在几点，显示完整的日期，
 * 挂载以后再换成「几小时前」，这样服务端和浏览器渲染出来的一样，不会对不上。
 * short：只要日期，不要几点（首页滚动条用）。
 */
export function friendlyTime(ms: number, now: number | null, short = false): string {
  const p = timestampToBeijing(ms)
  const hm = `${pad(p.h)}:${pad(p.mi)}`
  if (now === null) return short ? `${p.mo}月${p.d}日` : `${p.y}年${p.mo}月${p.d}日 ${hm}`
  const diff = now - ms
  // 写在将来的时间（手动写错了，或者这台设备的时钟慢了）：直接显示日期
  if (diff < -60_000) return `${p.y}年${p.mo}月${p.d}日 ${hm}`
  if (diff < 60_000) return '刚刚'
  if (diff < HOUR) return `${Math.floor(diff / 60_000)} 分钟前`
  const days = dayNumber(now) - dayNumber(ms)
  if (days === 0) return `${Math.floor(diff / HOUR)} 小时前`
  if (days === 1) return short ? '昨天' : `昨天 ${hm}`
  if (p.y === timestampToBeijing(now).y) return `${p.mo}月${p.d}日`
  return `${p.y}年${p.mo}月${p.d}日`
}
