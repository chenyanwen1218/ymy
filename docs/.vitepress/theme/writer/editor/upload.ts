/*
 * 插图：粘贴、拖进来、从菜单选的图片交给父组件的 upload-image 处理。
 * 上传完成前先放一个占位（本地预览，半透明加转圈），完成后换成真正的地址；失败就删掉占位并提示。
 * 占位的地址只在浏览器里有效，写 Markdown 时跳过（见 md/serialize.ts 的 isSkippable）。
 */
import { Extension, type Editor } from '@tiptap/core'
import { Fragment, Slice, type Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state'
import { dropPoint } from '@tiptap/pm/transform'

export type UploadFn = (file: File) => Promise<{ src: string }>

export interface Uploader {
  /** 在 pos 处（不给就是光标处）插入这些图片并开始上传 */
  insertFiles(files: File[], pos?: number): void
  extension: Extension
  destroy(): void
}

let seq = 0

export function isImageFile(file: File) {
  return /^image\//.test(file.type) || /\.(png|jpe?g|gif|webp|avif|svg|bmp)$/i.test(file.name)
}

export function createUploader(opts: {
  getEditor: () => Editor | null
  upload: () => UploadFn | undefined
  notify: (message: string, kind?: 'error' | 'info') => void
}): Uploader {
  /** 已经传完的：uploadId → 文章里写的地址。撤销、重做会把占位带回来，这时直接换成结果 */
  const done = new Map<string, string>()
  const failed = new Set<string>()
  const previews = new Map<string, string>()
  const key = new PluginKey('wrUploads')

  /** 把文档里传完的占位换成真正的地址，失败的删掉 */
  function settle(state: EditorState): Transaction | null {
    let tr: Transaction | null = null
    const targets: { pos: number; node: PMNode }[] = []
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'image' && node.attrs.uploadId) {
        const id = node.attrs.uploadId as string
        if (done.has(id) || failed.has(id)) targets.push({ pos, node })
      }
      return !node.isAtom
    })
    // 从后往前改，前面的位置不受影响
    for (const { pos, node } of targets.reverse()) {
      tr = tr ?? state.tr
      const id = node.attrs.uploadId as string
      if (done.has(id)) tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: done.get(id), uploadId: null })
      else tr.delete(pos, pos + node.nodeSize)
    }
    if (tr) tr.setMeta('addToHistory', false)
    return tr
  }

  const extension = Extension.create({
    name: 'wrUploads',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key,
          appendTransaction: (trs, _old, state) => (trs.some((t) => t.docChanged) ? settle(state) : null),
        }),
      ]
    },
  })

  function finish(id: string) {
    const editor = opts.getEditor()
    if (!editor || editor.isDestroyed) return
    const tr = settle(editor.state)
    if (tr) editor.view.dispatch(tr)
  }

  function insertFiles(files: File[], pos?: number) {
    const editor = opts.getEditor()
    const upload = opts.upload()
    if (!editor) return
    const images = files.filter(isImageFile)
    if (!images.length) return
    if (!upload) {
      opts.notify('这里不能插入图片', 'error')
      return
    }
    const { schema } = editor.state
    const nodes = images.map((file) => {
      const id = `up${Date.now().toString(36)}${(seq++).toString(36)}`
      const preview = URL.createObjectURL(file)
      previews.set(id, preview)
      return { file, id, node: schema.nodes.image.create({ src: preview, alt: '', uploadId: id }) }
    })

    let tr = editor.state.tr
    if (pos === undefined) {
      const { $from } = tr.selection
      // 在空段落里：换掉这个段落；否则插在光标处（段落会被分开）
      if ($from.parent.type.name === 'paragraph' && $from.parent.content.size === 0 && $from.depth >= 1) {
        tr = tr.replaceWith($from.before(), $from.after(), nodes.map((n) => n.node))
      } else {
        tr = tr.replaceSelectionWith(nodes[0].node, false)
        let at = tr.selection.to
        for (const n of nodes.slice(1)) {
          const point = dropPoint(tr.doc, at, new Slice(Fragment.from(n.node), 0, 0)) ?? at
          tr = tr.insert(point, n.node)
          at = point + n.node.nodeSize
        }
      }
    } else {
      let at = pos
      for (const n of nodes) {
        const point = dropPoint(tr.doc, at, new Slice(Fragment.from(n.node), 0, 0)) ?? at
        tr = tr.insert(point, n.node)
        at = point + n.node.nodeSize
      }
    }
    editor.view.dispatch(tr.scrollIntoView())
    editor.view.focus()

    for (const n of nodes) {
      Promise.resolve()
        .then(() => upload(n.file))
        .then(
          (result) => {
            if (!result || typeof result.src !== 'string' || !result.src) throw new Error('没有拿到图片地址')
            done.set(n.id, result.src)
            finish(n.id)
          },
          (err) => {
            failed.add(n.id)
            finish(n.id)
            const reason = err instanceof Error && err.message ? `：${err.message}` : ''
            opts.notify(`图片「${n.file.name || '粘贴的图片'}」上传失败${reason}`, 'error')
          },
        )
        .finally(() => {
          // 占位换掉以后过一会儿再释放本地预览，免得新地址还没加载出来时闪一下
          const preview = previews.get(n.id)
          if (preview) setTimeout(() => URL.revokeObjectURL(preview), 30_000)
          previews.delete(n.id)
        })
    }
  }

  return {
    insertFiles,
    extension,
    destroy() {
      for (const url of previews.values()) URL.revokeObjectURL(url)
      previews.clear()
    },
  }
}
