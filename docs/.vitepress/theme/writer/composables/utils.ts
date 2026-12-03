/* 写作台界面用的小工具：时间格式、错误文字、随机 id、默认网址 */
import { toRaw } from 'vue'
import type { LocalDraft } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')

/** Date → 'YYYY-MM-DD HH:mm:ss'（本地时间） */
export function formatDateTime(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

const DATE_RE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/

/** 'YYYY-MM-DD HH:mm:ss'（也认 datetime-local 的 'YYYY-MM-DDTHH:mm'）拆成数字；格式不对返回 null */
function dateParts(value?: string) {
  const m = value?.trim().match(DATE_RE)
  if (!m) return null
  const [y, mo, d, h = '0', mi = '0', s = '0'] = m.slice(1)
  return { y: +y, mo: +mo, d: +d, h: +h, mi: +mi, s: +s }
}

/** 只到日期：2026-12-03 */
export function showDate(value?: string) {
  const p = dateParts(value)
  return p ? `${p.y}-${pad(p.mo)}-${pad(p.d)}` : ''
}

/** 到分钟：2026-12-03 10:00 */
export function showDateTime(value?: string) {
  const p = dateParts(value)
  return p ? `${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}` : ''
}

/** 排序用的数字，越新越大；格式不对是 0 */
export function dateSortKey(value?: string) {
  const p = dateParts(value)
  return p ? Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) : 0
}

/** 'YYYY-MM-DD HH:mm:ss' → input[type=datetime-local] 的值 'YYYY-MM-DDTHH:mm' */
export function toInputValue(value?: string) {
  const p = dateParts(value)
  return p ? `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}` : ''
}

/** input[type=datetime-local] 的值 → 'YYYY-MM-DD HH:mm:ss'。秒沿用原来的值（输入框只到分钟） */
export function fromInputValue(input: string, previous?: string) {
  const p = dateParts(input)
  if (!p) return ''
  const old = dateParts(previous)
  const s = old && old.y === p.y && old.mo === p.mo && old.d === p.d && old.h === p.h && old.mi === p.mi ? old.s : 0
  return `${p.y}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}:${pad(s)}`
}

/** 毫秒时间 → 「今天 10:05」「昨天 10:05」「12月1日 10:05」 */
export function friendlyTime(ms: number, now = new Date()) {
  const d = new Date(ms)
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`
  const md = `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}年${md}`
}

/** 错误 → 给用户看的中文。WriterError 的 message 本来就是中文说明 */
export function errorText(err: unknown) {
  if (err && typeof err === 'object' && (err as Error).name === 'WriterError' && (err as Error).message) {
    return (err as Error).message
  }
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  return msg ? `出了点问题：${msg}` : '出了点问题，请重试'
}

/** WriterError 的 code（unauthorized、conflict 等）；不是 WriterError 时返回 undefined */
export function errorCode(err: unknown): string | undefined {
  if (err && typeof err === 'object' && (err as Error).name === 'WriterError') {
    return (err as { code?: string }).code
  }
  return undefined
}

/** 16 位的随机 id。crypto.randomUUID 只在 https 下有，用 getRandomValues 在局域网 http 下也能用 */
export function randomId() {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** 新文章默认的网址名：post-年月日-时分，和 npm run new 一样；已经有了就在后面加 -2、-3 */
export function defaultSlug(now: Date, taken: (slug: string) => boolean) {
  const base = `post-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
  let slug = base
  for (let n = 2; taken(slug); n++) slug = `${base}-${n}`
  return slug
}

/** 属性按名字排好、去掉空值：先删后加同一个属性（例如移除封面再选回同一张）不算改过 */
function stableEntries(o: object) {
  const rec = o as Record<string, unknown>
  return Object.keys(rec)
    .sort()
    .filter((k) => rec[k] !== undefined && rec[k] !== '')
    .map((k) => [k, rec[k]])
}

/**
 * 稿子里决定「有没有改过」的部分，拼成一个字符串方便比较。
 * 不含 imageIds：插入图片时正文或封面一定会跟着变，插进去又删掉的图片不算改动
 */
export function draftSnapshot(d: LocalDraft) {
  return JSON.stringify([d.slug, stableEntries(d.post.meta), d.post.extra, d.post.body])
}

/** 一层层去掉 Vue 的响应式包装；普通对象和数组会复制一份，Date、Blob 这些原样保留 */
function deepRaw(value: unknown): unknown {
  const v = toRaw(value)
  if (Array.isArray(v)) return v.map(deepRaw)
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(v)) out[key] = deepRaw((v as Record<string, unknown>)[key])
    return out
  }
  return v
}

/** 深拷贝成普通对象，才能存进 IndexedDB（响应式对象存不进去） */
export function plainCopy<T>(value: T): T {
  const raw = deepRaw(value)
  try {
    return structuredClone(raw) as T
  } catch {
    return raw as T
  }
}
