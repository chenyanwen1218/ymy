<script setup lang="ts">
/* 选中文字时的浮动工具栏，以及光标在链接里时的链接小卡片 */
import { computed, nextTick, ref } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import { AllSelection, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Bold, Check, ChevronDown, Code, ExternalLink, Italic, Link, Link2Off, Pencil, Strikethrough } from 'lucide-vue-next'

const props = defineProps<{ editor: Editor }>()
const emit = defineEmits<{ (e: 'notify', message: string): void }>()

const toolbarKey = new PluginKey('wrSelectionToolbar')
const cardKey = new PluginKey('wrLinkCard')
const toolbarEl = ref<HTMLElement | null>(null)
const cardEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const linkMode = ref(false)
const href = ref('')
const blockMenu = ref(false)
let openLinkWhenShown = false

/** 手机上系统的「复制、粘贴」菜单在选区上方，工具栏放到下面 */
const touch = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches
const toolbarOptions = {
  placement: touch ? ('bottom' as const) : ('top' as const),
  offset: 8,
  flip: { padding: 8 },
  shift: { padding: 8 },
  onShow: () => {
    if (openLinkWhenShown) {
      openLinkWhenShown = false
      startLink()
    }
  },
  onHide: () => {
    linkMode.value = false
    blockMenu.value = false
  },
}
const cardOptions = { placement: 'bottom-start' as const, offset: 6, flip: { padding: 8 }, shift: { padding: 8 } }

const inCode = (state: Editor['state']) => {
  const { $from, $to } = state.selection
  return !!($from.parent.type.spec.code || $to.parent.type.spec.code)
}

function shouldShowToolbar({ editor, view, state, from, to }: any) {
  if (!editor.isEditable) return false
  const sel = state.selection
  if (!(sel instanceof TextSelection || sel instanceof AllSelection) || sel.empty) return false
  if (!state.doc.textBetween(from, to).length) return false
  if (inCode(state)) return false
  return view.hasFocus() || !!toolbarEl.value?.contains(document.activeElement)
}

function shouldShowCard({ editor, view, state }: any) {
  if (!editor.isEditable) return false
  const sel = state.selection
  if (!(sel instanceof TextSelection) || !sel.empty || inCode(state)) return false
  if (!editor.isActive('link')) return false
  return view.hasFocus() || !!cardEl.value?.contains(document.activeElement)
}

/** 按钮按下时不让编辑器失去选区 */
function keepSelection(e: MouseEvent) {
  const target = e.target as HTMLElement
  if (target.closest('input')) return
  e.preventDefault()
}

const marks = [
  { name: 'bold', icon: Bold, title: '加粗（Ctrl+B）', run: () => props.editor.chain().focus().toggleBold().run() },
  { name: 'italic', icon: Italic, title: '斜体（Ctrl+I）', run: () => props.editor.chain().focus().toggleItalic().run() },
  { name: 'strike', icon: Strikethrough, title: '删除线（Ctrl+Shift+S）', run: () => props.editor.chain().focus().toggleStrike().run() },
  { name: 'code', icon: Code, title: '行内代码（Ctrl+E）', run: () => props.editor.chain().focus().toggleCode().run() },
]

const blockTypes = [
  { id: 'p', label: '正文', run: () => props.editor.chain().focus().setParagraph().run() },
  { id: 'h1', label: '一级标题', run: () => props.editor.chain().focus().setHeading({ level: 1 }).run() },
  { id: 'h2', label: '二级标题', run: () => props.editor.chain().focus().setHeading({ level: 2 }).run() },
  { id: 'h3', label: '三级标题', run: () => props.editor.chain().focus().setHeading({ level: 3 }).run() },
  { id: 'h4', label: '四级标题', run: () => props.editor.chain().focus().setHeading({ level: 4 }).run() },
]

const currentBlock = computed(() => {
  const parent = props.editor.state.selection.$from.parent
  if (parent.type.name === 'heading') return `h${parent.attrs.level}`
  return 'p'
})
const currentBlockLabel = computed(() => {
  const found = blockTypes.find((b) => b.id === currentBlock.value)
  return found ? found.label : '正文'
})

function setBlock(run: () => boolean) {
  blockMenu.value = false
  if (!run()) emit('notify', '这里不能改成标题')
}

const currentHref = computed(() => String(props.editor.getAttributes('link').href ?? ''))
/** 只有普通网址和站内地址才能点开 */
const openableHref = computed(() => (/^(?:https?:|mailto:|\/|\.{1,2}\/|#)/i.test(currentHref.value) ? currentHref.value : undefined))

async function startLink() {
  href.value = currentHref.value
  blockMenu.value = false
  linkMode.value = true
  await nextTick()
  inputEl.value?.focus()
  inputEl.value?.select()
}

/** 只写了域名时补上 https:// */
function normalizeHref(value: string) {
  const v = value.trim()
  if (!v) return ''
  if (/^(?:[a-z][a-z0-9+.-]*:|\/|\.{1,2}\/|#|\?)/i.test(v)) return v
  if (/^[^\s/]+\.[a-z]{2,}(?:[/?#:]|$)/i.test(v)) return `https://${v}`
  return v
}

function applyLink() {
  const value = normalizeHref(href.value)
  const chain = props.editor.chain().focus().extendMarkRange('link')
  if (!value) {
    chain.unsetLink().run()
  } else if (!chain.setLink({ href: value }).run()) {
    emit('notify', '这个链接地址不能用')
    return
  }
  linkMode.value = false
}

function removeLink() {
  props.editor.chain().focus().extendMarkRange('link').unsetLink().run()
  linkMode.value = false
}

function cancelLink() {
  linkMode.value = false
  props.editor.commands.focus()
}

/** 链接小卡片里点「编辑」：选中整个链接，工具栏出来后直接进入填地址 */
function editFromCard() {
  openLinkWhenShown = true
  props.editor.chain().focus().extendMarkRange('link').run()
}

/** Ctrl+K */
function openLink(): boolean {
  const { state } = props.editor
  if (inCode(state)) return false
  if (state.selection.empty) {
    if (!props.editor.isActive('link')) {
      emit('notify', '先选中要加链接的文字')
      return true
    }
    editFromCard()
    return true
  }
  startLink()
  return true
}

defineExpose({ openLink })
</script>

<template>
  <BubbleMenu
    :editor="editor"
    :plugin-key="toolbarKey"
    :should-show="shouldShowToolbar"
    :options="toolbarOptions"
    :update-delay="80"
  >
    <div ref="toolbarEl" class="wr-pop wr-toolbar" role="toolbar" aria-label="文字格式" @mousedown="keepSelection">
      <template v-if="!linkMode">
        <button
          v-for="m in marks"
          :key="m.name"
          type="button"
          class="wr-tb-btn"
          :class="{ 'is-on': editor.isActive(m.name) }"
          :title="m.title"
          :aria-label="m.title"
          :aria-pressed="editor.isActive(m.name)"
          @click="m.run()"
        >
          <component :is="m.icon" :size="16" />
        </button>
        <button
          type="button"
          class="wr-tb-btn"
          :class="{ 'is-on': editor.isActive('link') }"
          title="链接（Ctrl+K）"
          aria-label="链接"
          @click="startLink"
        >
          <Link :size="16" />
        </button>
        <span class="wr-tb-sep" />
        <div class="wr-tb-dd">
          <button type="button" class="wr-tb-btn is-text" title="转成标题或正文" @click="blockMenu = !blockMenu">
            <span>{{ currentBlockLabel }}</span>
            <ChevronDown :size="14" />
          </button>
          <div v-if="blockMenu" class="wr-pop wr-tb-menu" role="menu">
            <button
              v-for="b in blockTypes"
              :key="b.id"
              type="button"
              class="wr-pop-item is-compact"
              :class="{ 'is-current': b.id === currentBlock }"
              role="menuitem"
              @click="setBlock(b.run)"
            >
              <span class="wr-pop-label" :class="`wr-tb-sample-${b.id}`">{{ b.label }}</span>
              <Check v-if="b.id === currentBlock" :size="14" class="wr-pop-check" />
            </button>
          </div>
        </div>
      </template>
      <form v-else class="wr-link-form" @submit.prevent="applyLink">
        <input
          ref="inputEl"
          v-model="href"
          class="wr-link-input"
          placeholder="粘贴或输入链接地址"
          aria-label="链接地址"
          @keydown.esc.prevent="cancelLink"
        />
        <button type="submit" class="wr-tb-btn is-text is-primary">确定</button>
        <button v-if="editor.isActive('link')" type="button" class="wr-tb-btn" title="去掉链接" aria-label="去掉链接" @click="removeLink">
          <Link2Off :size="16" />
        </button>
      </form>
    </div>
  </BubbleMenu>

  <BubbleMenu :editor="editor" :plugin-key="cardKey" :should-show="shouldShowCard" :options="cardOptions" :update-delay="120">
    <div ref="cardEl" class="wr-pop wr-link-card" @mousedown="keepSelection">
      <a class="wr-link-card-url" :href="openableHref" target="_blank" rel="noopener noreferrer" :title="currentHref">
        <ExternalLink :size="14" />
        <span>{{ currentHref || '（没有地址）' }}</span>
      </a>
      <button type="button" class="wr-tb-btn" title="修改链接" aria-label="修改链接" @click="editFromCard"><Pencil :size="15" /></button>
      <button type="button" class="wr-tb-btn" title="去掉链接" aria-label="去掉链接" @click="removeLink"><Link2Off :size="15" /></button>
    </div>
  </BubbleMenu>
</template>
