/*
 * 博客（VitePress 的 markdown-it）支持、但 marked 不认识的写法。
 * 每个规则都按 markdown-it 对应插件的判断方式写，保证编辑器读到的结构和博客显示的一致：
 * - ::: tip 标题 … :::            markdown-it-container（VitePress 的提示块）
 * - $$ … $$ 和 $…$                 markdown-it-mathjax3
 * - [[toc]]                        VitePress 的 tocPlugin
 * - <<< @/文件                     VitePress 的代码片段导入（原样保留）
 * - 行内 HTML、HTML 实体             markdown-it 的 html_inline / entity
 * 这个文件不依赖浏览器，Node 里的测试也直接用它。
 */
import type { MarkdownToken, MarkdownTokenizer } from '@tiptap/core'

export const CALLOUT_KINDS = ['tip', 'warning', 'danger', 'info', 'details'] as const
export type CalloutKind = (typeof CALLOUT_KINDS)[number]

/** VitePress 里另外几种容器，编辑器不认识它们的意思，整块原样保留 */
const OTHER_CONTAINERS = ['v-pre', 'raw', 'code-group']

interface ContainerOpen {
  markers: number
  name: string
  params: string
}

/** 和 markdown-it-container 的 validate 一样：参数去掉首尾空白后按空格切开，第一段是类型名 */
function parseContainerOpen(line: string): ContainerOpen | null {
  const m = /^ {0,3}(:{3,})(.*)$/.exec(line)
  if (!m) return null
  const params = m[2]
  const name = params.trim().split(' ', 2)[0]
  if (!(CALLOUT_KINDS as readonly string[]).includes(name) && !OTHER_CONTAINERS.includes(name)) return null
  return { markers: m[1].length, name, params }
}

/** 把一段源码切成行；末尾的换行不算多出来的一行 */
function splitLines(src: string): { lines: string[]; trailingNewline: boolean } {
  const trailingNewline = src.endsWith('\n')
  const lines = (trailingNewline ? src.slice(0, -1) : src).split('\n')
  return { lines, trailingNewline }
}

function joinRaw(lines: string[], end: number, total: number, trailingNewline: boolean): string {
  const raw = lines.slice(0, end + 1).join('\n')
  return end + 1 < total || trailingNewline ? raw + '\n' : raw
}

/**
 * 找到下一个以 re 开头的行。用在 start 里：能打断段落的写法要告诉 marked 段落到哪里为止，
 * 不然 marked 会把这一行当成段落的延续
 */
function findLineStart(src: string, re: RegExp, accept: (line: string) => boolean = () => true): number {
  const global = new RegExp(re.source, 'gm' + (re.flags.includes('i') ? 'i' : ''))
  let m: RegExpExecArray | null
  while ((m = global.exec(src))) {
    const end = src.indexOf('\n', m.index)
    const line = src.slice(m.index, end === -1 ? src.length : end)
    if (accept(line)) return m.index
    if (global.lastIndex === m.index) global.lastIndex++
  }
  return -1
}

export const containerTokenizer: MarkdownTokenizer = {
  name: 'wrContainer',
  level: 'block',
  start: (src) => findLineStart(src, /^ {0,3}:{3,}/, (line) => !!parseContainerOpen(line)),
  tokenize(src, _tokens, lexer) {
    const { lines, trailingNewline } = splitLines(src)
    const open = parseContainerOpen(lines[0])
    if (!open) return undefined
    // 和 markdown-it-container 一样逐行找结束标记：至少同样多的冒号，后面只能有空白，缩进不超过 3 个空格。
    // 它不管中间是不是代码块，所以这里也不管
    let close = -1
    for (let i = 1; i < lines.length; i++) {
      const m = /^ {0,3}(:{3,})[ \t]*$/.exec(lines[i])
      if (m && m[1].length >= open.markers) {
        close = i
        break
      }
    }
    const end = close === -1 ? lines.length - 1 : close
    const inner = lines.slice(1, close === -1 ? lines.length : close).join('\n')
    const raw = joinRaw(lines, end, lines.length, trailingNewline)
    const isCallout = (CALLOUT_KINDS as readonly string[]).includes(open.name)
    return {
      type: 'wrContainer',
      raw,
      kind: open.name,
      callout: isCallout,
      closed: close !== -1,
      markers: open.markers,
      // VitePress 显示的标题：info.trim().slice(类型名长度).trim()
      title: open.params.trim().slice(open.name.length).trim(),
      tokens: isCallout && inner.trim() ? (lexer.blockTokens(inner + '\n') as MarkdownToken[]) : [],
    }
  },
}

/**
 * 独立公式。规则抄自 markdown-it-mathjax3 的 math_block：
 * 以 $$ 开头的行开始；同一行末尾也是 $$ 就是单行公式；否则一直找到某行（去掉首尾空白后）以 $$ 结尾。
 * 找不到结尾就一直到文章末尾。它可以打断段落。
 */
export const mathBlockTokenizer: MarkdownTokenizer = {
  name: 'wrMathBlock',
  level: 'block',
  start: (src) => findLineStart(src, /^ {0,3}\$\$/),
  tokenize(src) {
    const { lines, trailingNewline } = splitLines(src)
    const m = /^( {0,3})\$\$(.*)$/.exec(lines[0])
    if (!m) return undefined
    const indent = m[1].length
    const firstLine = m[2]
    if (firstLine.trim().slice(-2) === '$$') {
      return {
        type: 'wrMathBlock',
        raw: joinRaw(lines, 0, lines.length, trailingNewline),
        latex: firstLine.trim().slice(0, -2),
        closed: true,
      }
    }
    let end = -1
    let lastLine = ''
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i]
      if (line.trim().slice(-2) === '$$') {
        const from = line.length - line.trimStart().length
        lastLine = line.slice(from, line.lastIndexOf('$$'))
        end = i
        break
      }
    }
    const closed = end !== -1
    const last = closed ? end : lines.length - 1
    const middle = lines.slice(1, closed ? end : lines.length).map((l) => stripIndent(l, indent))
    const latex =
      (firstLine.trim() ? firstLine + '\n' : '') +
      (middle.length ? middle.join('\n') + '\n' : '') +
      (lastLine.trim() ? lastLine : '')
    return {
      type: 'wrMathBlock',
      raw: joinRaw(lines, last, lines.length, trailingNewline),
      latex: latex.replace(/\n$/, ''),
      closed,
    }
  },
}

function stripIndent(line: string, n: number): string {
  let i = 0
  while (i < n && line[i] === ' ') i++
  return line.slice(i)
}

/** [[toc]]：这一行第一个空格前的部分（不分大小写）是 [[toc]] 就算，行里后面的内容博客上不显示 */
export const tocTokenizer: MarkdownTokenizer = {
  name: 'wrToc',
  level: 'block',
  start: (src) => findLineStart(src, /^ {0,3}\[\[toc\]\](?= |$)/i),
  tokenize(src) {
    const m = /^ {0,3}\[\[toc\]\](?: [^\n]*)?(?:\n|$)/i.exec(src)
    if (!m) return undefined
    return { type: 'wrToc', raw: m[0] }
  },
}

/** VitePress 的代码片段导入 <<< @/路径：编辑器不展开，整行原样保留 */
export const snippetTokenizer: MarkdownTokenizer = {
  name: 'wrSnippet',
  level: 'block',
  start: () => -1,
  tokenize(src) {
    const m = /^ {0,3}<<<[ \t][^\n]*(?:\n|$)/.exec(src)
    if (!m) return undefined
    return { type: 'wrSnippet', raw: m[0] }
  },
}

/**
 * 行内公式。规则抄自 markdown-it-mathjax3 的 math_inline：
 * 开头的 $ 后面不能是空格；找下一个没被反斜杠转义的 $；结尾的 $ 前面不能是空格、后面不能是数字；
 * 两个 $ 挨着（$$）在行内不算公式，原样当文字。
 */
export const mathInlineTokenizer: MarkdownTokenizer = {
  name: 'wrMathInline',
  level: 'inline',
  start: (src) => src.indexOf('$'),
  tokenize(src) {
    if (src[0] !== '$') return undefined
    const next = src.charCodeAt(1)
    if (next === 0x20 || next === 0x09) return undefined
    let match = 1
    while ((match = src.indexOf('$', match)) !== -1) {
      let pos = match - 1
      while (src[pos] === '\\') pos--
      if ((match - pos) % 2 === 1) break
      match++
    }
    if (match === -1) return undefined
    if (match === 1) return { type: 'text', raw: '$$', text: '$$' }
    const prev = src.charCodeAt(match - 1)
    const after = src.charCodeAt(match + 1)
    if (prev === 0x20 || prev === 0x09 || (after >= 0x30 && after <= 0x39)) return undefined
    return { type: 'wrMathInline', raw: src.slice(0, match + 1), latex: src.slice(1, match) }
  },
}

/* markdown-it 的 HTML_TAG_RE（lib/common/html_re.mjs） */
const ATTR_NAME = '[a-zA-Z_:][a-zA-Z0-9:._-]*'
const UNQUOTED = '[^"\'=<>`\\x00-\\x20]+'
const ATTR_VALUE = `(?:${UNQUOTED}|'[^']*'|"[^"]*")`
const ATTRIBUTE = `(?:\\s+${ATTR_NAME}(?:\\s*=\\s*${ATTR_VALUE})?)`
const OPEN_TAG = `<[A-Za-z][A-Za-z0-9\\-]*${ATTRIBUTE}*\\s*\\/?>`
const CLOSE_TAG = '<\\/[A-Za-z][A-Za-z0-9\\-]*\\s*>'
const COMMENT = '<!---?>|<!--(?:[^-]|-[^-]|--[^>])*-->'
const PROCESSING = '<[?][\\s\\S]*?[?]>'
const DECLARATION = '<![A-Za-z][^>]*>'
const CDATA = '<!\\[CDATA\\[[\\s\\S]*?\\]\\]>'
const HTML_TAG_RE = new RegExp(`^(?:${OPEN_TAG}|${CLOSE_TAG}|${COMMENT}|${PROCESSING}|${DECLARATION}|${CDATA})`)
/* marked 自己的写法（稍宽一点），保证 marked 认作 HTML 的东西都落到这里，不会被 @tiptap/markdown 当成别的 */
const MARKED_TAG_RE =
  /^(?:<!--(?:-?>|[\s\S]*?(?:-->))|<\/[a-zA-Z][\w:-]*\s*>|<[a-zA-Z][\w-]*(?:\s+[a-zA-Z:_][\w.:-]*(?:\s*=\s*"[^"]*"|\s*=\s*'[^']*'|\s*=\s*[^\s"'=<>`]+)?)*?\s*\/?>|<\?[\s\S]*?\?>|<![a-zA-Z]+\s[\s\S]*?>|<!\[CDATA\[[\s\S]*?\]\]>)/

/** 编辑器在 ** 不生效的地方会写成这几个标签，读回来时要认得它们是加粗、斜体、删除线 */
const MARK_TAGS: Record<string, string> = { strong: 'bold', em: 'italic', s: 'strike' }

export const htmlInlineTokenizer: MarkdownTokenizer = {
  name: 'wrHtmlInline',
  level: 'inline',
  start: (src) => src.indexOf('<'),
  tokenize(src, _tokens, lexer) {
    if (src[0] !== '<') return undefined
    const open = /^<(strong|em|s)>/.exec(src)
    if (open) {
      const tag = open[1]
      const re = new RegExp(`<(/?)${tag}>`, 'g')
      re.lastIndex = open[0].length
      let depth = 1
      let m: RegExpExecArray | null
      while ((m = re.exec(src))) {
        if (!m[1]) depth++
        else if (--depth === 0) break
      }
      if (m && depth === 0) {
        const inner = src.slice(open[0].length, m.index)
        if (inner.trim()) {
          return {
            type: 'wrHtmlMark',
            raw: src.slice(0, m.index + m[0].length),
            mark: MARK_TAGS[tag],
            tokens: lexer.inlineTokens(inner),
          }
        }
      }
    }
    const m = HTML_TAG_RE.exec(src) || MARKED_TAG_RE.exec(src)
    if (!m) return undefined
    return { type: 'wrHtmlInline', raw: m[0], html: m[0] }
  },
}

/** 常见的 HTML 实体。不在表里的实体原样保留（编辑器里显示成灰色小块），保证博客上显示不变 */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", 
  copy: '©', reg: '®', trade: '™', hellip: '…',
  mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
  middot: '·', bull: '•', times: '×', divide: '÷', deg: '°', plusmn: '±', para: '¶', sect: '§',
  cent: '¢', pound: '£', yen: '¥', euro: '€', larr: '←', rarr: '→', uarr: '↑', darr: '↓',
  harr: '↔', lArr: '⇐', rArr: '⇒', hArr: '⇔', le: '≤', ge: '≥', ne: '≠', asymp: '≈', infin: '∞',
  hearts: '♥', check: '✓', star: '☆', starf: '★', prime: '′', Prime: '″', 
  iexcl: '¡', iquest: '¿', frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', micro: 'µ',
  nbsp: String.fromCharCode(0xa0), ensp: String.fromCharCode(0x2002), emsp: String.fromCharCode(0x2003),
  thinsp: String.fromCharCode(0x2009), zwnj: String.fromCharCode(0x200c), zwj: String.fromCharCode(0x200d),
  shy: String.fromCharCode(0xad),
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', pi: 'π', sigma: 'σ', omega: 'ω', lambda: 'λ', mu: 'μ',
}

export function decodeEntity(raw: string): string | null {
  const body = raw.slice(1, -1)
  if (body[0] === '#') {
    const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
    if (!Number.isFinite(code)) return null
    // markdown-it 对 0 和无效码位输出 U+FFFD
    if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '�'
    return String.fromCodePoint(code)
  }
  return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body] : null
}

export const entityTokenizer: MarkdownTokenizer = {
  name: 'wrEntity',
  level: 'inline',
  start: (src) => src.indexOf('&'),
  tokenize(src) {
    const m = /^&(?:#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z][a-zA-Z0-9]{1,31});/.exec(src)
    if (!m) return undefined
    return { type: 'wrEntity', raw: m[0], decoded: decodeEntity(m[0]) }
  },
}

/** marked 的 GFM 把单个 ~ 也当删除线（~x~），markdown-it 只认 ~~。单个 ~ 一律当普通文字 */
export const markedTokenizerOverrides = {
  del(src: string) {
    if (/^~(?!~)/.test(src)) return { type: 'text', raw: '~', text: '~' }
    return false
  },
}
