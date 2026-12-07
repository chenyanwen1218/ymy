/*
 * 斜杠菜单：在行首输入「/」（中文输入法下是「、」）弹出，可以继续打字过滤（中文、拼音、拼音首字母、英文都行）。
 * 用 @tiptap/suggestion 实现，菜单用它给的 mount（@floating-ui/dom）定位。
 */
import { Extension, type Editor, type Range } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { VueRenderer } from '@tiptap/vue-3'
import { shift, size } from '@floating-ui/dom'
import type { Component } from 'vue'
import {
  Heading1,
  Heading2,
  Heading3,
  Image,
  List,
  ListOrdered,
  Minus,
  Radical,
  ScissorsLineDashed,
  Sigma,
  SquareCode,
  Table,
  TextQuote,
  Type,
} from 'lucide-vue-next'
import PenLine from 'lucide-vue-next/dist/esm/icons/pen-line.js'
import SlashMenu from './SlashMenu.vue'
import { canDraw, startDrawing } from './ink.ts'
import { CALLOUT_META } from './callouts.ts'
import {
  insertAtomBlock,
  insertCallout,
  insertDivider,
  insertInlineMath,
  insertTable,
  turnCurrentInto,
} from './commands.ts'

export interface SlashItem {
  id: string
  label: string
  /** 快捷写法提示 */
  hint: string
  icon: Component
  /** 图标颜色（提示块用） */
  color?: string
  group: string
  keywords: string[]
  run: (editor: Editor, range: Range) => void
}

export interface SlashHooks {
  /** 选择图片文件并上传；没有上传功能时返回 false（菜单里不显示「图片」） */
  pickImage: () => boolean
  canUpload: () => boolean
  /** 新插入的公式：打开编辑框 */
  editMathAt: (pos: number) => void
}

function buildItems(hooks: SlashHooks): SlashItem[] {
  const callout = (kind: keyof typeof CALLOUT_META, py: string, initials: string, en: string[]): SlashItem => ({
    id: `callout-${kind}`,
    label: CALLOUT_META[kind].label,
    hint: `:::${kind}`,
    icon: CALLOUT_META[kind].icon,
    color: `var(--wr-${kind}-icon)`,
    group: '提示块',
    keywords: [CALLOUT_META[kind].label, py, initials, kind, ...en, '提示块', 'tishikuai', 'tsk', '高亮块', 'gaoliangkuai', 'glk', 'callout'],
    run: (editor, range) => insertCallout(editor, range, kind),
  })
  return [
    {
      id: 'paragraph',
      label: '正文',
      hint: '',
      icon: Type,
      group: '基础',
      keywords: ['正文', 'zhengwen', 'zw', '文本', 'wenben', 'text', 'paragraph', 'p'],
      run: (e, r) => turnCurrentInto(e, r, 'paragraph'),
    },
    {
      id: 'h1',
      label: '一级标题',
      hint: '#',
      icon: Heading1,
      group: '基础',
      keywords: ['一级标题', '标题', 'yijibiaoti', 'yjbt', 'biaoti', 'bt', 'heading', 'h1', 'title'],
      run: (e, r) => turnCurrentInto(e, r, 'h1'),
    },
    {
      id: 'h2',
      label: '二级标题',
      hint: '##',
      icon: Heading2,
      group: '基础',
      keywords: ['二级标题', '标题', 'erjibiaoti', 'ejbt', 'biaoti', 'bt', 'heading', 'h2'],
      run: (e, r) => turnCurrentInto(e, r, 'h2'),
    },
    {
      id: 'h3',
      label: '三级标题',
      hint: '###',
      icon: Heading3,
      group: '基础',
      keywords: ['三级标题', '标题', 'sanjibiaoti', 'sjbt', 'biaoti', 'bt', 'heading', 'h3'],
      run: (e, r) => turnCurrentInto(e, r, 'h3'),
    },
    {
      id: 'bulletList',
      label: '无序列表',
      hint: '-',
      icon: List,
      group: '基础',
      keywords: ['无序列表', '列表', 'wuxuliebiao', 'wxlb', 'liebiao', 'lb', 'list', 'bullet', 'ul'],
      run: (e, r) => turnCurrentInto(e, r, 'bulletList'),
    },
    {
      id: 'orderedList',
      label: '有序列表',
      hint: '1.',
      icon: ListOrdered,
      group: '基础',
      keywords: ['有序列表', '列表', 'youxuliebiao', 'yxlb', 'liebiao', 'lb', 'list', 'ordered', 'number', 'ol'],
      run: (e, r) => turnCurrentInto(e, r, 'orderedList'),
    },
    {
      id: 'blockquote',
      label: '引用',
      hint: '>',
      icon: TextQuote,
      group: '基础',
      keywords: ['引用', 'yinyong', 'yy', 'quote', 'blockquote'],
      run: (e, r) => turnCurrentInto(e, r, 'blockquote'),
    },
    {
      id: 'codeBlock',
      label: '代码块',
      hint: '```',
      icon: SquareCode,
      group: '基础',
      keywords: ['代码块', '代码', 'daimakuai', 'dmk', 'daima', 'dm', 'code', 'codeblock'],
      run: (e, r) => turnCurrentInto(e, r, 'codeBlock'),
    },
    {
      id: 'divider',
      label: '分割线',
      hint: '---',
      icon: Minus,
      group: '基础',
      keywords: ['分割线', '分隔线', 'fengexian', 'fgx', 'divider', 'hr', 'line', 'separator'],
      run: (e, r) => insertDivider(e, r),
    },
    callout('tip', 'tishi', 'ts', ['hint']),
    callout('warning', 'jinggao', 'jg', ['warn', 'caution']),
    callout('danger', 'weixian', 'wx', ['error', 'alert']),
    callout('info', 'xinxi', 'xx', ['note']),
    callout('details', 'zhedie', 'zd', ['fold', 'collapse', 'zhediekuai', 'zdk']),
    {
      id: 'table',
      label: '表格',
      hint: '3×3',
      icon: Table,
      group: '插入',
      keywords: ['表格', 'biaoge', 'bg', 'table'],
      run: (e, r) => insertTable(e, r),
    },
    {
      id: 'image',
      label: '图片',
      hint: '![]()',
      icon: Image,
      group: '插入',
      keywords: ['图片', 'tupian', 'tp', '照片', 'zhaopian', 'image', 'img', 'picture', 'photo'],
      run: (e, r) => {
        e.chain().focus().deleteRange(r).run()
        hooks.pickImage()
      },
    },
    {
      // 全屏画一页手写，画完像图片一样插进来（见 ink.ts）
      id: 'ink',
      label: '手写',
      hint: '',
      icon: PenLine,
      group: '插入',
      keywords: [
        '手写',
        'shouxie',
        'sx',
        '手绘',
        'shouhui',
        'sh',
        '画图',
        'huatu',
        'ht',
        '画',
        'hua',
        '涂鸦',
        'tuya',
        'draw',
        'drawing',
        'ink',
        'pencil',
        'pen',
        'handwriting',
        'sketch',
      ],
      run: (e, r) => startDrawing(e, r),
    },
    {
      id: 'mathBlock',
      label: '公式',
      hint: '$$',
      icon: Sigma,
      group: '插入',
      keywords: ['公式', '独立公式', 'gongshi', 'gs', 'math', 'formula', 'equation', 'latex', 'katex'],
      run: (e, r) => {
        const pos = insertAtomBlock(e, r, 'mathBlock', { latex: '' })
        if (pos !== null) hooks.editMathAt(pos)
      },
    },
    {
      id: 'mathInline',
      label: '行内公式',
      hint: '$',
      icon: Radical,
      group: '插入',
      keywords: ['行内公式', '公式', 'hangneigongshi', 'hngs', 'gongshi', 'gs', 'inline', 'math', 'latex'],
      run: (e, r) => {
        const pos = insertInlineMath(e, r)
        if (pos !== null) hooks.editMathAt(pos)
      },
    },
    {
      id: 'more',
      label: '摘要分隔',
      hint: '<!-- more -->',
      icon: ScissorsLineDashed,
      group: '插入',
      keywords: ['摘要分隔', '摘要', 'zhaiyaofenge', 'zyfg', 'zhaiyao', 'zy', 'fenge', 'more', 'excerpt', 'summary'],
      run: (e, r) => {
        insertAtomBlock(e, r, 'moreMarker')
      },
    },
  ]
}

/** 按输入过滤：完全一样的排最前，开头一样的其次，包含的最后；同一档里保持原来的顺序 */
export function filterItems(items: SlashItem[], query: string): SlashItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return items
  const scored: { item: SlashItem; score: number }[] = []
  for (const item of items) {
    let score = -1
    for (const k of item.keywords) {
      const kw = k.toLowerCase()
      if (kw === q) score = Math.max(score, 3)
      else if (kw.startsWith(q)) score = Math.max(score, 2)
      else if (kw.includes(q)) score = Math.max(score, 1)
    }
    if (score >= 0) scored.push({ item, score })
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.item)
}

/** 只在段落、标题的开头弹出；代码块、表格里不弹 */
function allowAt({ state, range }: { state: Editor['state']; range: Range }) {
  const $from = state.doc.resolve(range.from)
  if ($from.parentOffset !== 0) return false
  const parent = $from.parent
  if (parent.type.name !== 'paragraph' && parent.type.name !== 'heading') return false
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (name === 'table' || name === 'tableCell' || name === 'tableHeader') return false
  }
  return true
}

export function createSlashExtension(hooks: SlashHooks, container: () => HTMLElement | null) {
  const allItems = buildItems(hooks)
  // 「手写」和「图片」一样要能插图，还要在写作台的编辑页里（有地方存待上传的手写页）
  const visibleItems = () =>
    allItems.filter((i) => (i.id !== 'image' && i.id !== 'ink') || (hooks.canUpload() && (i.id !== 'ink' || canDraw())))

  const render = () => {
    let renderer: VueRenderer | null = null
    let unmount: (() => void) | null = null
    const toProps = (p: SuggestionProps<SlashItem, SlashItem>) => ({
      items: p.items,
      query: p.query,
      loading: p.loading,
      command: (item: SlashItem) => p.command(item),
    })
    return {
      onStart(p: SuggestionProps<SlashItem, SlashItem>) {
        renderer = new VueRenderer(SlashMenu, { props: toProps(p), editor: p.editor })
        const el = renderer.element as HTMLElement | null
        if (el) unmount = p.mount(el)
      },
      onUpdate(p: SuggestionProps<SlashItem, SlashItem>) {
        renderer?.updateProps(toProps(p))
      },
      onKeyDown({ event }: SuggestionKeyDownProps) {
        if (event.key === 'Escape') return true
        return renderer?.ref?.onKeyDown?.(event) ?? false
      },
      onExit() {
        unmount?.()
        renderer?.destroy()
        renderer = null
        unmount = null
      },
    }
  }

  const makePlugin = (editor: Editor, char: string, key: string) =>
    Suggestion<SlashItem, SlashItem>({
      editor,
      char,
      pluginKey: new PluginKey(key),
      allowedPrefixes: null,
      allowSpaces: false,
      startOfLine: false,
      decorationClass: 'wr-slash-query',
      items: ({ query }) => filterItems(visibleItems(), query),
      command: ({ editor: ed, range, props: item }) => item.run(ed, range),
      allow: allowAt,
      placement: 'bottom-start',
      offset: { mainAxis: 6 },
      container: container() ?? undefined,
      floatingUi: {
        strategy: 'fixed',
        middleware: [
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableHeight, availableWidth, elements }) {
              elements.floating.style.maxHeight = `${Math.max(140, Math.min(380, availableHeight))}px`
              elements.floating.style.maxWidth = `${Math.max(200, availableWidth)}px`
            },
          }),
        ],
      },
      render,
    })

  return Extension.create({
    name: 'wrSlash',
    addProseMirrorPlugins() {
      return [makePlugin(this.editor, '/', 'wrSlash'), makePlugin(this.editor, '、', 'wrSlashCn')]
    },
  })
}
