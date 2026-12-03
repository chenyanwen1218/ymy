/* 斜杠菜单和块手柄菜单共用的操作：把一个块转换成别的块、插入各种块 */
import type { Editor, Range } from '@tiptap/core'
import { Fragment, type Node as PMNode, type Schema } from '@tiptap/pm/model'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import type { CalloutKind } from './md/tokenizers.ts'

export type BlockTarget = 'paragraph' | 'h1' | 'h2' | 'h3' | 'bulletList' | 'orderedList' | 'blockquote' | 'codeBlock'

/** 块手柄菜单里能做「转换成」的块 */
export const CONVERTIBLE = new Set(['paragraph', 'heading', 'bulletList', 'orderedList', 'blockquote', 'codeBlock'])

/** 一个块里所有的文字块（段落、标题……），代码块按行拆开 */
function textblocksOf(node: PMNode, schema: Schema): PMNode[] {
  if (node.type.name === 'codeBlock') {
    return node.textContent.split('\n').map((line) => schema.nodes.paragraph.create(null, line ? schema.text(line) : null))
  }
  if (node.isTextblock) return [node]
  const out: PMNode[] = []
  node.descendants((child) => {
    if (child.type.name === 'codeBlock') {
      out.push(...textblocksOf(child, schema))
      return false
    }
    if (child.isTextblock) {
      out.push(child)
      return false
    }
    return true
  })
  return out.length ? out : [schema.nodes.paragraph.create()]
}

function plainTextOf(node: PMNode): string {
  if (node.type.name === 'codeBlock') return node.textContent
  return textblocksOf(node, node.type.schema)
    .map((b) => b.textContent)
    .join('\n')
}

/** 段落里能放的内容（标题、段落之间换来换去时保留加粗这些格式） */
function inlineOf(block: PMNode): Fragment {
  return block.type.name === 'codeBlock' ? (block.textContent ? Fragment.from(block.type.schema.text(block.textContent)) : Fragment.empty) : block.content
}

/** 把 pos 处的块换成 target 类型 */
export function convertBlock(editor: Editor, pos: number, target: BlockTarget): boolean {
  const { state } = editor
  const node = state.doc.nodeAt(pos)
  if (!node) return false
  const schema = state.schema
  const { nodes } = schema
  let replacement: PMNode[]
  const blocks = textblocksOf(node, schema)
  switch (target) {
    case 'paragraph':
      replacement = blocks.map((b) => nodes.paragraph.create(null, inlineOf(b)))
      break
    case 'h1':
    case 'h2':
    case 'h3': {
      const level = Number(target[1])
      replacement = blocks.map((b) => nodes.heading.create({ level }, inlineOf(b)))
      break
    }
    case 'bulletList':
    case 'orderedList': {
      const other = target === 'bulletList' ? 'orderedList' : 'bulletList'
      if (node.type.name === target) return true
      if (node.type.name === other) {
        // 有序、无序互换：保留里面的结构（嵌套的列表、段落）
        replacement = [nodes[target].create(null, node.content)]
        break
      }
      replacement = [
        nodes[target].create(
          null,
          blocks.map((b) => nodes.listItem.create(null, nodes.paragraph.create(null, inlineOf(b)))),
        ),
      ]
      break
    }
    case 'blockquote':
      if (node.type.name === 'blockquote') return true
      replacement = [
        nodes.blockquote.create(
          null,
          node.type.name === 'bulletList' || node.type.name === 'orderedList'
            ? node
            : blocks.map((b) => nodes.paragraph.create(null, inlineOf(b))),
        ),
      ]
      break
    case 'codeBlock': {
      if (node.type.name === 'codeBlock') return true
      const text = plainTextOf(node)
      replacement = [nodes.codeBlock.create({ language: null }, text ? schema.text(text) : null)]
      break
    }
    default:
      return false
  }
  const tr = state.tr.replaceWith(pos, pos + node.nodeSize, replacement)
  const end = pos + replacement.reduce((n, b) => n + b.nodeSize, 0)
  tr.setSelection(TextSelection.near(tr.doc.resolve(end - 1), -1)).scrollIntoView()
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

/** 光标所在的那个块（斜杠菜单用）：先删掉「/查询」，再转换 */
export function turnCurrentInto(editor: Editor, range: Range, target: BlockTarget) {
  const chain = editor.chain().focus().deleteRange(range)
  const tryRun = (fn: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>) => {
    // 列表项的第一段不能直接变成标题之类（编辑器的规定），这时先把它移出列表
    if (!fn(editor.chain()).run()) fn(editor.chain().clearNodes()).run()
  }
  chain.run()
  switch (target) {
    case 'paragraph':
      tryRun((c) => c.setParagraph())
      break
    case 'h1':
    case 'h2':
    case 'h3':
      tryRun((c) => c.setHeading({ level: Number(target[1]) as 1 | 2 | 3 }))
      break
    case 'bulletList':
      if (!editor.isActive('bulletList')) tryRun((c) => c.toggleBulletList())
      break
    case 'orderedList':
      if (!editor.isActive('orderedList')) tryRun((c) => c.toggleOrderedList())
      break
    case 'blockquote':
      tryRun((c) => c.wrapIn('blockquote'))
      break
    case 'codeBlock':
      tryRun((c) => c.setCodeBlock())
      break
  }
}

export function insertCallout(editor: Editor, range: Range | null, kind: CalloutKind) {
  const chain = editor.chain().focus()
  if (range) chain.deleteRange(range)
  if (!chain.wrapIn('callout', { kind, title: '' }).run()) {
    editor
      .chain()
      .focus()
      .insertContent({ type: 'callout', attrs: { kind, title: '' }, content: [{ type: 'paragraph' }] })
      .run()
  }
}

export function insertTable(editor: Editor, range: Range | null) {
  const chain = editor.chain().focus()
  if (range) chain.deleteRange(range)
  chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
}

export function insertDivider(editor: Editor, range: Range | null) {
  const chain = editor.chain().focus()
  if (range) chain.deleteRange(range)
  chain.setHorizontalRule().run()
}

/** 插入一个原子块（公式、摘要分隔），插入后选中它 */
export function insertAtomBlock(editor: Editor, range: Range | null, type: string, attrs: Record<string, any> = {}): number | null {
  if (range) editor.chain().focus().deleteRange(range).run()
  const { state } = editor
  const node = state.schema.nodes[type].create(attrs)
  const { $from } = state.selection
  let tr = state.tr
  // 在空段落里插入：替换掉这个段落；否则插在当前块后面
  let pos: number
  if ($from.parent.isTextblock && $from.parent.content.size === 0 && $from.depth >= 1) {
    pos = $from.before()
    tr = tr.replaceWith(pos, $from.after(), node)
  } else {
    pos = $from.depth >= 1 ? $from.after(1) : $from.pos
    tr = tr.insert(pos, node)
  }
  const after = pos + node.nodeSize
  if (after >= tr.doc.content.size || !tr.doc.resolve(after).nodeAfter) {
    tr = tr.insert(after, state.schema.nodes.paragraph.create())
  }
  tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView()
  editor.view.dispatch(tr)
  editor.view.focus()
  return pos
}

/** 插入行内公式，插入后选中它 */
export function insertInlineMath(editor: Editor, range: Range | null): number | null {
  if (range) editor.chain().focus().deleteRange(range).run()
  const { state } = editor
  if (!state.selection.$from.parent.inlineContent) return null
  const pos = state.selection.from
  const tr = state.tr.replaceSelectionWith(state.schema.nodes.mathInline.create({ latex: '' }), false)
  tr.setSelection(NodeSelection.create(tr.doc, pos))
  editor.view.dispatch(tr)
  editor.view.focus()
  return pos
}

/** 块手柄菜单：上移、下移 */
export function moveBlock(editor: Editor, pos: number, dir: -1 | 1): boolean {
  const { state } = editor
  const $pos = state.doc.resolve(pos)
  const node = state.doc.nodeAt(pos)
  if (!node) return false
  const index = $pos.index()
  const parent = $pos.parent
  if (dir === -1 && index === 0) return false
  if (dir === 1 && index >= parent.childCount - 1) return false
  const other = parent.child(index + dir)
  let tr = state.tr
  let newPos: number
  if (dir === -1) {
    const otherPos = pos - other.nodeSize
    tr = tr.delete(pos, pos + node.nodeSize).insert(otherPos, node)
    newPos = otherPos
  } else {
    tr = tr.delete(pos, pos + node.nodeSize)
    newPos = pos + other.nodeSize
    tr = tr.insert(newPos, node)
  }
  tr.setSelection(node.isTextblock || !node.isAtom ? TextSelection.near(tr.doc.resolve(newPos + 1)) : NodeSelection.create(tr.doc, newPos))
  tr.scrollIntoView()
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

export function deleteBlock(editor: Editor, pos: number) {
  const node = editor.state.doc.nodeAt(pos)
  if (!node) return
  const tr = editor.state.tr.delete(pos, pos + node.nodeSize)
  if (tr.doc.childCount === 0) tr.insert(0, editor.state.schema.nodes.paragraph.create())
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)), -1))
  editor.view.dispatch(tr)
  editor.view.focus()
}

/** 在 pos 处的块后面插一个空段落，并打出「/」弹出斜杠菜单 */
export function openSlashAfter(editor: Editor, pos: number) {
  const node = editor.state.doc.nodeAt(pos)
  if (!node) return
  let tr = editor.state.tr
  let at: number
  if (node.type.name === 'paragraph' && node.content.size === 0) {
    at = pos + 1
  } else {
    const end = pos + node.nodeSize
    tr = tr.insert(end, editor.state.schema.nodes.paragraph.create())
    at = end + 1
  }
  tr = tr.setSelection(TextSelection.create(tr.doc, at)).insertText('/').scrollIntoView()
  editor.view.dispatch(tr)
  editor.view.focus()
}
