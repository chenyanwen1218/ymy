/*
 * Markdown ↔ 编辑器文档。
 *
 * 为了让没改动的地方保持原样（发布时 diff 干净），读入时记下每个顶层块的原文和块之间的空白；
 * 写回时，没改过的块（同一个节点对象，或者内容完全一样）直接用原文，改过的块才按 serialize.ts 重新写。
 * ProseMirror 的节点不可变，改了哪个块，只有那个块会变成新对象，所以用 WeakMap 认节点就够了。
 */
import { getSchema, type AnyExtension, type JSONContent } from '@tiptap/core'
import { MarkdownManager } from '@tiptap/markdown'
import type { Node as PMNode, Schema } from '@tiptap/pm/model'
import { createExtensions } from '../extensions.ts'
import { markedTokenizerOverrides } from './tokenizers.ts'
import { childrenOf, hasRefDefs, isSkippable, listMarkerOf, renderBlock, renderBlocks, type Ctx } from './serialize.ts'

export interface SourceInfo {
  /** 读入时的顶层块 */
  blocks: PMNode[]
  /** 每个块的原文（去掉了末尾空白）；null 表示不能直接用原文 */
  raws: (string | null)[]
  /** 原文在文章末尾没有结束（比如代码块没写结尾的 ```），只有它还是最后一块时才能用原文 */
  openEnded: boolean[]
  /** 第 i 块和第 i+1 块之间的原文 */
  seps: string[]
  prefix: string
  suffix: string
  crlf: boolean
  identity: WeakMap<PMNode, number>
}

export interface ParsedMarkdown {
  doc: PMNode
  source: SourceInfo | null
}

function lastLine(text: string): string {
  return text.slice(text.lastIndexOf('\n') + 1)
}

/** 这个块的原文有没有正常结束（没结束的块后面再接内容会被吞进去） */
function isClosed(node: PMNode, raw: string): boolean {
  switch (node.type.name) {
    case 'codeBlock': {
      if (node.attrs.indented) return true
      const open = /^ {0,3}(`{3,}|~{3,})/.exec(raw)
      if (!open || !raw.includes('\n')) return false
      const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lastLine(raw))
      return !!m && m[1][0] === open[1][0] && m[1].length >= open[1].length
    }
    case 'callout':
      return raw.includes('\n') && /^ {0,3}:{3,}[ \t]*$/.test(lastLine(raw))
    case 'mathBlock': {
      const t = raw.trim()
      return t.length >= 4 && t.endsWith('$$')
    }
    case 'rawBlock': {
      const s = raw.trimStart()
      if (/^:{3,}/.test(s)) return raw.includes('\n') && /^ {0,3}:{3,}[ \t]*$/.test(lastLine(raw))
      if (s.startsWith('<!--')) return s.includes('-->')
      const tag = /^<(script|pre|style|textarea)\b/i.exec(s)
      if (tag) return new RegExp(`</${tag[1]}>`, 'i').test(s)
      if (s.startsWith('<?')) return s.includes('?>')
      if (s.startsWith('<![CDATA[')) return s.includes(']]>')
      if (/^<![A-Za-z]/.test(s)) return s.includes('>')
      return true
    }
    default:
      return true
  }
}

const LIST_TYPES = new Set(['bulletList', 'orderedList'])

export class MarkdownIO {
  readonly schema: Schema
  readonly manager: MarkdownManager

  constructor(extensions: AnyExtension[]) {
    this.schema = getSchema(extensions)
    this.manager = new MarkdownManager({ extensions })
    // marked 是全局共用的一个实例，这个改动只做一次（MarkdownIO 本身也只建一个）
    this.manager.instance.use({ tokenizer: markedTokenizerOverrides as any })
  }

  /** 读 Markdown。schema 用编辑器自己的（节点要和编辑器是同一套类型） */
  parse(markdown: string, schema: Schema = this.schema): ParsedMarkdown {
    const crlf = markdown.includes('\r\n')
    const src = markdown.replace(/\r\n?/g, '\n')
    const json = this.manager.parse(src)
    // @tiptap/markdown 会把多余的空行变成空段落，博客上这些空行不显示，去掉
    const nodesJson = (json.content ?? []).filter((n: JSONContent) => !(n.type === 'paragraph' && !n.content?.length))

    const tokens = this.manager.instance.lexer(src) as unknown as { type: string; raw: string }[]
    const starts: number[] = []
    const raws: string[] = []
    let pos = 0
    for (const t of tokens) {
      if (t.type !== 'space') {
        starts.push(pos)
        raws.push(t.raw.replace(/\s+$/, ''))
      }
      pos += t.raw.length
    }
    const aligned = pos === src.length && raws.length === nodesJson.length
    if (!aligned && typeof console !== 'undefined') {
      console.warn('[写作台] 正文的分块没对上，这篇文章保存时会整篇重新排版', { blocks: raws.length, nodes: nodesJson.length })
    }

    const blocks = nodesJson.map((n: JSONContent, i: number) => {
      try {
        const node = schema.nodeFromJSON(n)
        node.check()
        return node
      } catch (err) {
        // 读不懂的结构不能丢：整块原样保留
        if (typeof console !== 'undefined') console.warn('[写作台] 有一块内容读不懂，原样保留', err)
        const source = aligned ? raws[i] : JSON.stringify(n)
        return schema.nodes.rawBlock.create({ source })
      }
    })
    const children = blocks.length ? blocks : [schema.nodes.paragraph.create()]
    const doc = schema.nodes.doc.create(null, children)
    if (!aligned) return { doc, source: null }

    const seps: string[] = []
    for (let i = 0; i < raws.length - 1; i++) seps.push(src.slice(starts[i] + raws[i].length, starts[i + 1]))
    const last = raws.length - 1
    const source: SourceInfo = {
      blocks,
      raws: [...raws],
      openEnded: blocks.map((b, i) => !isClosed(b, raws[i])),
      seps,
      prefix: raws.length ? src.slice(0, starts[0]) : '',
      suffix: raws.length ? src.slice(starts[last] + raws[last].length) : '',
      crlf,
      identity: new WeakMap(),
    }
    blocks.forEach((b, i) => source.identity.set(b, i))
    return { doc, source }
  }

  /** 编辑器载入文档后，把它的顶层节点和原文对应起来 */
  bind(doc: PMNode, source: SourceInfo | null) {
    if (!source) return
    const n = Math.min(doc.childCount, source.blocks.length)
    for (let i = 0; i < n; i++) {
      const child = doc.child(i)
      if (child === source.blocks[i] || child.eq(source.blocks[i])) source.identity.set(child, i)
    }
  }

  /** 写 Markdown。source 为 null 时整篇重新排版 */
  serialize(doc: PMNode, source: SourceInfo | null): string {
    const ctx: Ctx = { refDefs: hasRefDefs(doc) }
    const kept = childrenOf(doc).filter((n) => !isSkippable(n))

    /* 第一步：哪些块可以直接用原文 */
    const idxs: (number | undefined)[] = []
    const raws: (string | null)[] = []
    let prevIdx = -1
    let prevRaw = false
    kept.forEach((node, n) => {
      let idx = source?.identity.get(node)
      if (idx === undefined && source && (n === 0 || prevRaw)) {
        // 改了又改回来的块，内容和原来一样也用原文
        const k = prevIdx + 1
        if (k < source.blocks.length && source.blocks[k].eq(node)) {
          idx = k
          source.identity.set(node, k)
        }
      }
      let raw = idx !== undefined && source ? source.raws[idx] : null
      // 原文没有结束的块（比如没写结尾的 ```），后面再接内容会被吞进去
      if (raw !== null && source && idx !== undefined && source.openEnded[idx] && n !== kept.length - 1) raw = null
      // 紧跟在列表后面、开头有缩进的原文会被当成列表的一部分
      const prevNode = kept[n - 1]
      const adjacent = raw !== null && prevRaw && idx === prevIdx + 1
      if (raw !== null && prevNode && LIST_TYPES.has(prevNode.type.name) && !adjacent && /^[ \t]/.test(raw)) raw = null
      idxs.push(idx)
      raws.push(raw)
      prevIdx = idx ?? -2
      prevRaw = raw !== null
    })

    /* 第二步：拼起来，改过的块重新写 */
    let out = ''
    let prev: { type: string; text: string } | null = null
    kept.forEach((node, n) => {
      const raw = raws[n]
      const idx = idxs[n]
      let text: string
      if (raw !== null) text = raw
      else {
        const nextRaw = n + 1 < kept.length ? raws[n + 1] : null
        const next = nextRaw !== null ? { type: kept[n + 1].type.name, text: nextRaw } : null
        try {
          text = renderBlock(node, ctx, prev, next)
          // 前后两个同类列表的符号实在错不开时，用一个空注释隔开，免得连成一个列表
          if (next && next.type === node.type.name && LIST_TYPES.has(next.type) && listMarkerOf(next.type, next.text) === listMarkerOf(node.type.name, text))
            text += '\n\n<!-- -->'
        } catch (err) {
          if (typeof console !== 'undefined') console.error('[写作台] 这一块写成 Markdown 时出错，按纯文字保存', err)
          text = node.textContent
        }
      }
      const prevWasRaw = n > 0 && raws[n - 1] !== null
      if (n === 0) out += raw !== null && idx === 0 && source ? source.prefix : ''
      else out += raw !== null && prevWasRaw && idx === (idxs[n - 1] ?? -9) + 1 && source ? source.seps[idx! - 1] : '\n\n'
      out += text
      prev = { type: node.type.name, text }
    })
    if (kept.length) {
      const last = kept.length - 1
      out += raws[last] !== null && source && idxs[last] === source.blocks.length - 1 ? source.suffix : '\n'
    }
    return source?.crlf ? out.replace(/\n/g, '\r\n') : out
  }

  /** 一段内容（复制时用）写成 Markdown */
  serializeNodes(nodes: PMNode[]): string {
    const ctx: Ctx = { refDefs: false }
    return renderBlocks(nodes, ctx)
  }
}

let shared: MarkdownIO | null = null

/** 整个页面共用一个（@tiptap/markdown 用的 marked 是全局实例，切词规则只注册一次） */
export function getMarkdownIO(): MarkdownIO {
  if (!shared) shared = new MarkdownIO(createExtensions())
  return shared
}
