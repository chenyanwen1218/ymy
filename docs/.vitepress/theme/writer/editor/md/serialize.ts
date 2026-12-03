/*
 * 把编辑器的内容写成 Markdown。目标是用博客的 VitePress（markdown-it）渲染出来和编辑器里看到的一样：
 * - 该转义的字符转义，行首会被当成列表、标题之类的写法加反斜杠；
 * - 列表记住原来是紧凑还是松散（影响博客上 <li> 里有没有 <p>）；
 * - 加粗、斜体在中文标点旁边用 ** 会失效（CommonMark 的规定），这时改用 <strong> 这类 HTML；
 * - 相邻的两个同类列表换一个符号，免得写出来合成一个列表。
 * 只处理节点，不依赖浏览器。
 */
import type { Mark, Node as PMNode } from '@tiptap/pm/model'

export interface Ctx {
  /** 文章里有引用式链接的定义（[名字]: 地址），这时所有 [ 都要转义 */
  refDefs: boolean
}

interface Prev {
  type: string
  text: string
}

type Mode = 'paragraph' | 'heading' | 'table'

const PUNCT = /[\p{P}\p{S}]/u
const WORD = /[\p{L}\p{N}]/u
const ASCII_PUNCT = /[!-/:-@[-`{-~]/
const isSpace = (ch: string) => ch === '' || /\s/.test(ch)
const isPunct = (ch: string) => ch !== '' && PUNCT.test(ch)

const LIST_TYPES = new Set(['bulletList', 'orderedList'])

/* ======================= 块 ======================= */

export function isSkippable(node: PMNode): boolean {
  if (node.type.name === 'paragraph' && node.content.size === 0) return true
  if (node.type.name === 'image' && node.attrs.uploadId) return true
  return false
}

/** 文章里是否有引用式链接的定义 */
export function hasRefDefs(doc: PMNode): boolean {
  let found = false
  doc.descendants((n) => {
    if (found) return false
    if (n.type.name === 'rawBlock' && /^ {0,3}\[[^\]]+\]:/.test(String(n.attrs.source))) found = true
    return !n.isAtom
  })
  return found
}

/** 已经写好的一段列表用的是什么符号 */
export function listMarkerOf(type: string, text: string): string | null {
  if (type === 'bulletList') return /^\s*([-+*])/.exec(text)?.[1] ?? null
  if (type === 'orderedList') return /^\s*\d+([.)])/.exec(text)?.[1] ?? null
  return null
}

export function renderBlocks(nodes: readonly PMNode[], ctx: Ctx): string {
  const parts: string[] = []
  let prev: Prev | null = null
  for (const node of nodes) {
    if (isSkippable(node)) continue
    const text = renderBlock(node, ctx, prev)
    parts.push(text)
    prev = { type: node.type.name, text }
  }
  return parts.join('\n\n')
}

export function childrenOf(node: PMNode): PMNode[] {
  const out: PMNode[] = []
  node.forEach((c) => out.push(c))
  return out
}

/** 写一个块。prev 是紧挨在前面、已经写好的块（用来避开相邻列表合并之类的问题） */
export function renderBlock(node: PMNode, ctx: Ctx, prev: Prev | null, next: Prev | null = null): string {
  switch (node.type.name) {
    case 'paragraph':
      return renderInline(node, ctx, 'paragraph')
    case 'heading':
      return renderHeading(node, ctx)
    case 'blockquote':
      return quote(renderBlocks(childrenOf(node), ctx))
    case 'bulletList':
    case 'orderedList':
      return renderList(node, ctx, prev, next)
    case 'codeBlock':
      return renderCode(node, prev)
    case 'horizontalRule':
      return '---'
    case 'image':
      return imageMarkdown(node.attrs)
    case 'table':
      return renderTable(node, ctx)
    case 'callout':
      return renderCallout(node, ctx)
    case 'mathBlock':
      return `$$\n${String(node.attrs.latex ?? '').replace(/\n+$/, '')}\n$$`
    case 'moreMarker':
      return '<!-- more -->'
    case 'tocMarker':
      return '[[toc]]'
    case 'rawBlock':
      return String(node.attrs.source ?? '')
    default:
      return node.textContent
  }
}

function renderHeading(node: PMNode, ctx: Ctx): string {
  const level = Math.min(6, Math.max(1, Number(node.attrs.level) || 1))
  let text = renderInline(node, ctx, 'heading').trim()
  // 标题末尾的「 #」会被当成结束符号去掉
  text = text.replace(/(^|[ \t])(#+)$/, '$1\\$2')
  return '#'.repeat(level) + (text ? ' ' + text : '')
}

function quote(body: string): string {
  if (!body) return '>'
  return body
    .split('\n')
    .map((l) => (l ? '> ' + l : '>'))
    .join('\n')
}

function renderList(node: PMNode, ctx: Ctx, prev: Prev | null, next: Prev | null): string {
  const ordered = node.type.name === 'orderedList'
  const tight = node.attrs.tight !== false
  let marker = ordered ? String(node.attrs.delimiter || '.') : String(node.attrs.bullet || '-')
  // 前后紧挨着同类列表时换一个符号，不然会连成一个列表
  const taken = [prev, next]
    .filter((b): b is Prev => !!b && b.type === node.type.name)
    .map((b) => listMarkerOf(b.type, b.text))
  if (taken.includes(marker)) {
    const choices = ordered ? ['.', ')'] : ['-', '*', '+']
    marker = choices.find((c) => !taken.includes(c)) ?? choices.find((c) => c !== listMarkerOf(prev?.type ?? '', prev?.text ?? '')) ?? marker
  }
  const start = ordered ? Number(node.attrs.start ?? 1) : 0
  const items: string[] = []
  node.forEach((item, _offset, i) => {
    const m = ordered ? `${start + i}${marker} ` : `${marker} `
    items.push(indentBody(m, renderItem(item, tight, ctx)))
  })
  return items.join(tight ? '\n' : '\n\n')
}

/** 紧凑列表里，哪些块可以直接跟在上一块的下一行（不空行），又不会和上一块连在一起 */
function canFollowDirectly(prev: PMNode, next: PMNode): boolean {
  const p = prev.type.name
  const n = next.type.name
  if (p === 'paragraph' || p === 'heading') {
    if (n === 'bulletList') return true
    if (n === 'orderedList') return Number(next.attrs.start ?? 1) === 1
    return ['codeBlock', 'blockquote', 'heading', 'callout', 'mathBlock', 'table', 'tocMarker'].includes(n) &&
      !(n === 'codeBlock' && next.attrs.indented)
  }
  if (p === 'codeBlock' && !prev.attrs.indented) return n !== 'codeBlock' || !next.attrs.indented
  if (p === 'callout' || p === 'mathBlock' || p === 'heading') return true
  return false
}

function renderItem(item: PMNode, tight: boolean, ctx: Ctx): string {
  let kids = childrenOf(item)
  // 列表项开头为了满足编辑器规定补的空段落
  if (kids.length > 1 && kids[0].type.name === 'paragraph' && kids[0].content.size === 0) kids = kids.slice(1)
  kids = kids.filter((k, i) => i === 0 || !isSkippable(k))
  if (kids.length === 1 && isSkippable(kids[0])) return ''
  let out = ''
  let prev: Prev | null = null
  kids.forEach((kid, i) => {
    const text = renderBlock(kid, ctx, prev)
    if (i > 0) out += tight && canFollowDirectly(kids[i - 1], kid) ? '\n' : '\n\n'
    out += text
    prev = { type: kid.type.name, text }
  })
  return out
}

function indentBody(marker: string, body: string): string {
  if (!body) return marker.trimEnd()
  const pad = ' '.repeat(marker.length)
  return body
    .split('\n')
    .map((l, i) => (i === 0 ? marker + l : l ? pad + l : ''))
    .join('\n')
}

function renderCode(node: PMNode, prev: Prev | null): string {
  const text = node.textContent
  const info = String(node.attrs.language ?? '') + String(node.attrs.meta ?? '')
  // 原来是缩进式的代码块：照原样缩进（博客对缩进式和 ``` 式代码块显示不一样）。紧跟在列表后面时缩进会被当成列表的内容，改用 ```
  if (node.attrs.indented && !info && text.trim() && !(prev && LIST_TYPES.has(prev.type))) {
    return text
      .split('\n')
      .map((l) => (l ? '    ' + l : ''))
      .join('\n')
  }
  const fenceChar = info.includes('`') ? '~' : '`'
  const re = fenceChar === '`' ? /^ {0,3}(`{3,})/gm : /^ {0,3}(~{3,})/gm
  let longest = 0
  for (const m of text.matchAll(re)) longest = Math.max(longest, m[1].length)
  const fence = fenceChar.repeat(Math.max(3, longest + 1))
  return `${fence}${info}\n${text ? text + '\n' : ''}${fence}`
}

function linkDestination(href: string): string {
  if (!href) return ''
  const balanced = (() => {
    let depth = 0
    for (const ch of href) {
      if (ch === '(') depth++
      else if (ch === ')' && --depth < 0) return false
    }
    return depth === 0
  })()
  if (/[\s<>]/.test(href) || !balanced) return '<' + href.replace(/[<>\n]/g, (c) => encodeURIComponent(c)) + '>'
  return href.replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\')
}

function linkTitle(title: unknown): string {
  if (!title) return ''
  return ` "${String(title).replace(/["\\]/g, '\\$&')}"`
}

/**
 * 图片说明。markdown-it 显示 alt 时会丢掉反斜杠转义的字符，所以成对的方括号原样写，
 * 只有落单的方括号才转义（不转义就不是图片了）
 */
function altText(alt: string): string {
  const text = alt.replace(/\s*\n\s*/g, ' ')
  let depth = 0
  let balanced = true
  for (const ch of text) {
    if (ch === '[') depth++
    else if (ch === ']' && --depth < 0) balanced = false
  }
  if (balanced && depth === 0) return text.replace(/\\(?=[[\]])/g, '\\\\')
  return text.replace(/[[\]]/g, '\\$&')
}

export function imageMarkdown(attrs: Record<string, any>): string {
  return `![${altText(String(attrs.alt ?? ''))}](${linkDestination(String(attrs.src ?? ''))}${linkTitle(attrs.title)})`
}

/** 字符在等宽字体里占几格（中文、全角符号占两格），表格对齐用。和 Prettier 的算法一致 */
function charWidth(cp: number): number {
  if (cp < 32 || (cp >= 0x7f && cp < 0xa0)) return 0
  if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200f) || cp === 0xfe0e || cp === 0xfe0f) return 0
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0x303e) ||
    (cp >= 0x3041 && cp <= 0x33ff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0xa000 && cp <= 0xa4cf) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x1f300 && cp <= 0x1f64f) ||
    (cp >= 0x1f680 && cp <= 0x1f6ff) ||
    (cp >= 0x1f900 && cp <= 0x1f9ff) ||
    (cp >= 0x20000 && cp <= 0x3fffd)
  )
    return 2
  return 1
}

export function displayWidth(text: string): number {
  let w = 0
  for (const ch of text) w += charWidth(ch.codePointAt(0)!)
  return w
}

/** 读入时判断表格的写法：每行一样宽就是对齐过的（Prettier 的写法） */
export function tableStyleOf(raw: string): { aligned: boolean; delimiter: string | null } {
  const lines = raw.replace(/\s+$/, '').split('\n')
  const widths = new Set(lines.map((l) => displayWidth(l.trimEnd())))
  const aligned = lines.length >= 2 && widths.size === 1 && lines.every((l) => /^\s*\|.*\|\s*$/.test(l))
  return { aligned, delimiter: lines[1]?.trim() ?? null }
}

function delimiterAligns(delimiter: string): (string | null)[] {
  return delimiter
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => {
      const t = c.trim()
      const left = t.startsWith(':')
      const right = t.endsWith(':')
      return left && right ? 'center' : left ? 'left' : right ? 'right' : null
    })
}

function renderTable(node: PMNode, ctx: Ctx): string {
  const rows: string[][] = []
  const aligns: (string | null)[] = []
  node.forEach((row) => {
    const cells: string[] = []
    row.forEach((cell, _o, c) => {
      const parts: string[] = []
      cell.forEach((block) => {
        parts.push(block.isTextblock ? renderInline(block, ctx, 'table') : block.textContent.replace(/\|/g, '\\|'))
      })
      cells.push(parts.filter((p) => p.trim()).join('<br>').trim())
      if (aligns[c] == null) aligns[c] = cell.attrs.align ?? null
    })
    rows.push(cells)
  })
  const cols = Math.max(1, ...rows.map((r) => r.length))
  const grid = rows.map((r) => Array.from({ length: cols }, (_, i) => r[i] ?? ''))
  const alignOf = (i: number) => aligns[i] ?? null

  if (node.attrs.mdAligned) {
    // 对齐过的表格：按显示宽度补空格
    const widths = Array.from({ length: cols }, (_, i) => Math.max(3, ...grid.map((r) => displayWidth(r[i]))))
    const pad = (text: string, i: number) => {
      const space = widths[i] - displayWidth(text)
      if (alignOf(i) === 'right') return ' '.repeat(space) + text
      if (alignOf(i) === 'center') {
        const left = Math.floor(space / 2)
        return ' '.repeat(left) + text + ' '.repeat(space - left)
      }
      return text + ' '.repeat(space)
    }
    const line = (cells: string[]) => '| ' + cells.map(pad).join(' | ') + ' |'
    const delim =
      '| ' +
      widths
        .map((w, i) => {
          const a = alignOf(i)
          if (a === 'left') return ':' + '-'.repeat(w - 1)
          if (a === 'right') return '-'.repeat(w - 1) + ':'
          if (a === 'center') return ':' + '-'.repeat(w - 2) + ':'
          return '-'.repeat(w)
        })
        .join(' | ') +
      ' |'
    return [line(grid[0]), delim, ...grid.slice(1).map(line)].join('\n')
  }

  const line = (cells: string[]) => '| ' + cells.join(' | ') + ' |'
  // 列数和对齐方式都没变时，分隔行照原样写
  const original = node.attrs.mdDelimiter ? String(node.attrs.mdDelimiter) : null
  const sameAligns =
    original &&
    delimiterAligns(original).length === cols &&
    delimiterAligns(original).every((a, i) => a === alignOf(i))
  const delim = sameAligns
    ? original!
    : '| ' +
      Array.from({ length: cols }, (_, i) =>
        alignOf(i) === 'left' ? ':---' : alignOf(i) === 'right' ? '---:' : alignOf(i) === 'center' ? ':---:' : '---',
      ).join(' | ') +
      ' |'
  return [line(grid[0]), delim, ...grid.slice(1).map(line)].join('\n')
}

function renderCallout(node: PMNode, ctx: Ctx): string {
  const body = renderBlocks(childrenOf(node), ctx)
  // 里面有 ::: 的话外层要多用一个冒号，不然 markdown-it 遇到里面的 ::: 就结束了
  let longest = 0
  for (const m of body.matchAll(/^ {0,3}(:{3,})/gm)) longest = Math.max(longest, m[1].length)
  const fence = ':'.repeat(Math.max(3, longest + 1))
  const title = String(node.attrs.title ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
  return `${fence} ${node.attrs.kind || 'tip'}${title ? ' ' + title : ''}\n${body ? body + '\n' : ''}${fence}`
}

/* ======================= 行内 ======================= */

const MARK_RANK: Record<string, number> = { link: 0, strike: 1, bold: 2, italic: 3, code: 9 }
const EXPEL = new Set(['bold', 'italic', 'strike'])
const STAR = new Set(['bold', 'italic'])
const rank = (m: Mark) => MARK_RANK[m.type.name] ?? 5

interface Piece {
  node: PMNode
  /** 文字节点的文字（可能是拆出来的一部分）；原子节点（公式、图片……）为 null */
  text: string | null
  marks: readonly Mark[]
}

interface Span {
  mark: Mark
  open: number
  close: number
  /** md：** 这类写法；html：<strong> 这类写法（** 在标点旁边不生效时用）；bare/angle：直接写网址 */
  style: 'md' | 'html' | 'bare' | 'angle'
}

type Cls = 'space' | 'punct' | 'other'
const cls = (ch: string): Cls => (ch === '' || /\s/.test(ch) ? 'space' : isPunct(ch) ? 'punct' : 'other')
/* CommonMark 的 left-flanking / right-flanking（markdown-it 的 scanDelims） */
const canOpenRun = (before: Cls, after: Cls) => after !== 'space' && (after !== 'punct' || before !== 'other')
const canCloseRun = (before: Cls, after: Cls) => before !== 'space' && (before !== 'punct' || after !== 'other')

/** 把开头、结尾的空白移出加粗/斜体/删除线（CommonMark 里 ** 紧挨空白不算数） */
function expelWhitespace(raw: Piece[]): Piece[] {
  const out: Piece[] = []
  raw.forEach((p, i) => {
    if (p.text === null || !p.marks.some((m) => EXPEL.has(m.type.name))) {
      out.push(p)
      return
    }
    const prevMarks = raw[i - 1]?.marks ?? []
    const nextMarks = raw[i + 1]?.marks ?? []
    const keepWith = (others: readonly Mark[]) => p.marks.filter((m) => !EXPEL.has(m.type.name) || m.isInSet(others))
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(p.text)!
    const lead = m[1]
    let body = m[2]
    const trail = m[3]
    if (!body) {
      out.push({ ...p, marks: keepWith(prevMarks).filter((mk) => mk.isInSet(keepWith(nextMarks))) })
      return
    }
    const leadOut = p.marks.some((mk) => EXPEL.has(mk.type.name) && !mk.isInSet(prevMarks))
    const trailOut = p.marks.some((mk) => EXPEL.has(mk.type.name) && !mk.isInSet(nextMarks))
    if (lead && leadOut) out.push({ node: p.node, text: lead, marks: keepWith(prevMarks) })
    else body = lead + body
    if (trail && trailOut) {
      out.push({ node: p.node, text: body, marks: p.marks })
      out.push({ node: p.node, text: trail, marks: keepWith(nextMarks) })
    } else out.push({ node: p.node, text: body + trail, marks: p.marks })
  })
  // 拆完以后相邻、标记相同的再合起来
  const merged: Piece[] = []
  for (const p of out) {
    const last = merged[merged.length - 1]
    if (last && last.text !== null && p.text !== null && sameMarks(last.marks, p.marks)) {
      merged[merged.length - 1] = { ...last, text: last.text + p.text }
    } else merged.push(p)
  }
  return merged
}

function sameMarks(a: readonly Mark[], b: readonly Mark[]) {
  return a.length === b.length && a.every((m) => m.isInSet(b))
}

/** 原子节点（公式、图片、原样 HTML……）写出来的样子 */
function atomMarkdown(node: PMNode, mode: Mode): string {
  switch (node.type.name) {
    case 'mathInline': {
      const latex = String(node.attrs.latex ?? '').trim()
      return latex ? '$' + latex.replace(/\n/g, ' ').replace(/(^|[^\\])\$/g, '$1\\$') + '$' : ''
    }
    case 'rawInline':
      return String(node.attrs.source ?? '')
    case 'hardBreak':
      if (node.attrs.source) return String(node.attrs.source)
      return mode === 'paragraph' ? '\\\n' : '<br>'
    case 'inlineImage':
    case 'image':
      return imageMarkdown(node.attrs)
    default:
      return node.textContent
  }
}

function codeSpan(text: string, mode: Mode): string {
  let body = text.replace(/\n/g, ' ')
  if (mode === 'table') body = body.replace(/\|/g, '\\|')
  if (!body) return ''
  let longest = 0
  for (const m of body.matchAll(/`+/g)) longest = Math.max(longest, m[0].length)
  const fence = '`'.repeat(longest + 1)
  // 两头的空格会被去掉一个，开头结尾是反引号或者两头都是空格时补一个空格
  const pad = body.startsWith('`') || body.endsWith('`') || /^ [\s\S]*[^ ][\s\S]* $/.test(body) ? ' ' : ''
  return fence + pad + body + pad + fence
}

/** 行首会被当成块级写法的情况：返回要在哪个字符前加反斜杠 */
function lineStartEscapeAt(line: string): number {
  let m: RegExpExecArray | null
  if (/^#{1,6}(?=[ \t]|$)/.test(line)) return 0
  if (/^>/.test(line)) return 0
  if (/^[-+*](?=[ \t]|$)/.test(line)) return 0
  if ((m = /^(\d{1,9})[.)](?=[ \t]|$)/.exec(line))) return m[1].length
  if (/^(?:=+|-+)[ \t]*$/.test(line)) return 0
  if (/^(?:(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) return 0
  if (/^:{3,}/.test(line)) return 0
  if (/^\|/.test(line)) return 0
  if (/^\[\[toc\]\]/i.test(line) || /^\[!/.test(line)) return 0
  if (/^(?:`{3,}|~{3,})/.test(line)) return 0
  if (/^\$\$/.test(line)) return 0
  if (/^<<<[ \t]/.test(line)) return 0
  return -1
}

interface EscapeOpts {
  mode: Mode
  atLineStart: boolean
  /** 前后紧挨着的字符；null 表示中间可能还有 ** 之类的符号，按最保守的方式转义 */
  prevChar: string | null
  nextChar: string | null
  inLink: boolean
  refDefs: boolean
}

function escapeText(text: string, o: EscapeOpts): string {
  let out = ''
  let lineStart = o.atLineStart && o.mode === 'paragraph'
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\n') {
      if (o.mode !== 'paragraph') {
        out += ' '
        continue
      }
      out = out.replace(/[ \t]+$/, '') + '\n'
      lineStart = true
      continue
    }
    if (lineStart) {
      // 行首的空格会被吃掉，4 个以上还会变成代码块
      if (ch === ' ' || ch === '\t') continue
      lineStart = false
      const end = text.indexOf('\n', i)
      const at = lineStartEscapeAt(text.slice(i, end === -1 ? text.length : end))
      if (at >= 0) {
        out += text.slice(i, i + at) + '\\' + text[i + at]
        i += at
        continue
      }
    }
    const prev = i > 0 ? text[i - 1] : o.prevChar
    const next = i + 1 < text.length ? text[i + 1] : o.nextChar
    switch (ch) {
      case '\\':
        out += next === null || next === '' || next === '\n' || ASCII_PUNCT.test(next) ? '\\\\' : '\\'
        break
      case '`':
        out += '\\`'
        break
      case '*':
        out += prev !== null && next !== null && prev !== '' && next !== '' && isSpace(prev) && isSpace(next) ? '*' : '\\*'
        break
      case '_':
        out += prev !== null && next !== null && WORD.test(prev) && WORD.test(next) ? '_' : '\\_'
        break
      case '~':
        out += prev === null || next === null || prev === '~' || next === '~' ? '\\~' : '~'
        break
      case '!':
        out += next === null || next === '[' ? '\\!' : '!'
        break
      case '[': {
        let escape = o.inLink || o.refDefs
        if (!escape) {
          const j = text.indexOf(']', i + 1)
          if (j !== -1) {
            const after = j + 1 < text.length ? text[j + 1] : o.nextChar
            escape = after === null || after === '(' || after === '[' || after === ':'
          }
        }
        out += escape ? '\\[' : '['
        break
      }
      case ']':
        out += o.inLink ? '\\]' : ']'
        break
      case '<':
        out += next === null || /[A-Za-z/!?]/.test(next) ? '\\<' : '<'
        break
      case '&':
        out += /^&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/.test(text.slice(i)) ? '&amp;' : '&'
        break
      case '$':
        out += '\\$'
        break
      case '|':
        out += o.mode === 'table' ? '\\|' : '|'
        break
      case '\u00a0':
        out += '&nbsp;'
        break
      default:
        out += ch
    }
  }
  return out
}

const HTML_TAGS: Record<string, [string, string]> = {
  bold: ['<strong>', '</strong>'],
  italic: ['<em>', '</em>'],
  strike: ['<s>', '</s>'],
}
const MD_DELIM: Record<string, string> = { bold: '**', italic: '*', strike: '~~' }

/** 直接写的网址前后是什么字符时，博客（linkify）还能认出它是网址 */
const linkifyBoundary = (ch: string) => ch === '' || /\s/.test(ch) || (isPunct(ch) && !/[.:/\\\-_@]/.test(ch))

export function renderInline(parent: PMNode, ctx: Ctx, mode: Mode): string {
  /* 1. 切成小段：相邻、标记相同的文字合在一起 */
  const raw: Piece[] = []
  parent.forEach((child) => {
    if (child.type.name === 'mathInline' && !String(child.attrs.latex ?? '').trim()) return
    const marks = [...child.marks].sort((a, b) => rank(a) - rank(b))
    const last = raw[raw.length - 1]
    if (child.isText && last && last.text !== null && sameMarks(last.marks, marks)) {
      raw[raw.length - 1] = { ...last, text: last.text + child.text }
    } else raw.push({ node: child, text: child.isText ? child.text! : null, marks })
  })
  // 段落结尾的换行没有意义（还会留下一个多余的反斜杠）
  while (raw.length && raw[raw.length - 1].node.type.name === 'hardBreak' && !raw[raw.length - 1].node.attrs.source) raw.pop()
  const pieces = expelWhitespace(raw)
  const n = pieces.length

  /* 2. 决定每个标记从哪一段开始、到哪一段结束（保证正确嵌套：先结束的在里面） */
  const nonCode = (p: Piece) => p.marks.filter((m) => m.type.name !== 'code')
  const stack: Span[] = []
  const opens: Span[][] = pieces.map(() => [])
  const closes: Span[][] = Array.from({ length: n + 1 }, () => [])
  const spans: Span[] = []
  const runLength = (m: Mark, from: number) => {
    let k = 0
    for (let j = from; j < n && m.isInSet(nonCode(pieces[j])); j++) k++
    return k
  }
  pieces.forEach((p, i) => {
    const marks = nonCode(p)
    let keep = 0
    while (keep < stack.length && stack[keep].mark.isInSet(marks)) keep++
    while (stack.length > keep) {
      const s = stack.pop()!
      s.close = i
      closes[i].push(s)
    }
    const toOpen = marks.filter((m) => !stack.some((s) => s.mark.eq(m)))
    toOpen.sort((a, b) => runLength(b, i) - runLength(a, i) || rank(a) - rank(b))
    for (const m of toOpen) {
      const s: Span = { mark: m, open: i, close: -1, style: 'md' }
      stack.push(s)
      opens[i].push(s)
      spans.push(s)
    }
  })
  while (stack.length) {
    const s = stack.pop()!
    s.close = n
    closes[n].push(s)
  }

  /* 3. 直接写的网址 */
  const plainOf = (p: Piece) => (p.text !== null ? p.text : atomMarkdown(p.node, mode))
  const plain = pieces.map(plainOf)
  for (const s of spans) {
    if (s.mark.type.name !== 'link' || !s.mark.attrs.autolink || s.close - s.open !== 1) continue
    const p = pieces[s.open]
    const href = String(s.mark.attrs.href ?? '')
    const shown = href.startsWith('mailto:') && !p.text?.startsWith('mailto:') ? href.slice(7) : href
    if (p.text === null || p.text !== shown || nonCode(p).length !== 1 || p.marks.length !== 1 || /[\s<>]/.test(shown)) continue
    if (s.mark.attrs.autolink === 'angle') {
      s.style = 'angle'
      continue
    }
    const others = (list: Span[]) => list.filter((x) => x !== s).length
    const before = s.open === 0 ? (others(opens[0]) ? 'x' : '') : !others(closes[s.open]) && !others(opens[s.open]) ? plain[s.open - 1].slice(-1) : 'x'
    const after = s.close === n ? (others(closes[n]) ? 'x' : '') : !others(closes[s.close]) && !opens[s.close].length ? plain[s.close].charAt(0) : 'x'
    s.style = linkifyBoundary(before) && linkifyBoundary(after) ? 'bare' : 'angle'
  }
  const hasDelims = (s: Span) => s.style === 'md' || s.style === 'html' || s.mark.type.name === 'link' && s.style !== 'bare'
  const delimOpens = opens.map((list) => list.filter(hasDelims))
  const delimCloses = closes.map((list) => list.filter(hasDelims))

  /* 4. 加粗、斜体、删除线：** 两边的字符不合适时改用 <strong> 这类 HTML */
  const firstCls = (i: number) => (i >= n ? 'space' : cls(plain[i].charAt(0)))
  const lastCls = (i: number) => (i < 0 ? 'space' : cls(plain[i].slice(-1)))
  const around = new Map<Span, { ob: Cls; oa: Cls; cb: Cls; ca: Cls }>()
  for (const s of spans) {
    if (!EXPEL.has(s.mark.type.name)) continue
    const i = s.open
    const k = delimOpens[i].indexOf(s)
    const ob: Cls = k > 0 || delimCloses[i].length ? 'punct' : lastCls(i - 1)
    const oa: Cls = k < delimOpens[i].length - 1 ? 'punct' : firstCls(i)
    const j = s.close
    const m = delimCloses[j].indexOf(s)
    const cb: Cls = m > 0 ? 'punct' : lastCls(j - 1)
    const ca: Cls = m < delimCloses[j].length - 1 || (j < n && delimOpens[j].length) ? 'punct' : firstCls(j)
    around.set(s, { ob, oa, cb, ca })
    s.style = canOpenRun(ob, oa) && canCloseRun(cb, ca) ? 'md' : 'html'
  }
  // 又粗又斜的同一段文字写成 ***文字***：两个符号连成一串，按整串判断能不能用
  const twins = new Set<Span>()
  for (let i = 0; i < n; i++) {
    const list = delimOpens[i]
    for (let k = 0; k + 1 < list.length; k++) {
      const a = list[k]
      const b = list[k + 1]
      if (!STAR.has(a.mark.type.name) || !STAR.has(b.mark.type.name) || a.close !== b.close) continue
      const closing = delimCloses[a.close]
      const ia = closing.indexOf(a)
      if (closing[ia - 1] !== b) continue
      const A = around.get(a)!
      const B = around.get(b)!
      if (canOpenRun(A.ob, B.oa) && canCloseRun(B.cb, A.ca)) {
        a.style = 'md'
        b.style = 'md'
        twins.add(a).add(b)
      }
    }
  }
  // 其他两个 * 写法挨在一起时也会连成一串，解析结果说不准，后面那个改用 HTML
  let lastDelim: Span | null = null
  const visit = (s: Span) => {
    const both = lastDelim && twins.has(s) && twins.has(lastDelim)
    if (!both && STAR.has(s.mark.type.name) && s.style === 'md' && lastDelim && STAR.has(lastDelim.mark.type.name) && lastDelim.style === 'md') {
      s.style = 'html'
    }
    lastDelim = s
  }
  for (let i = 0; i <= n; i++) {
    delimCloses[i].forEach(visit)
    if (i === n) break
    delimOpens[i].forEach(visit)
    if (plain[i]) lastDelim = null
  }

  /* 5. 输出 */
  let out = ''
  let linkDepth = 0
  const openDelim = (s: Span): string => {
    const name = s.mark.type.name
    if (name === 'link') {
      if (s.style === 'bare') return ''
      if (s.style === 'angle') return '<'
      linkDepth++
      // 「!」紧挨着「[」会变成图片
      if (/(^|[^\\])(\\\\)*!$/.test(out)) out = out.slice(0, -1) + '\\!'
      return '['
    }
    return s.style === 'html' ? HTML_TAGS[name]?.[0] ?? '' : MD_DELIM[name] ?? ''
  }
  const closeDelim = (s: Span): string => {
    const name = s.mark.type.name
    if (name === 'link') {
      if (s.style === 'bare') return ''
      if (s.style === 'angle') return '>'
      linkDepth--
      return `](${linkDestination(String(s.mark.attrs.href ?? ''))}${linkTitle(s.mark.attrs.title)})`
    }
    return s.style === 'html' ? HTML_TAGS[name]?.[1] ?? '' : MD_DELIM[name] ?? ''
  }
  for (let i = 0; i <= n; i++) {
    for (const s of closes[i]) out += closeDelim(s)
    if (i === n) break
    for (const s of opens[i]) out += openDelim(s)
    const p = pieces[i]
    if (p.text === null) {
      out += plain[i]
      continue
    }
    if (opens[i].some((s) => s.style === 'bare' || s.style === 'angle')) {
      out += p.text
      continue
    }
    if (p.marks.some((m) => m.type.name === 'code')) {
      out += codeSpan(p.text, mode)
      continue
    }
    const prevKnown = i > 0 && !delimCloses[i].length && !delimOpens[i].length
    const nextKnown = i + 1 < n && !delimCloses[i + 1].length && !delimOpens[i + 1].length
    out += escapeText(p.text, {
      mode,
      atLineStart: out === '' || out.endsWith('\n'),
      prevChar: i === 0 && !delimOpens[0].length ? '' : prevKnown ? plain[i - 1].slice(-1) : null,
      nextChar: i === n - 1 && !delimCloses[n].length ? '' : nextKnown ? plain[i + 1].charAt(0) : null,
      inLink: linkDepth > 0,
      refDefs: ctx.refDefs,
    })
  }
  return mode === 'paragraph' ? out.replace(/[ \t]+$/g, '') : out
}
