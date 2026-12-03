/*
 * 文章全文 ↔ ParsedPost。
 * - 读：拆出开头两行 --- 之间的 front matter（YAML），认识的字段放进 meta，其余原样放进 extra，剩下的是正文。
 * - 写：给了原文时，只改动过的字段那几行，其他行（注释、顺序、引号、缩进、空行）一字不动；
 *   没有原文（新文章）时按固定顺序生成，写法和示例文章一样。
 *
 * 为什么不直接用 yaml 的 Document.toString() 整段重写：它会把没改的行也重新排版
 * （行尾注释前的空格、`- a` 的缩进、多余的空行等），文章每次发布都会多出无关的改动。
 * 所以这里用 Document API 解析、找到每个字段在原文里的位置、只生成改动的那几行，再拼回原文；
 * 拼完重新解析一遍核对，结果不对（遇到少见的写法）就退回 Document API 整段重写，保证内容一定正确。
 */
import { Document, Pair, Scalar, YAMLMap, YAMLSeq, isMap, isScalar, isSeq, parseDocument, visit } from 'yaml'
import type { Node as YamlNode, ToStringOptions } from 'yaml'
import type { ParsedPost, PostMeta } from '../types'
import { WriterError } from '../types'

const pad = (n: number) => String(n).padStart(2, '0')

/** 本地时间 → 'YYYY-MM-DD HH:mm:ss' */
export function formatDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/** 新文章的默认信息：发布时间是现在（本地时间），不是草稿，开着评论 */
export function emptyMeta(now = new Date()): PostMeta {
  return { title: '', date: formatDate(now), tags: [], categories: [], draft: false, comments: true }
}

/**
 * 把各种写法的时间统一成 'YYYY-MM-DD HH:mm:ss'，按「墙上时间」理解：写的是几点就是几点。
 * - 字符串：取年月日时分秒，带的时区（+08:00、Z）忽略；没写时间的当 00:00:00。
 *   网页上 <input type="datetime-local"> 的值（2026-12-03T10:00）也能直接传进来
 * - Date（YAML 1.1 的时间戳会变成 UTC 的 Date）：用 UTC 的年月日时分秒取回写的原值
 * - 看不懂的写法原样保留，不替用户改
 */
export function normalizeDate(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  if (value instanceof Date) {
    if (Number.isNaN(+value)) return undefined
    return `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())} ${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}:${pad(value.getUTCSeconds())}`
  }
  const s = String(value).trim()
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/.exec(s)
  if (!m) return s || undefined
  const [, y, mo, d, h = '0', mi = '0', se = '0'] = m
  return `${y}-${pad(+mo)}-${pad(+d)} ${pad(+h)}:${pad(+mi)}:${pad(+se)}`
}

/* ---------------- 字段 ---------------- */

/** 认识的字段，也是新文章里的固定顺序 */
const ORDER = ['title', 'date', 'updated', 'tags', 'categories', 'cover', 'description', 'sticky', 'draft', 'comments'] as const
type Field = (typeof ORDER)[number]

/** 除分类以外认识的键。分类可以写成 categories 或 category，单独处理 */
const KNOWN = new Set<string>(ORDER.filter((f) => f !== 'categories'))

function rankOf(key: string): number {
  return ORDER.indexOf((key === 'category' ? 'categories' : key) as Field)
}

/** 和博客（utils/posts.ts）一样：数组或单个字符串都行 */
function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v ?? '').trim()).filter(Boolean)
  if (typeof value === 'string' && value.trim()) return [value.trim()]
  return []
}

/** 分类写在哪个键里：博客读的是 categories ?? category */
function categoryKey(data: Record<string, unknown>): string | null {
  if (data.categories != null) return 'categories'
  if (data.category != null) return 'category'
  if ('categories' in data) return 'categories'
  if ('category' in data) return 'category'
  return null
}

function readMeta(data: Record<string, unknown>) {
  const catKey = categoryKey(data)
  const extra: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(data)) if (!KNOWN.has(k) && k !== catKey) extra[k] = v
  const text = (v: unknown) => (v == null ? '' : String(v).trim())
  const meta: PostMeta = {
    title: text(data.title),
    date: normalizeDate(data.date) ?? '',
    tags: toList(data.tags),
    categories: toList(catKey ? data[catKey] : undefined),
    draft: data.draft === true,
    comments: data.comments !== false
  }
  const updated = normalizeDate(data.updated)
  if (updated) meta.updated = updated
  if (text(data.cover)) meta.cover = text(data.cover)
  if (text(data.description)) meta.description = text(data.description)
  const sticky = Number(data.sticky)
  if (Number.isFinite(sticky) && sticky !== 0) meta.sticky = sticky
  return { meta, extra, catKey }
}

/** 每个字段要写成的值；undefined 表示空值或默认值，不写这一行 */
function canonical(meta: Partial<PostMeta>): Record<Field, unknown> {
  const text = (v: unknown) => (v == null ? '' : String(v).trim()) || undefined
  const list = (v: unknown) => {
    const l = toList(v)
    return l.length ? l : undefined
  }
  const sticky = Number(meta.sticky)
  return {
    title: text(meta.title),
    date: normalizeDate(meta.date),
    updated: normalizeDate(meta.updated),
    tags: list(meta.tags),
    categories: list(meta.categories),
    cover: text(meta.cover),
    description: text(meta.description),
    sticky: Number.isFinite(sticky) && sticky !== 0 ? sticky : undefined,
    draft: meta.draft === true ? true : undefined,
    comments: meta.comments === false ? false : undefined
  }
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (a instanceof Date && b instanceof Date) return +a === +b
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]))
  }
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return (
    ka.length === kb.length &&
    ka.every(
      (k) =>
        Object.prototype.hasOwnProperty.call(b, k) &&
        deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
    )
  )
}

/* ---------------- 拆分全文 ---------------- */

interface Parts {
  bom: string
  /** 有没有 front matter */
  has: boolean
  /** 开头那行 ---（含换行） */
  open: string
  /** 两行 --- 之间的 YAML */
  yaml: string
  /** 结尾那行 ---（含换行；文件在这里结束时没有换行） */
  close: string
  /** front matter 和正文之间的空行 */
  gap: string
  /** 正文原样，含结尾的换行 */
  rawBody: string
  /** 规范后的正文：去掉开头的空行和结尾的空白 */
  body: string
}

function cleanBody(s: string): string {
  return s.replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '')
}

function splitText(text: string): Parts {
  let s = String(text ?? '').replace(/\r\n?/g, '\n')
  let bom = ''
  if (s.charCodeAt(0) === 0xfeff) {
    bom = '﻿'
    s = s.slice(1)
  }
  const open = /^---[ \t]*\n/.exec(s)
  if (open) {
    const rest = s.slice(open[0].length)
    const close = /^---[ \t]*(?:\n|$)/m.exec(rest)
    if (close) {
      const after = rest.slice(close.index + close[0].length)
      const gap = /^(?:[ \t]*\n)*/.exec(after)![0]
      const rawBody = after.slice(gap.length)
      return { bom, has: true, open: open[0], yaml: rest.slice(0, close.index), close: close[0], gap, rawBody, body: cleanBody(rawBody) }
    }
  }
  const gap = /^(?:[ \t]*\n)*/.exec(s)![0]
  return { bom, has: false, open: '', yaml: '', close: '', gap, rawBody: s.slice(gap.length), body: cleanBody(s) }
}

function loadYaml(src: string) {
  const doc = parseDocument(src)
  const bad = (why: string) =>
    new WriterError(
      'invalid',
      `这篇文章开头的信息（front matter）写法有误，写作台读不了：${why}。请先在 GitHub 网页上把开头两行 --- 之间的内容改正确。`
    )
  if (doc.errors.length) throw bad(doc.errors[0].message.split('\n')[0])
  if (doc.contents !== null && !isMap(doc.contents)) throw bad('应该是一行一个「名字: 值」')
  let data: Record<string, unknown>
  try {
    data = (doc.toJS() ?? {}) as Record<string, unknown>
  } catch (e) {
    throw bad(String((e as Error)?.message ?? e))
  }
  return { doc, data }
}

/**
 * 拆开一篇文章：front matter → meta + extra，剩下的是正文。
 * 没有 front matter 时 meta 是默认值（date 是现在）；有 front matter 但没写 date 时 meta.date 是 ''。
 * front matter 写错（YAML 语法错误）时抛 WriterError。
 */
export function parsePost(text: string): ParsedPost {
  const parts = splitText(text)
  if (!parts.has) return { meta: emptyMeta(), extra: {}, body: parts.body }
  const { meta, extra } = readMeta(loadYaml(parts.yaml).data)
  return { meta, extra, body: parts.body }
}

/* ---------------- 生成 YAML ---------------- */

/** lineWidth 0：长句子不折行；flowCollectionPadding false：写成 [a, b] 而不是 [ a, b ] */
const OPTS: ToStringOptions = { lineWidth: 0, flowCollectionPadding: false }

interface Change {
  /** 文档里的键名 */
  key: string
  /** 新的值；undefined 表示删掉这个字段 */
  value: unknown
  /** 在固定顺序里的位置，extra 字段是 Infinity（加在最后） */
  rank: number
}

const isPrimitive = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v)

/**
 * 博客用 gray-matter 读文章，它按 YAML 1.1 把 2026-12-03 这种不带引号的字符串读成日期。
 * 标题、标签这些字段的值长这样时要加引号；date、updated 本来就是时间，照示例文章不加引号。
 */
const TIMESTAMP =
  /^\d{4}-\d{1,2}-\d{1,2}(?:(?:[Tt]|[ \t]+)\d{1,2}:\d{2}:\d{2}(?:\.\d*)?(?:[ \t]*(?:Z|[-+]\d{1,2}(?::\d{2})?))?)?$/

function scalarNode(value: unknown, old: unknown, key: string): Scalar {
  const s = new Scalar(value)
  if (isScalar(old) && typeof old.value === 'string' && typeof value === 'string' && old.type) s.type = old.type
  if (typeof value === 'string' && key !== 'date' && key !== 'updated' && TIMESTAMP.test(value) && (!s.type || s.type === 'PLAIN')) {
    s.type = 'QUOTE_DOUBLE'
  }
  return s
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v))

/**
 * 生成一个值的节点。old 是原来的节点：尽量沿用它的写法（引号、行内数组还是一行一个），
 * 嵌套的对象和数组逐层对照，没改的值照原来的引号写。注释不沿用，免得和留在原文里的注释重复。
 */
function buildNode(value: unknown, old: unknown, key: string): YamlNode {
  if (Array.isArray(value)) {
    const seq = new YAMLSeq()
    const oldItems = isSeq(old) ? old.items : []
    value.forEach((v, i) => {
      const match = isPrimitive(v) ? oldItems.find((it) => isScalar(it) && it.value === v) : oldItems[i]
      seq.items.push(buildNode(v, match, key))
    })
    // 原来是哪种写法就用哪种；新加的 tags、categories 写成行内数组 [a, b]
    seq.flow = isSeq(old) ? Boolean(old.flow) : key === 'tags' || key === 'categories' || key === 'category'
    return seq
  }
  if (isPlainObject(value)) {
    const map = new YAMLMap()
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue
      const oldPair = isMap(old) ? old.items.find((p) => keyName(p) === k) : undefined
      const keyNode = new Scalar(k)
      if (oldPair && isScalar(oldPair.key) && oldPair.key.type) keyNode.type = oldPair.key.type
      map.items.push(new Pair(keyNode, buildNode(v, oldPair?.value, k)))
    }
    map.flow = isMap(old) ? Boolean(old.flow) : false
    return map
  }
  if (value !== null && typeof value === 'object') return new Document().createNode(value) as YamlNode
  return scalarNode(value, old, key)
}

function toYaml(contents: YamlNode | YAMLMap, opts: ToStringOptions): string {
  const doc = new Document()
  doc.contents = contents as never
  return doc.toString(opts)
}

/** 'key: value' 这几行（结尾有换行） */
function pairText(key: unknown, value: YamlNode, opts: ToStringOptions): string {
  const k = new Scalar(isScalar(key) ? key.value : key)
  if (isScalar(key) && key.type) k.type = key.type
  const map = new YAMLMap()
  map.items.push(new Pair(k, value))
  return toYaml(map, opts)
}

function keyName(pair: { key: unknown }): string {
  return String(isScalar(pair.key) ? pair.key.value : pair.key)
}

/** 新加的字段插在哪：认识的字段排在固定顺序里前一个字段的后面；extra 加在最后 */
function insertIndex(keys: string[], c: Change): number {
  if (!Number.isFinite(c.rank)) return keys.length
  let pos = -1
  keys.forEach((k, i) => {
    const r = rankOf(k)
    if (r >= 0 && r < c.rank) pos = i
  })
  if (pos >= 0) return pos + 1
  const next = keys.findIndex((k) => rankOf(k) > c.rank)
  return next >= 0 ? next : 0
}

/** 原文里一行一个的数组是不是缩进写的（`key:\n  - a`）。一般是，也有人写成 `key:\n- a` */
function detectIndentSeq(doc: Document.Parsed, src: string): boolean {
  let indent = true
  const col = (pos: number) => pos - (src.lastIndexOf('\n', pos - 1) + 1)
  visit(doc, {
    Pair(_, pair) {
      const seq = pair.value
      const kr = (pair.key as { range?: number[] } | null)?.range
      if (isSeq(seq) && !seq.flow && seq.items.length && seq.range && kr) {
        indent = col(seq.range[0]) > col(kr[0])
        return visit.BREAK
      }
    }
  })
  return indent
}

interface Item {
  pair: { key: unknown; value: unknown }
  key: string
  /** 键所在的行 */
  keyLine: number
  /** 值结束的那一行 */
  lastLine: number
  /** 值在原文里的位置 [开始, 结束) */
  vr: number[] | null
}

/** 在原文上逐行修改。遇到处理不了的写法返回 null */
function spliceYaml(src: string, doc: Document.Parsed, changes: Change[], opts: ToStringOptions): string | null {
  const map = doc.contents
  if (map !== null && (!isMap(map) || map.flow)) return null
  const lines = src.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  const starts: number[] = []
  let offset = 0
  for (const l of lines) {
    starts.push(offset)
    offset += l.length + 1
  }
  const lineOf = (pos: number) => {
    let lo = 0
    let hi = starts.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid] <= pos) lo = mid
      else hi = mid - 1
    }
    return lo
  }

  // 每个字段占哪几行：从键所在的行到值结束的那一行。字段之间的注释和空行算作下一个字段前面的内容
  const items: Item[] = []
  for (const pair of isMap(map) ? map.items : []) {
    const kr = (pair.key as { range?: number[] } | null)?.range
    if (!kr) return null
    const vr = (pair.value as { range?: number[] } | null)?.range ?? null
    const keyLine = lineOf(kr[0])
    if (kr[0] !== starts[keyLine]) return null // 键不在行首（整体缩进之类的写法）
    const end = Math.max(kr[1], vr ? vr[1] : 0)
    const lastLine = Math.max(keyLine, lineOf(Math.max(end - 1, kr[0])))
    if (items.length && keyLine <= items[items.length - 1].lastLine) return null
    items.push({ pair, key: keyName(pair), keyLine, lastLine, vr })
  }

  const replaced = new Map<number, string[]>() // 第几个字段 → 换成哪几行（空数组表示删掉）
  const inserts: Change[] = []
  for (const c of changes) {
    const i = items.findIndex((it) => it.key === c.key)
    if (i < 0) {
      if (c.value !== undefined) inserts.push(c)
      continue
    }
    if (c.value === undefined) {
      replaced.set(i, [])
      continue
    }
    const it = items[i]
    const node = buildNode(c.value, it.pair.value, c.key)
    const vr = it.vr
    // 值只占一行：只换值那一段，键、冒号后的空格、行尾注释都不动
    if (vr && vr[0] < vr[1] && it.keyLine === it.lastLine && lineOf(vr[1] - 1) === it.keyLine) {
      const text = toYaml(node, opts).replace(/\n$/, '')
      if (!text.includes('\n')) {
        const line = lines[it.keyLine]
        const s0 = starts[it.keyLine]
        replaced.set(i, [line.slice(0, vr[0] - s0) + text + line.slice(vr[1] - s0)])
        continue
      }
    }
    // 嵌套的对象照原来的缩进写（一般是 2 个空格，也有人用 4 个）
    const old = it.pair.value
    const first = isMap(old) && !old.flow ? (old.items[0]?.key as { range?: number[] } | undefined)?.range : undefined
    const indent = first ? first[0] - starts[lineOf(first[0])] : 0
    const pairOpts = indent >= 1 && indent <= 8 ? { ...opts, indent } : opts
    replaced.set(i, pairText(it.pair.key, node, pairOpts).replace(/\n$/, '').split('\n'))
  }

  // 新加的字段排在哪个原有字段后面（-1：最前面）
  const kept = items.filter((_, i) => replaced.get(i)?.length !== 0).map((it) => it.key)
  const added = new Set<string>()
  for (const c of [...inserts].sort((a, b) => a.rank - b.rank)) {
    kept.splice(insertIndex(kept, c), 0, c.key)
    added.add(c.key)
  }
  const after = new Map<number, string[]>()
  let anchor = -1
  for (const key of kept) {
    if (!added.has(key)) {
      anchor = items.findIndex((it) => it.key === key)
      continue
    }
    const c = inserts.find((x) => x.key === key)!
    const text = pairText(key, buildNode(c.value, null, key), opts).replace(/\n$/, '').split('\n')
    after.set(anchor, [...(after.get(anchor) ?? []), ...text])
  }

  const out: string[] = []
  if (!items.length) {
    out.push(...lines, ...(after.get(-1) ?? []))
  } else {
    items.forEach((it, i) => {
      out.push(...lines.slice(i === 0 ? 0 : items[i - 1].lastLine + 1, it.keyLine))
      if (i === 0) out.push(...(after.get(-1) ?? []))
      out.push(...(replaced.get(i) ?? lines.slice(it.keyLine, it.lastLine + 1)))
      out.push(...(after.get(i) ?? []))
    })
    out.push(...lines.slice(items[items.length - 1].lastLine + 1))
  }
  return out.length ? out.join('\n') + '\n' : ''
}

/** 兜底：在 Document 上改，再整段生成 */
function rewriteYaml(doc: Document.Parsed, changes: Change[], opts: ToStringOptions): string {
  const map = (isMap(doc.contents) ? doc.contents : new YAMLMap()) as YAMLMap
  map.flow = false
  for (const c of [...changes].sort((a, b) => a.rank - b.rank)) {
    const i = map.items.findIndex((p) => keyName(p) === c.key)
    if (c.value === undefined) {
      if (i >= 0) map.items.splice(i, 1)
    } else if (i >= 0) {
      map.items[i].value = buildNode(c.value, map.items[i].value, c.key)
    } else {
      const at = insertIndex(map.items.map(keyName), c)
      map.items.splice(at, 0, new Pair(new Scalar(c.key), buildNode(c.value, null, c.key)))
    }
  }
  if (!map.items.length) return ''
  doc.contents = map as never
  return doc.toString(opts)
}

/** 新文章：按固定顺序生成，空值和默认值不写 */
function freshYaml(post: ParsedPost): string {
  const values = canonical(post.meta ?? {})
  const map = new YAMLMap()
  for (const field of ORDER) {
    const v = values[field]
    if (v !== undefined) map.items.push(new Pair(new Scalar(field), buildNode(v, null, field)))
  }
  for (const [k, v] of Object.entries(post.extra ?? {})) {
    if (KNOWN.has(k) || k === 'categories' || v === undefined) continue
    map.items.push(new Pair(new Scalar(k), buildNode(v, null, k)))
  }
  return map.items.length ? toYaml(map, OPTS) : ''
}

/** 在原来的 front matter 上只改动过的字段 */
function patchYaml(src: string, post: ParsedPost): string {
  const { doc, data } = loadYaml(src)
  const before = readMeta(data)
  const a = canonical(before.meta)
  const b = canonical(post.meta ?? {})
  const changes: Change[] = []
  ORDER.forEach((field, rank) => {
    if (deepEqual(a[field], b[field])) return
    const key = field === 'categories' ? (before.catKey ?? 'categories') : field
    let value = b[field]
    // 原来写成单个字符串（tags: 前端），改完还是一个的，照原来的写法
    if (Array.isArray(value) && value.length === 1 && typeof data[key] === 'string') value = value[0]
    changes.push({ key, value, rank })
  })
  const next = post.extra ?? {}
  const reserved = new Set([...KNOWN, before.catKey ?? 'categories'])
  for (const key of new Set([...Object.keys(before.extra), ...Object.keys(next)])) {
    if (reserved.has(key)) continue
    const value = Object.prototype.hasOwnProperty.call(next, key) ? next[key] : undefined
    if (!deepEqual(before.extra[key], value)) changes.push({ key, value, rank: Infinity })
  }
  if (!changes.length) return src

  const opts = { ...OPTS, indentSeq: detectIndentSeq(doc, src) }
  const expected: Record<string, unknown> = { ...data }
  for (const c of changes) {
    if (c.value === undefined) delete expected[c.key]
    else expected[c.key] = c.value
  }
  const spliced = spliceYaml(src, doc, changes, opts)
  if (spliced !== null) {
    const check = parseDocument(spliced)
    if (!check.errors.length && deepEqual(check.toJS() ?? {}, expected)) return spliced
  }
  return rewriteYaml(doc, changes, opts)
}

/**
 * 拼回一篇文章。
 * - 给了 original（仓库里这篇文章现在的全文）：只改动过的字段，其余原样。正文没改时连空行一起原样保留；
 *   改过时 front matter 后面空一行接正文（原来紧挨着的继续紧挨着），文件以一个换行结尾。
 * - 没给（新文章）：按 title、date、updated、tags、categories、cover、description、sticky、draft、comments
 *   的顺序生成，再接 extra；默认值和空值不写。
 * 输出统一用 \n 换行。
 */
export function serializePost(post: ParsedPost, original?: string): string {
  const body = cleanBody(String(post.body ?? '').replace(/\r\n?/g, '\n'))
  if (original == null) {
    const yaml = freshYaml(post)
    if (!yaml) return body ? body + '\n' : ''
    return `---\n${yaml}---\n` + (body ? `\n${body}\n` : '')
  }
  const parts = splitText(original)
  const same = body === parts.body
  if (!parts.has) {
    const yaml = freshYaml(post)
    if (!yaml) return parts.bom + (same ? parts.gap + parts.rawBody : body ? body + '\n' : '')
    return parts.bom + `---\n${yaml}---\n` + (body ? `\n${same ? parts.rawBody : body + '\n'}` : '')
  }
  const yaml = patchYaml(parts.yaml, post)
  const tail = same ? parts.gap + parts.rawBody : body ? (parts.gap ? '\n' : '') + body + '\n' : ''
  // 原文在结尾那行 --- 就结束、而且没改正文时，照原样不补换行
  const close = parts.close.endsWith('\n') || (same && !tail) ? parts.close : parts.close + '\n'
  return parts.bom + parts.open + yaml + close + tail
}
