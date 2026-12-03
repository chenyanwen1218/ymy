/*
 * 编辑器的全部节点、标记和 Markdown 读法。组件（BlockEditor.vue）和 Node 里的测试共用 createExtensions()。
 * 这里不引用 .vue 文件，也不在顶层访问 window/document：界面相关的东西（节点视图、斜杠菜单）由组件传进来。
 *
 * Markdown 怎么读：@tiptap/markdown 用 marked 切词，再按词的类型找这里各扩展的 parseMarkdown。
 * Markdown 怎么写：不用各扩展自带的 renderMarkdown，统一在 md/serialize.ts 里写，好控制和博客渲染一致。
 */
import {
  Extension,
  InputRule,
  Node,
  flattenExtensions,
  markInputRule,
  mergeAttributes,
  nodeInputRule,
  wrappingInputRule,
  type AnyExtension,
  type JSONContent,
  type MarkdownParseHelpers,
  type MarkdownToken,
  type NodeViewRenderer,
} from '@tiptap/core'
import { StarterKit } from '@tiptap/starter-kit'
import { BulletList, ListItem, ListKeymap, OrderedList } from '@tiptap/extension-list'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Image } from '@tiptap/extension-image'
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { Dropcursor, Gapcursor, Placeholder, TrailingNode, UndoRedo } from '@tiptap/extensions'
import { TextSelection } from '@tiptap/pm/state'
import { lowlight } from './languages.ts'
import { tableStyleOf } from './md/serialize.ts'
import {
  CALLOUT_KINDS,
  containerTokenizer,
  entityTokenizer,
  htmlInlineTokenizer,
  mathBlockTokenizer,
  mathInlineTokenizer,
  snippetTokenizer,
  tocTokenizer,
} from './md/tokenizers.ts'

type Tok = MarkdownToken & Record<string, any>
type H = MarkdownParseHelpers

export interface WriterViews {
  callout?: NodeViewRenderer
  codeBlock?: NodeViewRenderer
  mathBlock?: NodeViewRenderer
  mathInline?: NodeViewRenderer
  image?: NodeViewRenderer
  inlineImage?: NodeViewRenderer
}

export interface ExtensionOptions {
  /** 空文档时的提示文字 */
  placeholder?: string | (() => string)
  /** 节点的显示方式（Vue 组件），只有浏览器里的编辑器需要 */
  views?: WriterViews
  /** 组件额外加的扩展（斜杠菜单等） */
  extra?: AnyExtension[]
}

/* ---------- 读 Markdown 用到的小工具 ---------- */

const textTok = (text: string): Tok => ({ type: 'text', raw: text, text })

/** marked 把「- [ ] 文字」当待办，博客不支持待办，要把「[ ] 」还原成文字 */
function restoreCheckbox(tokens: Tok[]): Tok[] {
  const out: Tok[] = []
  for (const t of tokens) {
    if (t.type === 'checkbox') {
      out.push({ type: 'text', raw: t.raw, text: t.raw, tokens: [textTok(t.raw)] })
      continue
    }
    if ((t.type === 'paragraph' || t.type === 'text') && t.tokens?.some((c: Tok) => c.type === 'checkbox')) {
      out.push({ ...t, tokens: t.tokens.map((c: Tok) => (c.type === 'checkbox' ? textTok(c.raw) : c)) })
      continue
    }
    out.push(t)
  }
  // 紧凑列表里 checkbox 和后面的文字是两个块级的 text，合成一个
  const merged: Tok[] = []
  for (const t of out) {
    const last = merged[merged.length - 1]
    if (last && last.type === 'text' && t.type === 'text' && last.tokens && t.tokens) {
      merged[merged.length - 1] = { ...last, raw: last.raw + t.raw, text: last.text + t.text, tokens: [...last.tokens, ...t.tokens] }
    } else merged.push(t)
  }
  return merged
}

/**
 * 给一段内容加上标记。@tiptap/markdown 只给文字加，夹在里面的图片、公式会丢掉标记
 * （比如 [![徽章](...)](链接) 的链接），这里先给它们加上
 */
function markAll(type: string, content: JSONContent[], h: H, attrs?: Record<string, any>) {
  const mark = attrs ? { type, attrs } : { type }
  const withMark = content.map((node) => (node.type === 'text' ? node : { ...node, marks: [...(node.marks ?? []), mark] }))
  return h.applyMark(type, withMark, attrs)
}

function imageAttrs(t: Tok) {
  return { src: t.href ?? '', alt: t.text ?? '', title: t.title || null }
}

function parseListItem(item: Tok, h: H): JSONContent {
  const tokens = item.task ? restoreCheckbox(item.tokens ?? []) : item.tokens ?? []
  const content: JSONContent[] = []
  for (const t of tokens) {
    if (t.type === 'text') {
      content.push({ type: 'paragraph', content: h.parseInline(t.tokens ?? [textTok(t.text ?? '')]) })
    } else if (t.type !== 'space') {
      content.push(...h.parseChildren([t]))
    }
  }
  // 列表项第一块必须是段落（编辑器的规定）；原文第一块是代码块之类时补一个空段落，写回时会跳过它
  if (!content.length || content[0].type !== 'paragraph') content.unshift({ type: 'paragraph' })
  return { type: 'listItem', content }
}

function rawBlock(source: string): JSONContent {
  return { type: 'rawBlock', attrs: { source: source.replace(/\s+$/, '') } }
}

const blockChildren = (tokens: Tok[] | undefined, h: H): JSONContent[] => {
  const content = h.parseChildren(tokens ?? []).filter(Boolean)
  return content.length ? content : [{ type: 'paragraph' }]
}

/* ---------- 从 StarterKit 里取出要用的扩展，逐个改 ---------- */

function starterKitParts() {
  const kit = StarterKit.configure({
    codeBlock: false,
    underline: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    dropcursor: false,
    gapcursor: false,
    undoRedo: false,
    trailingNode: false,
    heading: { levels: [1, 2, 3, 4, 5, 6] },
    link: {
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      defaultProtocol: 'https',
      HTMLAttributes: { target: null, rel: null },
    },
  })
  const byName = new Map<string, AnyExtension>()
  for (const ext of flattenExtensions([kit])) if (ext.name !== 'starterKit') byName.set(ext.name, ext)
  const get = (name: string) => {
    const ext = byName.get(name)
    if (!ext) throw new Error(`StarterKit 里没有 ${name}`)
    return ext as any
  }
  return { get }
}

export function createExtensions(options: ExtensionOptions = {}): AnyExtension[] {
  const views = options.views ?? {}
  const { get } = starterKitParts()

  const Document = get('doc')
  const Text = get('text')
  // 自带的 **粗体** 输入规则要求前面是空格，中文里前面通常是汉字，改成前面不是同一个符号就行
  const Bold = get('bold').extend({
    parseMarkdown: (t: Tok, h: H) => markAll('bold', h.parseInline(t.tokens ?? []), h),
    addInputRules() {
      return [
        markInputRule({ find: /(?<![*\\])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, type: this.type }),
        markInputRule({ find: /(?:^|\s)(__(?!\s+__)((?:[^_]+))__(?!\s+__))$/, type: this.type }),
      ]
    },
  })
  const Italic = get('italic').extend({
    parseMarkdown: (t: Tok, h: H) => markAll('italic', h.parseInline(t.tokens ?? []), h),
    addInputRules() {
      return [
        markInputRule({ find: /(?<![*\\])\*([^*\s](?:[^*]*[^*\s])?)\*$/, type: this.type }),
        markInputRule({ find: /(?:^|\s)(_(?!\s+_)((?:[^_]+))_(?!\s+_))$/, type: this.type }),
      ]
    },
  })
  const Strike = get('strike').extend({
    parseMarkdown: (t: Tok, h: H) => markAll('strike', h.parseInline(t.tokens ?? []), h),
    addInputRules() {
      return [markInputRule({ find: /(?<![~\\])~~([^~\s](?:[^~]*[^~\s])?)~~$/, type: this.type })]
    },
  })
  const Code = get('code').extend({
    // 允许行内代码同时是链接或加粗（博客里常见 [`npm run dev`](...)）
    excludes: '',
  })
  const Link = get('link').extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        // 原文里直接写的网址（没有 [文字](地址)），写回时保持原样
        autolink: { default: null, rendered: false },
      }
    },
    parseMarkdown: (token: Tok, h: H) => {
      const bare = token.raw === token.text
      const angle = !bare && token.raw === `<${token.text}>`
      // www. 开头的网址 marked 会自动变成链接，但博客（linkify 关了模糊匹配）不会，保持文字
      if (bare && !/^[a-z][a-z0-9+.-]*:/i.test(token.text) && !String(token.href).startsWith('mailto:')) {
        return { type: 'text', text: token.text }
      }
      return markAll('link', h.parseInline(token.tokens ?? []), h, {
        href: token.href,
        title: token.title || null,
        autolink: bare ? 'bare' : angle ? 'angle' : null,
      })
    },
  })

  const Paragraph = get('paragraph').extend({
    parseMarkdown: (token: Tok, h: H) => {
      const tokens: Tok[] = token.tokens ?? []
      const meaningful = tokens.filter((t) => !(t.type === 'text' && !String(t.raw ?? '').trim()))
      if (meaningful.length === 1 && meaningful[0].type === 'image') {
        return { type: 'image', attrs: imageAttrs(meaningful[0]) }
      }
      return { type: 'paragraph', content: h.parseInline(tokens) }
    },
  })

  const Heading = get('heading').extend({
    parseMarkdown: (token: Tok, h: H) => ({
      type: 'heading',
      attrs: { level: token.depth || 1 },
      content: h.parseInline(token.tokens ?? []),
    }),
  })

  const Blockquote = get('blockquote').extend({
    parseMarkdown: (token: Tok, h: H) => {
      // GitHub 风格的提示（> [!TIP]）VitePress 会显示成提示块，编辑器不认识，整块原样保留
      if (/^ {0,3}> ?\[!\w+\]/i.test(token.raw)) return rawBlock(token.raw)
      return { type: 'blockquote', content: blockChildren(token.tokens, h) }
    },
  })

  const HorizontalRule = get('horizontalRule').extend({
    parseMarkdown: () => ({ type: 'horizontalRule' }),
  })

  const HardBreak = get('hardBreak').extend({
    addAttributes() {
      // 原文里写成 <br> 的换行，写回时保持 <br>
      return { source: { default: null, rendered: false } }
    },
    parseMarkdown: () => ({ type: 'hardBreak' }),
  })

  const Bullet = BulletList.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        tight: { default: true, rendered: false },
        bullet: { default: '-', rendered: false },
      }
    },
    parseMarkdown: (token: Tok, h: H) => {
      if (token.type !== 'list' || token.ordered) return []
      return {
        type: 'bulletList',
        attrs: { tight: !token.loose, bullet: /^\s*([-+*])/.exec(token.raw)?.[1] ?? '-' },
        content: (token.items ?? []).map((item: Tok) => parseListItem(item, h)),
      }
    },
  })

  const Ordered = OrderedList.extend({
    // OrderedList 自带的切词和 CommonMark 不完全一样，用 marked 自己的
    markdownTokenizer: null as any,
    addAttributes() {
      return {
        ...this.parent?.(),
        tight: { default: true, rendered: false },
        delimiter: { default: '.', rendered: false },
      }
    },
    parseMarkdown: (token: Tok, h: H) => {
      if (token.type !== 'list' || !token.ordered) return []
      const start = typeof token.start === 'number' ? token.start : parseInt(token.start, 10) || 1
      return {
        type: 'orderedList',
        attrs: { start, tight: !token.loose, delimiter: /^\s*\d+([.)])/.exec(token.raw)?.[1] ?? '.' },
        content: (token.items ?? []).map((item: Tok) => parseListItem(item, h)),
      }
    },
  })

  const Item = ListItem.extend({
    parseMarkdown: (token: Tok, h: H) => (token.type === 'list_item' ? parseListItem(token, h) : []),
  })

  const CodeBlock = CodeBlockLowlight.extend({
    addAttributes() {
      return {
        ...this.parent?.(),
        // ```ts{2} 里语言后面的部分（行高亮、:line-numbers 等），原样保留
        meta: { default: '', rendered: false },
        // 原文是缩进 4 个空格的代码块
        indented: { default: false, rendered: false },
      }
    },
    parseMarkdown: (token: Tok) => {
      const fenced = token.codeBlockStyle !== 'indented'
      let language = ''
      let meta = ''
      if (fenced) {
        const info = (/^ {0,3}(?:`{3,}|~{3,})(.*)$/m.exec(token.raw)?.[1] ?? '').trim()
        language = /^[^\s{:=]*/.exec(info)?.[0] ?? ''
        meta = info.slice(language.length)
      }
      return {
        type: 'codeBlock',
        attrs: { language: language || null, meta, indented: !fenced },
        content: token.text ? [{ type: 'text', text: token.text }] : [],
      }
    },
    addNodeView() {
      return views.codeBlock ?? null
    },
  }).configure({ lowlight, enableTabIndentation: true, tabSize: 2, defaultLanguage: null })

  const BlockImage = Image.extend({
    draggable: true,
    addAttributes() {
      return {
        ...this.parent?.(),
        // 正在上传的图片：src 是本地预览地址，写 Markdown 时跳过
        uploadId: { default: null, rendered: false },
      }
    },
    // 段落里单独一张图在 Paragraph 里处理成这个块级图片；夹在文字里的图片走这里，变成行内图片
    parseMarkdown: (token: Tok) => ({ type: 'inlineImage', attrs: imageAttrs(token) }),
    addNodeView() {
      return views.image ?? null
    },
  }).configure({ inline: false, allowBase64: false })

  const InlineImage = Node.create({
    name: 'inlineImage',
    group: 'inline',
    inline: true,
    atom: true,
    draggable: true,
    addAttributes() {
      return { src: { default: '' }, alt: { default: '' }, title: { default: null } }
    },
    parseHTML() {
      return [{ tag: 'img[data-inline-image]' }]
    },
    renderHTML({ HTMLAttributes }) {
      return ['img', mergeAttributes(HTMLAttributes, { 'data-inline-image': '' })]
    },
    addNodeView() {
      return views.inlineImage ?? null
    },
  })

  const TableExt = Table.extend({
    // Table 自带的切词会把代码里的 | 当成普通字符，GFM 和博客都不这样，用 marked 自己的
    markdownTokenizer: null as any,
    addAttributes() {
      return {
        ...this.parent?.(),
        // 原文的写法：各列按宽度对齐过 / 原来的分隔行。改了表格内容后照这个样子写回去
        mdAligned: { default: false, rendered: false },
        mdDelimiter: { default: null, rendered: false },
      }
    },
    parseMarkdown: (token: Tok, h: H) => {
      const style = tableStyleOf(token.raw)
      const align: (string | null)[] = token.align ?? []
      const cell = (type: string, c: Tok, i: number): JSONContent => ({
        type,
        attrs: { align: align[i] ?? null },
        content: [{ type: 'paragraph', content: h.parseInline(c.tokens ?? []) }],
      })
      const rows: JSONContent[] = [
        { type: 'tableRow', content: (token.header ?? []).map((c: Tok, i: number) => cell('tableHeader', c, i)) },
        ...(token.rows ?? []).map((r: Tok[]) => ({
          type: 'tableRow',
          content: r.map((c, i) => cell('tableCell', c, i)),
        })),
      ]
      return { type: 'table', attrs: { mdAligned: style.aligned, mdDelimiter: style.delimiter }, content: rows }
    },
  }).configure({ resizable: false, allowTableNodeSelection: false })
  // Markdown 的表格单元格里只能写一行文字
  const Header = TableHeader.extend({ content: 'paragraph' })
  const Cell = TableCell.extend({ content: 'paragraph' })

  /* ---------- 博客特有的块 ---------- */

  const Callout = Node.create({
    name: 'callout',
    group: 'block',
    content: 'block+',
    defining: true,
    addAttributes() {
      return {
        kind: { default: 'tip' },
        title: { default: '' },
      }
    },
    parseHTML() {
      return [
        {
          tag: 'div[data-callout]',
          contentElement: '[data-callout-body]',
          getAttrs: (el) => ({
            kind: (el as HTMLElement).getAttribute('data-callout') || 'tip',
            title: (el as HTMLElement).getAttribute('data-title') || '',
          }),
        },
      ]
    },
    renderHTML({ node }) {
      return [
        'div',
        { 'data-callout': node.attrs.kind, 'data-title': node.attrs.title, class: `wr-callout is-${node.attrs.kind}` },
        ['div', { 'data-callout-body': '' }, 0],
      ]
    },
    markdownTokenName: 'wrContainer',
    markdownTokenizer: containerTokenizer,
    parseMarkdown: (token: Tok, h: H) => {
      if (!token.callout) return rawBlock(token.raw)
      return {
        type: 'callout',
        attrs: { kind: token.kind, title: token.title },
        content: blockChildren(token.tokens, h),
      }
    },
    addNodeView() {
      return views.callout ?? null
    },
    addInputRules() {
      return [
        wrappingInputRule({
          find: /^:::(tip|warning|danger|info|details)?\s$/,
          type: this.type,
          getAttributes: (m) => ({ kind: m[1] || 'tip', title: '' }),
        }),
      ]
    },
    addKeyboardShortcuts() {
      // 提示块里：第一行开头按退格把这一行移出提示块；最后一个空行按回车跳出提示块
      const inCallout = () => {
        const { $from, empty } = this.editor.state.selection
        if (!empty || $from.depth < 2) return null
        const parent = $from.node(-1)
        if (parent.type.name !== 'callout' || !$from.parent.isTextblock) return null
        return { $from, parent, index: $from.index(-1) }
      }
      return {
        Backspace: () => {
          const c = inCallout()
          if (!c || c.$from.parentOffset !== 0 || c.index !== 0) return false
          return this.editor.commands.lift('callout')
        },
        Enter: () => {
          const c = inCallout()
          if (!c || c.$from.parent.content.size !== 0 || c.index !== c.parent.childCount - 1 || c.parent.childCount < 2)
            return false
          return this.editor.commands.lift('callout')
        },
      }
    },
  })

  const MathBlock = Node.create({
    name: 'mathBlock',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    addAttributes() {
      return { latex: { default: '' } }
    },
    parseHTML() {
      return [{ tag: 'div[data-math-block]', getAttrs: (el) => ({ latex: (el as HTMLElement).getAttribute('data-latex') ?? '' }) }]
    },
    renderHTML({ node }) {
      return ['div', { 'data-math-block': '', 'data-latex': node.attrs.latex, class: 'wr-math-block' }, `$$${node.attrs.latex}$$`]
    },
    markdownTokenName: 'wrMathBlock',
    markdownTokenizer: mathBlockTokenizer,
    parseMarkdown: (token: Tok) => ({ type: 'mathBlock', attrs: { latex: token.latex } }),
    addNodeView() {
      return views.mathBlock ?? null
    },
    addInputRules() {
      return [nodeInputRule({ find: /^\$\$\s$/, type: this.type, getAttributes: () => ({ latex: '' }) })]
    },
  })

  const MathInline = Node.create({
    name: 'mathInline',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    addAttributes() {
      return { latex: { default: '' } }
    },
    parseHTML() {
      return [{ tag: 'span[data-math-inline]', getAttrs: (el) => ({ latex: (el as HTMLElement).getAttribute('data-latex') ?? '' }) }]
    },
    renderHTML({ node }) {
      return ['span', { 'data-math-inline': '', 'data-latex': node.attrs.latex, class: 'wr-math-inline' }, `$${node.attrs.latex}$`]
    },
    markdownTokenName: 'wrMathInline',
    markdownTokenizer: mathInlineTokenizer,
    parseMarkdown: (token: Tok) => ({ type: 'mathInline', attrs: { latex: token.latex } }),
    addNodeView() {
      return views.mathInline ?? null
    },
    addInputRules() {
      return [
        new InputRule({
          // $公式$：开头 $ 后不是空格，结尾 $ 前不是空格；$$ 不触发
          find: /(^|[^\\$])\$([^\s$](?:[^$]*[^\s$])?)\$$/,
          handler: ({ state, range, match }) => {
            const start = range.from + match[1].length
            state.tr.replaceWith(start, range.to, this.type.create({ latex: match[2] }))
          },
        }),
      ]
    },
  })

  const MoreMarker = Node.create({
    name: 'moreMarker',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    parseHTML() {
      return [{ tag: 'div[data-more]' }]
    },
    renderHTML() {
      return ['div', { 'data-more': '', class: 'wr-more' }, ['span', { class: 'wr-more-label' }, '摘要到这里']]
    },
  })

  const TocMarker = Node.create({
    name: 'tocMarker',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    parseHTML() {
      return [{ tag: 'div[data-toc]' }]
    },
    renderHTML() {
      return ['div', { 'data-toc': '', class: 'wr-toc' }, ['span', { class: 'wr-toc-label' }, '目录（发布后按标题自动生成）']]
    },
    markdownTokenName: 'wrToc',
    markdownTokenizer: tocTokenizer,
    parseMarkdown: () => ({ type: 'tocMarker' }),
  })

  /** 读不懂的块：原样保留，不能在编辑器里改，写回时一字不差 */
  const RawBlock = Node.create({
    name: 'rawBlock',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: true,
    addAttributes() {
      return { source: { default: '' } }
    },
    parseHTML() {
      return [{ tag: 'div[data-raw-block]', getAttrs: (el) => ({ source: (el as HTMLElement).getAttribute('data-source') ?? '' }) }]
    },
    renderHTML({ node }) {
      const source = String(node.attrs.source)
      const preview = source.length > 80 ? source.slice(0, 80) + '…' : source
      return [
        'div',
        { 'data-raw-block': '', 'data-source': source, class: 'wr-raw-block', title: source },
        ['span', { class: 'wr-raw-label' }, '原样保留的内容'],
        ['code', { class: 'wr-raw-code' }, preview],
      ]
    },
    markdownTokenName: 'wrSnippet',
    markdownTokenizer: snippetTokenizer,
    parseMarkdown: (token: Tok) => rawBlock(token.raw),
  })

  const RawInline = Node.create({
    name: 'rawInline',
    group: 'inline',
    inline: true,
    atom: true,
    selectable: true,
    addAttributes() {
      return { source: { default: '' } }
    },
    parseHTML() {
      return [{ tag: 'span[data-raw-inline]', getAttrs: (el) => ({ source: (el as HTMLElement).getAttribute('data-source') ?? '' }) }]
    },
    renderHTML({ node }) {
      const source = String(node.attrs.source)
      const preview = source.length > 24 ? source.slice(0, 24) + '…' : source
      return ['span', { 'data-raw-inline': '', 'data-source': source, class: 'wr-raw-inline', title: `原样保留的内容：${source}` }, preview]
    },
    markdownTokenName: 'wrHtmlInline',
    markdownTokenizer: htmlInlineTokenizer,
    parseMarkdown: (token: Tok) => {
      if (/^<br\s*\/?>$/i.test(token.raw)) return { type: 'hardBreak', attrs: { source: token.raw } }
      return { type: 'rawInline', attrs: { source: token.raw } }
    },
  })

  /* 只负责读 Markdown、没有自己节点的几种词 */
  const parseOnly = (name: string, tokenName: string, parse: (t: Tok, h: H) => any, tokenizer?: any) =>
    Extension.create({ name, markdownTokenName: tokenName, markdownTokenizer: tokenizer, parseMarkdown: parse })

  const MdHtmlBlock = parseOnly('mdHtmlBlock', 'html', (t) =>
    t.raw.trim() === '<!-- more -->' ? { type: 'moreMarker' } : rawBlock(t.raw),
  )
  // 引用式链接的定义 [名字]: 地址
  const MdDef = parseOnly('mdDef', 'def', (t) => rawBlock(t.raw))
  const MdCheckbox = parseOnly('mdCheckbox', 'checkbox', (t) => ({ type: 'text', text: t.raw }))
  // <strong>…</strong>、<em>…</em>、<s>…</s>：和 ** * ~~ 一样
  const MdHtmlMark = parseOnly('mdHtmlMark', 'wrHtmlMark', (t, h) => markAll(t.mark, h.parseInline(t.tokens ?? []), h))
  const MdEntity = parseOnly(
    'mdEntity',
    'wrEntity',
    (t) => (t.decoded !== null ? { type: 'text', text: t.decoded } : { type: 'rawInline', attrs: { source: t.raw } }),
    entityTokenizer,
  )

  const placeholderText = () =>
    (typeof options.placeholder === 'function' ? options.placeholder() : options.placeholder) || '输入「/」插入内容'

  return [
    Document,
    Text,
    Paragraph,
    Heading,
    Blockquote,
    Bullet,
    Ordered,
    Item,
    ListKeymap,
    CodeBlock,
    HorizontalRule,
    HardBreak,
    BlockImage,
    InlineImage,
    TableExt,
    TableRow,
    Header,
    Cell,
    Callout,
    MathBlock,
    MathInline,
    MoreMarker,
    TocMarker,
    RawBlock,
    RawInline,
    Bold,
    Italic,
    Strike,
    Code,
    Link,
    MdHtmlBlock,
    MdDef,
    MdCheckbox,
    MdHtmlMark,
    MdEntity,
    UndoRedo.configure({ depth: 200 }),
    Dropcursor.configure({ color: 'var(--wr-accent)', width: 2 }),
    Gapcursor,
    TrailingNode.configure({ node: 'paragraph', notAfter: ['paragraph'] }),
    Placeholder.configure({
      includeChildren: true,
      showOnlyCurrent: true,
      placeholder: ({ editor, node, pos }) => {
        if (editor.isEmpty) return placeholderText()
        if (node.type.name === 'paragraph') {
          // 表格里不能用斜杠菜单，不提示
          const $pos = editor.state.doc.resolve(Math.min(pos, editor.state.doc.content.size))
          for (let d = $pos.depth; d > 0; d--) {
            if ($pos.node(d).type.spec.tableRole) return ''
          }
          return '输入「/」插入内容'
        }
        if (node.type.name === 'heading') return `标题 ${node.attrs.level}`
        return ''
      },
    }),
    ...(options.extra ?? []),
  ]
}

export { CALLOUT_KINDS }

/** 把光标放到某个块里（块手柄菜单用） */
export function selectionInside(doc: any, pos: number) {
  return TextSelection.near(doc.resolve(pos + 1))
}
