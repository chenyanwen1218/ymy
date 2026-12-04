<script setup lang="ts">
/*
 * 飞书文档风格的正文编辑器。v-model 是正文 Markdown（不含 front matter）。
 * 读写 Markdown 见 md/，节点和写法见 extensions.ts。没改动的块保存时原样写回。
 *
 * 用法：
 *   <BlockEditor v-model="body" :post-path="path" :resolve-image="fn" :upload-image="fn" @ready="onReady" />
 *   ready 事件给 { focus(), getMarkdown() }：getMarkdown 立刻返回当前正文（不等 300ms 节流）。
 */
import { nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { Editor, EditorContent, VueNodeViewRenderer } from '@tiptap/vue-3'
import { Extension } from '@tiptap/core'
import { EditorState, Selection } from '@tiptap/pm/state'
import { Slice } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import { createExtensions } from './extensions.ts'
import { getMarkdownIO, type SourceInfo } from './md/io.ts'
import { createSlashExtension } from './slash.ts'
import { createUploader, isImageFile, type Uploader } from './upload.ts'
import { WR_CONTEXT, type MathEditRequest, type WriterEditorContext } from './context.ts'
import CalloutView from './views/CalloutView.vue'
import CodeBlockView from './views/CodeBlockView.vue'
import MathView from './views/MathView.vue'
import ImageView from './views/ImageView.vue'
import InlineImageView from './views/InlineImageView.vue'
import SelectionToolbar from './SelectionToolbar.vue'
import TableToolbar from './TableToolbar.vue'
import BlockHandle from './BlockHandle.vue'
import MathPopover from './MathPopover.vue'
import { installWriterStyles } from '../styles'

// 编辑器的样式在 styles/editor.css，打开写作台时才写进页面
installWriterStyles()

const props = withDefaults(
  defineProps<{
    /** 正文 Markdown，不含 front matter */
    modelValue: string
    /** 这篇文章在仓库里的路径，例如 docs/posts/hello-world.md */
    postPath?: string
    /** 文章里写的图片地址 → 浏览器能显示的地址；不传就原样用 */
    resolveImage?: (src: string) => string
    /** 处理粘贴、拖进来、从菜单插入的图片，返回写进文章的地址；不传就不允许插图 */
    uploadImage?: (file: File) => Promise<{ src: string }>
    placeholder?: string
  }>(),
  { postPath: '', resolveImage: undefined, uploadImage: undefined, placeholder: '输入「/」插入内容' },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'ready', api: { focus(): void; getMarkdown(): string }): void
}>()

const rootEl = ref<HTMLElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const toolbar = ref<InstanceType<typeof SelectionToolbar> | null>(null)
const editor = shallowRef<Editor | null>(null)
const touch = ref(false)
const mathReq = shallowRef<MathEditRequest | null>(null)

const io = getMarkdownIO()
/** 读入时记下的原文，没改动的块保存时直接用 */
let source: SourceInfo | null = null
/** 和编辑器里内容对应的 Markdown（最后一次读入或发出去的） */
let current = ''
let timer: ReturnType<typeof setTimeout> | null = null
let uploader: Uploader | null = null

/* ---------- 提示 ---------- */

const toasts = ref<{ id: number; text: string; kind: 'error' | 'info' }[]>([])
let toastSeq = 0
function notify(text: string, kind: 'error' | 'info' = 'error') {
  const id = ++toastSeq
  toasts.value = [...toasts.value.slice(-2), { id, text, kind }]
  setTimeout(() => (toasts.value = toasts.value.filter((t) => t.id !== id)), kind === 'error' ? 5000 : 2200)
}

const context: WriterEditorContext = {
  resolveImage: (src) => (props.resolveImage ? props.resolveImage(src) : src),
  canUpload: () => !!props.uploadImage,
  notify,
  editMath: (req) => (mathReq.value = req),
  root: () => rootEl.value,
}
provide(WR_CONTEXT, context)

/* ---------- 读入、发出 Markdown ---------- */

function load(markdown: string) {
  const e = editor.value
  if (!e) return
  const parsed = io.parse(markdown ?? '', e.schema)
  source = parsed.source
  let doc = parsed.doc
  // 最后一块不是段落时补一个空段落（方便在文末接着写；写 Markdown 时空段落会跳过）
  if (doc.lastChild?.type.name !== 'paragraph') doc = doc.copy(doc.content.addToEnd(e.schema.nodes.paragraph.create()))
  // 换一个全新的状态：撤销记录也清空，免得撤销到上一篇文章
  e.view.updateState(EditorState.create({ schema: e.schema, doc, plugins: e.state.plugins, selection: Selection.atStart(doc) }))
  io.bind(e.state.doc, source)
  current = markdown ?? ''
  mathReq.value = null
  // 让工具栏、占位文字这些跟着更新
  e.view.dispatch(e.state.tr.setMeta('addToHistory', false))
}

function flush() {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  const e = editor.value
  if (!e || e.isDestroyed) return
  const markdown = io.serialize(e.state.doc, source)
  if (markdown !== current) {
    current = markdown
    emit('update:modelValue', markdown)
  }
}

function schedule() {
  if (!timer) timer = setTimeout(flush, 300)
}

watch(
  () => props.modelValue,
  (value) => {
    if (!editor.value || value === current) return
    // 外面换了内容（比如切换到另一篇文章）：还没发出去的改动属于原来的内容，不能再发
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    load(value ?? '')
  },
)

/* ---------- 粘贴、拖放 ---------- */

function htmlHasText(html: string) {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return !!doc.body.textContent?.trim()
  } catch {
    return true
  }
}

/** 粘贴的纯文字像不像 Markdown */
function looksLikeMarkdown(text: string) {
  return (
    /^(?: {0,3})(?:#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>|```|~~~|\||:::|\$\$|!\[)/m.test(text) ||
    /\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\n]+\)|~~[^~\n]+~~/.test(text)
  )
}

/**
 * 粘贴事件里拿到的图片是空的（0 字节）时，再直接从剪贴板读一次。
 * 截图工具刚截完图、或者剪贴板被别的程序占着时，粘贴事件里的图片可能是空的，过一会儿再读就有了。
 * 浏览器不支持、或者用户没允许读剪贴板时，就用原来那张（之后会提示「剪贴板里的图片是空的」）。
 */
async function refetchEmpty(files: File[]): Promise<File[]> {
  if (!files.some((f) => f.size === 0)) return files
  const read = navigator.clipboard?.read?.bind(navigator.clipboard)
  if (!read) return files
  for (const wait of [0, 300, 800]) {
    if (wait) await new Promise((r) => setTimeout(r, wait))
    try {
      const fresh: File[] = []
      for (const item of await read()) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (!type) continue
        const blob = await item.getType(type)
        if (blob.size) fresh.push(new File([blob], `image.${type.split('/')[1]?.split('+')[0] || 'png'}`, { type }))
      }
      if (fresh.length) return fresh
    } catch {
      return files
    }
  }
  return files
}

function handlePaste(view: EditorView, event: ClipboardEvent): boolean {
  const data = event.clipboardData
  if (!data) return false
  const files = Array.from(data.files ?? []).filter(isImageFile)
  const html = data.getData('text/html')
  if (files.length && (!html || !htmlHasText(html))) {
    event.preventDefault()
    if (files.some((f) => f.size === 0)) refetchEmpty(files).then((list) => uploader?.insertFiles(list))
    else uploader?.insertFiles(files)
    return true
  }
  if (view.state.selection.$from.parent.type.spec.code) return false
  const text = data.getData('text/plain')
  let fromCodeEditor = false
  const vscode = data.getData('vscode-editor-data')
  if (vscode) {
    try {
      const mode = JSON.parse(vscode)?.mode
      // 从 VS Code 复制的代码交给代码块自己处理（会变成代码块），复制的 Markdown 在这里转换
      if (mode && mode !== 'markdown') return false
      fromCodeEditor = true
    } catch {
      return false
    }
  }
  if ((!html || fromCodeEditor) && text && looksLikeMarkdown(text)) {
    const { doc } = io.parse(text, view.state.schema)
    view.dispatch(view.state.tr.replaceSelection(Slice.maxOpen(doc.content)).scrollIntoView())
    return true
  }
  return false
}

function handleDrop(view: EditorView, event: DragEvent, _slice: Slice, moved: boolean): boolean {
  if (moved) return false
  const files = Array.from(event.dataTransfer?.files ?? [])
  const images = files.filter(isImageFile)
  if (!images.length) return false
  event.preventDefault()
  const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
  uploader?.insertFiles(images, at?.pos)
  return true
}

function pickImage(): boolean {
  if (!props.uploadImage) {
    notify('这里不能插入图片')
    return false
  }
  fileInput.value?.click()
  return true
}

function onPickFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length) uploader?.insertFiles(files)
}

/** 新插入的公式：打开编辑框 */
function editMathAt(pos: number) {
  nextTick(() => {
    const e = editor.value
    if (!e) return
    const node = e.state.doc.nodeAt(pos)
    const dom = e.view.nodeDOM(pos) as HTMLElement | null
    if (!node || !dom) return
    mathReq.value = { pos, latex: String(node.attrs.latex ?? ''), display: node.type.name === 'mathBlock', anchor: dom }
  })
}

/** 手机上没有悬停：点一下段落，把块手柄叫出来 */
function onPointerUp(ev: PointerEvent) {
  const e = editor.value
  if (ev.pointerType !== 'touch' || !e || !e.view.dom.contains(ev.target as Node)) return
  e.view.dom.dispatchEvent(new MouseEvent('mousemove', { clientX: ev.clientX, clientY: ev.clientY, bubbles: true }))
}

/* ---------- 创建和销毁 ---------- */

onMounted(async () => {
  touch.value = window.matchMedia('(hover: none)').matches
  uploader = createUploader({ getEditor: () => editor.value, upload: () => props.uploadImage, notify })
  const slash = createSlashExtension({ pickImage, canUpload: () => !!props.uploadImage, editMathAt }, () => rootEl.value)
  const keys = Extension.create({
    name: 'wrKeys',
    addKeyboardShortcuts() {
      return { 'Mod-k': () => toolbar.value?.openLink() ?? false }
    },
  })
  const e = new Editor({
    extensions: createExtensions({
      placeholder: () => props.placeholder,
      views: {
        callout: VueNodeViewRenderer(CalloutView),
        codeBlock: VueNodeViewRenderer(CodeBlockView),
        mathBlock: VueNodeViewRenderer(MathView),
        mathInline: VueNodeViewRenderer(MathView),
        image: VueNodeViewRenderer(ImageView),
        inlineImage: VueNodeViewRenderer(InlineImageView),
      },
      extra: [slash, uploader.extension, keys],
    }),
    content: '',
    editorProps: {
      attributes: { class: 'wr-prose', spellcheck: 'false', 'aria-label': '正文', 'aria-multiline': 'true' },
      handlePaste,
      handleDrop,
    },
    onUpdate: schedule,
    onBlur: flush,
  })
  editor.value = e
  // 等 <EditorContent> 挂好再放内容：在那之前节点视图（Vue 组件）还用不了，图片会按原地址先加载一次
  for (let i = 0; i < 10 && !e.contentComponent && !e.isDestroyed; i++) await nextTick()
  if (e.isDestroyed) return
  load(props.modelValue ?? '')
  rootEl.value?.addEventListener('pointerup', onPointerUp)
  emit('ready', {
    focus: () => editor.value?.commands.focus(),
    getMarkdown: () => {
      flush()
      return current
    },
  })
})

onBeforeUnmount(() => {
  // 卸载前把最后一次改动发出去
  flush()
  rootEl.value?.removeEventListener('pointerup', onPointerUp)
  editor.value?.destroy()
  editor.value = null
  uploader?.destroy()
})
</script>

<template>
  <div ref="rootEl" class="wr-editor" :class="{ 'is-touch': touch }">
    <EditorContent v-if="editor" :editor="editor" class="wr-editor-body" />
    <template v-if="editor">
      <SelectionToolbar ref="toolbar" :editor="editor" @notify="notify" />
      <TableToolbar :editor="editor" />
      <BlockHandle :editor="editor" :touch="touch" @notify="notify" />
      <MathPopover v-if="mathReq" :key="`${mathReq.pos}-${mathReq.display}`" :editor="editor" :req="mathReq" @close="mathReq = null" />
    </template>
    <input
      ref="fileInput"
      class="wr-file-input"
      type="file"
      accept="image/*"
      multiple
      tabindex="-1"
      aria-hidden="true"
      @change="onPickFiles"
    />
    <div class="wr-toasts" aria-live="polite">
      <div v-for="t in toasts" :key="t.id" class="wr-toast" :class="`is-${t.kind}`" role="status">{{ t.text }}</div>
    </div>
  </div>
</template>

