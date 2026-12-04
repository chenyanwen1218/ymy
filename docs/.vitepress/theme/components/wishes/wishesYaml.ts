/*
 * docs/data/wishes.yml 的读和写。
 * - 读 parseWishes：网站构建时（wishes.data.ts）用；博主在网页上修改前，读仓库里最新的文件也用它。
 * - 写 writeWishes：没变的心愿那一段原样保留（包括手写的注释和写法），变了的心愿按固定的顺序和写法重新生成，
 *   新许的心愿接在最后，删掉的心愿整段去掉。这样每次提交，改动的只有真正变了的那几行。
 *   拼完重新解析一遍核对，对不上（遇到少见的写法）就按固定写法重写整个文件（开头的说明照样保留），保证内容一定正确。
 */
import { parse, stringify } from 'yaml'
import { isCategory, type Wish } from './wishes'

/** 文件里的一个心愿。比网页上显示的多两样：手写的其他字段原样带着，读的时候补上的编号做个记号 */
export interface WishRecord extends Wish {
  /** 不认识的字段，写回文件时原样放在最后 */
  extra?: Record<string, unknown>
  /** 文件里没写编号（或者和前面的重复了），读的时候补的；下次写文件时会写进去 */
  generatedId?: boolean
}

/** 文件写得不对。message 是给人看的中文说明 */
export class WishFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WishFileError'
  }
}

/** 文件不存在时（全新的仓库）开头放的说明 */
const DEFAULT_HEADER = `# 心愿清单（网站上的 /wishes 页面）的数据，每个心愿一段。
# 字段：id 编号，title 心愿，category 分类（place 想去的地方 / do 想做的事 / buy 想要的东西），note 备注，
# createdAt 许下的日期，done 做到了没有，doneAt 做到的日期，doneNote 做到之后想说的话，link 相关链接。

`

const FIELDS = new Set(['id', 'title', 'category', 'note', 'createdAt', 'done', 'doneAt', 'doneNote', 'link'])
const ID_RE = /^[a-z0-9][a-z0-9-]*$/

const pad = (n: number) => String(n).padStart(2, '0')

/** 字段的值 → 文字。日期如果被当成了时间（YAML 1.1 的写法），取回写的那一天 */
function text(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Date && !Number.isNaN(+v)) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  return ''
}

function readWish(raw: unknown, index: number): WishRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw instanceof Date) {
    throw new WishFileError(`第 ${index + 1} 个心愿的写法不对：每个心愿应该是几行「字段: 值」`)
  }
  const o = raw as Record<string, unknown>
  const w: WishRecord = {
    id: text(o.id),
    title: text(o.title),
    // 分类写错了先当作「想做的事」，文件里原来写的不动
    category: isCategory(o.category) ? o.category : 'do',
    createdAt: text(o.createdAt),
    done: o.done === true
  }
  const note = text(o.note)
  const doneAt = text(o.doneAt)
  const doneNote = text(o.doneNote)
  const link = text(o.link)
  if (note) w.note = note
  if (doneAt) w.doneAt = doneAt
  if (doneNote) w.doneNote = doneNote
  if (link) w.link = link
  const extra = Object.entries(o).filter(([k]) => !FIELDS.has(k))
  if (extra.length) w.extra = Object.fromEntries(extra)
  return w
}

/** 解析整个文件。写错了抛 WishFileError */
export function parseWishes(source: string): WishRecord[] {
  let data: unknown
  try {
    data = parse(source)
  } catch (e) {
    const pos = (e as { linePos?: { line: number }[] }).linePos?.[0]
    throw new WishFileError(`${pos ? `第 ${pos.line} 行附近` : ''}格式不对（${String((e as Error).message).split('\n')[0]}）`)
  }
  if (data == null) return []
  if (!Array.isArray(data)) throw new WishFileError('最外层应该是一个个心愿，每个心愿一段，以「- id:」开头')

  const list = data.map(readWish)
  // 编号缺了、写法不对或者重复了：补一个不重复的，页面上每个心愿才能单独找到
  const taken = new Set<string>()
  const keep = list.map((w) => {
    const ok = ID_RE.test(w.id) && !taken.has(w.id)
    if (ok) taken.add(w.id)
    return ok
  })
  list.forEach((w, i) => {
    if (keep[i]) return
    let n = i + 1
    while (taken.has(`wish-${n}`)) n++
    w.id = `wish-${n}`
    w.generatedId = true
    taken.add(w.id)
  })
  return list
}

/** 网页上用的样子：去掉只在写文件时用的部分 */
export function toWish(w: WishRecord): Wish {
  const { extra: _extra, generatedId: _generated, ...wish } = w
  return wish
}

/** 按固定顺序排好的字段，可以不写的字段为空时不写 */
function fieldsOf(w: WishRecord): Record<string, unknown> {
  const o: Record<string, unknown> = { id: w.id, title: w.title, category: w.category }
  if (w.note) o.note = w.note
  o.createdAt = w.createdAt
  o.done = w.done
  if (w.doneAt) o.doneAt = w.doneAt
  if (w.doneNote) o.doneNote = w.doneNote
  if (w.link) o.link = w.link
  for (const [k, v] of Object.entries(w.extra ?? {})) if (!(k in o)) o[k] = v
  return o
}

const same = (a: WishRecord, b: WishRecord) => JSON.stringify(fieldsOf(a)) === JSON.stringify(fieldsOf(b))
const sameList = (a: WishRecord[], b: WishRecord[]) => a.length === b.length && a.every((w, i) => same(w, b[i]))

/** 一个心愿按固定写法生成的那一段（以换行结尾）；lineWidth 0：长句子不折行 */
function blockOf(w: WishRecord): string {
  return stringify([fieldsOf(w)], { lineWidth: 0 })
}

interface Block {
  /** 心愿本身的几行 */
  body: string
  /** 后面跟着的空行和顶格的注释（一般是写给下一个心愿的），改这个心愿时也原样保留 */
  tail: string
}

const isTailLine = (line: string) => /^(#.*|[ \t]*)\n?$/.test(line)

/**
 * 把原文拆成开头的说明和一段一段的心愿，每段对应 old 里的一个心愿。
 * 拆出来的和整个文件解析的结果对不上时（例如用了 [ ] 这种写法、段里有跨段引用）返回 null。
 */
function split(source: string, old: WishRecord[]): { head: string; blocks: Block[] } | null {
  const lines = source.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const starts = lines.flatMap((l, i) => (/^-(\s|$)/.test(l) ? [i] : []))
  if (starts.length !== old.length) return null
  const head = lines.slice(0, starts[0] ?? lines.length).join('')
  try {
    if (parse(head) != null) return null
  } catch {
    return null
  }
  const blocks: Block[] = []
  for (const [k, start] of starts.entries()) {
    const seg = lines.slice(start, starts[k + 1] ?? lines.length)
    let cut = seg.length
    while (cut > 1 && isTailLine(seg[cut - 1])) cut--
    const block = { body: seg.slice(0, cut).join(''), tail: seg.slice(cut).join('') }
    if (!block.body.endsWith('\n')) block.body += '\n'
    try {
      const one = parse(block.body)
      if (!Array.isArray(one) || one.length !== 1) return null
      const w = readWish(one[0], k)
      // 编号是补的那种就不用比了，反正要重新生成
      if (!old[k].generatedId && !same(w, old[k])) return null
    } catch {
      return null
    }
    blocks.push(block)
  }
  return { head, blocks }
}

/** 接下一段心愿之前，上一行是心愿的内容（不是空行、不是注释）时先空一行 */
function gap(out: string): string {
  if (!out) return out
  if (!out.endsWith('\n')) out += '\n'
  const last = out.slice(out.lastIndexOf('\n', out.length - 2) + 1)
  return isTailLine(last) ? out : out + '\n'
}

function merge(parts: { head: string; blocks: Block[] }, old: WishRecord[], next: WishRecord[]): string {
  const byId = new Map(next.map((w) => [w.id, w]))
  let out = parts.head
  parts.blocks.forEach((block, k) => {
    const before = old[k]
    const now = byId.get(before.id)
    if (!now) {
      // 删掉的心愿：后面跟着的注释留下（多半是写给下一个心愿的），空行不要
      const notes = block.tail.split('\n').filter((l) => l.startsWith('#'))
      if (notes.length) out = gap(out) + notes.join('\n') + '\n'
      return
    }
    byId.delete(before.id)
    const body = !before.generatedId && same(before, now) ? block.body : blockOf(now)
    out = gap(out) + body + block.tail
  })
  // 新许的心愿接在最后
  for (const w of byId.values()) out = gap(out) + blockOf(w)
  // 文件末尾只留一个换行
  if (next.length) out = out.replace(/\n(?:[ \t]*\n)+$/, '\n')
  return out
}

/** 按固定写法重写整个文件，只保留开头的注释 */
function rewrite(source: string, next: WishRecord[]): string {
  const comments = source.match(/^(?:[ \t]*(?:#[^\n]*)?\n)*/)?.[0].trim()
  const head = comments ? comments + '\n\n' : DEFAULT_HEADER
  return head + next.map(blockOf).join('\n')
}

/**
 * 把新的心愿列表写成文件内容。source 是仓库里现在的原文（没有这个文件时传 null），
 * next 是在 parseWishes(source) 的结果上改好的列表：没改的心愿内容不动，顺序不变，新的放在最后。
 */
export function writeWishes(source: string | null, next: WishRecord[]): string {
  const src = (source ?? '').replace(/\r\n?/g, '\n')
  let out: string | null = null
  if (src.trim()) {
    const old = parseWishes(src)
    const parts = split(src, old)
    if (parts) out = merge(parts, old, next)
  } else {
    out = DEFAULT_HEADER + next.map(blockOf).join('\n')
  }
  if (out === null || !sameList(parseWishes(out), next)) out = rewrite(src, next)
  if (!sameList(parseWishes(out), next)) throw new WishFileError('生成的内容核对不上，这次没有保存')
  return out
}
