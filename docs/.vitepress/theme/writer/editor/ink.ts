/*
 * 正文里的手写页：斜杠菜单的「手写」新建一页，手写页图片上的「编辑手写」接着改。
 * 这里把全屏的手写（components/InkSession.vue）挂到编辑器上，画完把图片插进正文，或者换掉原来那张的地址（说明不变）。
 * 文章里写 ![手写](/ink/drawings/<名字>.<扩展名>)；文件怎么存、怎么发布见 lib/drawings.ts。
 */
import type { Editor, Range } from '@tiptap/core'
import { VueRenderer } from '@tiptap/vue-3'
import { NodeSelection, TextSelection, type Transaction } from '@tiptap/pm/state'
import type { PendingImage } from '../types'
import { parseDrawingSrc } from '../lib/drawings'
import { currentPendingImages } from '../composables/usePendingImages'
import { WR_CONTEXT, type WriterEditorContext } from './context.ts'
import { insertAtomBlock } from './commands.ts'

export { parseDrawingSrc }

/** 能不能画手写：在写作台的编辑页里才行（要有地方存待上传的图片） */
export function canDraw(): boolean {
  return !!currentPendingImages()
}

/** 同一时间只开一个 */
let busy = false

/** 编辑器的提示（BlockEditor 提供的 WR_CONTEXT；tiptap 把组件树的 provides 放在 editor.appContext 上） */
function notify(editor: Editor, message: string) {
  const provides = (editor as unknown as { appContext?: { provides?: Record<symbol, unknown> } }).appContext?.provides
  const ctx = provides?.[WR_CONTEXT as symbol] as WriterEditorContext | undefined
  if (ctx) ctx.notify(message, 'error')
  else console.error('[writer]', message)
}

/** 记住文档里的一个位置，文档改动时跟着挪 */
function track(editor: Editor, pos: number) {
  let at = pos
  const onTr = ({ transaction }: { transaction: Transaction }) => {
    at = transaction.mapping.map(at)
  }
  editor.on('transaction', onTr)
  return () => {
    editor.off('transaction', onTr)
    return at
  }
}

/** 挂上全屏的手写，等它画完：返回画好的手写页（已经存进待上传的图片），没画或者取消了返回 null */
async function openSession(editor: Editor, props: { mode: 'new' } | { mode: 'edit'; src: string }): Promise<PendingImage | null> {
  const { default: InkSession } = await import('../components/InkSession.vue')
  return new Promise((resolve) => {
    let renderer: VueRenderer | null = null
    const done = (img: PendingImage | null) => {
      renderer?.destroy()
      renderer = null
      resolve(img)
    }
    // 编辑器的 appContext 带着组件树的 provides：InkSession 里能用 useSession() 和编辑器的提示
    renderer = new VueRenderer(InkSession, { editor, props: { ...props, onDone: done } })
    // 放在编辑器里面（.wr-app 下面），选形状的弹窗才有写作台的样式；手写编辑器自己会放到 body 下面
    const root = (editor.view.dom.closest('.wr-editor') as HTMLElement | null) ?? document.body
    if (renderer.element) root.appendChild(renderer.element)
  })
}

/** 斜杠菜单「手写」：删掉「/手写」，画完把手写页插在这里 */
export function startDrawing(editor: Editor, range: Range) {
  if (busy) return
  editor.chain().focus().deleteRange(range).run()
  const stop = track(editor, editor.state.selection.from)
  busy = true
  openSession(editor, { mode: 'new' })
    .then((img) => {
      const pos = stop()
      if (editor.isDestroyed) return
      const doc = editor.state.doc
      const at = Math.max(0, Math.min(pos, doc.content.size))
      editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(doc.resolve(at))))
      if (img) insertAtomBlock(editor, null, 'image', { src: img.src, alt: '手写' })
      else editor.view.focus()
    })
    .catch((err) => {
      stop()
      notify(editor, `手写打不开：${(err as Error)?.message || '加载失败，请检查网络后再试'}`)
    })
    .finally(() => (busy = false))
}

/** 手写页上的「编辑手写」：画完换成新的地址（每次画完都是新名字），图片说明不变 */
export function editDrawing(editor: Editor, src: string, getPos: () => number | undefined) {
  if (busy || !parseDrawingSrc(src)) return
  const start = getPos()
  const stop = typeof start === 'number' ? track(editor, start) : () => undefined
  busy = true
  openSession(editor, { mode: 'edit', src })
    .then((img) => {
      const pos = stop()
      if (editor.isDestroyed) return
      // 没改（或者取消了）：焦点回到正文
      if (!img) return editor.commands.focus()
      if (!replaceSrc(editor, src, img.src, pos)) notify(editor, '原来那张手写页在正文里找不到了，新画的没有放进去。')
    })
    .catch((err) => {
      stop()
      notify(editor, `手写打不开：${(err as Error)?.message || '加载失败，请检查网络后再试'}`)
    })
    .finally(() => (busy = false))
}

/** 把 pos 处（不对就找第一张地址是 from 的）图片的地址换成 to，选中它 */
function replaceSrc(editor: Editor, from: string, to: string, pos?: number): boolean {
  const { doc } = editor.state
  let target: number | null = null
  const here = typeof pos === 'number' && pos >= 0 && pos < doc.content.size ? doc.nodeAt(pos) : null
  if (here?.type.name === 'image' && here.attrs.src === from) target = pos!
  else {
    doc.descendants((node, p) => {
      if (target !== null) return false
      if (node.type.name === 'image' && node.attrs.src === from) target = p
      return !node.isAtom
    })
  }
  if (target === null) return false
  const node = doc.nodeAt(target)!
  const tr = editor.state.tr.setNodeMarkup(target, undefined, { ...node.attrs, src: to })
  tr.setSelection(NodeSelection.create(tr.doc, target))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}
