<script setup lang="ts">
/*
 * 块手柄：鼠标移到块上时左边出现「+」和「⋮⋮」。拖「⋮⋮」移动块，点它打开菜单（转换、复制、上移下移、删除），
 * 点「+」在下面插入新块并弹出斜杠菜单。手机上没有悬停，点一下段落手柄就出来（见 BlockEditor 里的处理）。
 */
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import DragHandle from '@tiptap/extension-drag-handle-vue-3'
import type { Node as PMNode } from '@tiptap/pm/model'
import { DOMSerializer } from '@tiptap/pm/model'
import { offset } from '@floating-ui/dom'
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Plus,
  SquareCode,
  TextQuote,
  Trash2,
  Type,
} from 'lucide-vue-next'
import { CONVERTIBLE, convertBlock, deleteBlock, moveBlock, openSlashAfter, type BlockTarget } from './commands.ts'
import { floatAt, onPointerOutside } from './popover.ts'
import { getMarkdownIO } from './md/io.ts'

const props = defineProps<{ editor: Editor; touch: boolean }>()
const emit = defineEmits<{ (e: 'notify', message: string, kind?: 'error' | 'info'): void }>()

const target = shallowRef<{ node: PMNode; pos: number } | null>(null)
const gripEl = ref<HTMLElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const menuOpen = ref(false)
/** 菜单打开时手柄指着的块（打开以后鼠标再移动也不变） */
const menuTarget = shallowRef<{ node: PMNode; pos: number } | null>(null)
let stopFloat: (() => void) | null = null
let stopOutside: (() => void) | null = null

/** 手柄和这一块的第一行垂直居中 */
let firstLineOffset = 0
function onNodeChange({ node, pos }: { node: PMNode | null; pos: number }) {
  if (menuOpen.value) return
  target.value = node && pos >= 0 ? { node, pos } : null
  firstLineOffset = 0
  if (!node || pos < 0) return
  const dom = props.editor.view.nodeDOM(pos) as HTMLElement | null
  if (!dom || dom.nodeType !== 1) return
  const style = window.getComputedStyle(dom)
  const lineHeight = parseFloat(style.lineHeight)
  const handle = props.touch ? 32 : 24
  const padTop = parseFloat(style.paddingTop) || 0
  if (Number.isFinite(lineHeight) && !['table', 'image', 'mathBlock', 'codeBlock', 'callout', 'horizontalRule'].includes(node.type.name)) {
    firstLineOffset = padTop + Math.max(0, (lineHeight - handle) / 2)
  } else if (node.type.name === 'horizontalRule' || node.type.name === 'moreMarker') {
    firstLineOffset = Math.max(0, (dom.getBoundingClientRect().height - handle) / 2)
  } else {
    firstLineOffset = 4
  }
}

const computePositionConfig = {
  placement: 'left-start' as const,
  strategy: 'absolute' as const,
  middleware: [offset(() => ({ mainAxis: 6, crossAxis: firstLineOffset }))],
}

function lock(on: boolean) {
  props.editor.view.dispatch(props.editor.state.tr.setMeta('lockDragHandle', on).setMeta('addToHistory', false))
}

function closeMenu() {
  if (!menuOpen.value) return
  menuOpen.value = false
  stopFloat?.()
  stopOutside?.()
  stopFloat = stopOutside = null
  lock(false)
}

async function openMenu() {
  if (menuOpen.value) return closeMenu()
  if (!target.value) return
  menuTarget.value = target.value
  menuOpen.value = true
  lock(true)
  await nextTick()
  if (!gripEl.value || !menuEl.value) return
  stopFloat = floatAt(gripEl.value, menuEl.value, { placement: props.touch ? 'bottom-start' : 'right-start' })
  stopOutside = onPointerOutside(() => [menuEl.value, gripEl.value], closeMenu)
}

/**
 * 手柄是可以拖动的元素，手机上点它浏览器不一定发 click，所以手指抬起时就打开菜单；
 * 随后如果还有 click，不要再切换一次
 */
let touchOpenedAt = 0
function onGripPointerUp(e: PointerEvent) {
  if (e.pointerType !== 'touch') return
  touchOpenedAt = Date.now()
  openMenu()
}
function onGripClick() {
  if (Date.now() - touchOpenedAt < 700) return
  openMenu()
}

function onMenuKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    closeMenu()
    props.editor.commands.focus()
  }
}

/** 菜单里的操作作用在打开菜单时的那一块上；块的位置可能变了，按节点重新找一下 */
function currentTarget() {
  const t = menuTarget.value
  if (!t) return null
  const node = props.editor.state.doc.nodeAt(t.pos)
  if (node === t.node) return t
  let found: { node: PMNode; pos: number } | null = null
  props.editor.state.doc.forEach((child, offsetPos) => {
    if (!found && child === t.node) found = { node: child, pos: offsetPos }
  })
  return found
}

const convertItems: { id: BlockTarget; label: string; icon: any }[] = [
  { id: 'paragraph', label: '正文', icon: Type },
  { id: 'h1', label: '一级标题', icon: Heading1 },
  { id: 'h2', label: '二级标题', icon: Heading2 },
  { id: 'h3', label: '三级标题', icon: Heading3 },
  { id: 'bulletList', label: '无序列表', icon: List },
  { id: 'orderedList', label: '有序列表', icon: ListOrdered },
  { id: 'blockquote', label: '引用', icon: TextQuote },
  { id: 'codeBlock', label: '代码块', icon: SquareCode },
]

const canConvert = computed(() => !!menuTarget.value && CONVERTIBLE.has(menuTarget.value.node.type.name))
const currentKind = computed<BlockTarget | null>(() => {
  const n = menuTarget.value?.node
  if (!n) return null
  if (n.type.name === 'heading') return (['h1', 'h2', 'h3'] as const)[Number(n.attrs.level) - 1] ?? null
  return (['paragraph', 'bulletList', 'orderedList', 'blockquote', 'codeBlock'] as const).find((k) => k === n.type.name) ?? null
})

function convert(to: BlockTarget) {
  const t = currentTarget()
  closeMenu()
  if (t) convertBlock(props.editor, t.pos, to)
}

async function copy() {
  const t = currentTarget()
  closeMenu()
  if (!t) return
  const markdown = getMarkdownIO().serializeNodes([t.node])
  try {
    const holder = document.createElement('div')
    holder.appendChild(DOMSerializer.fromSchema(props.editor.schema).serializeNode(t.node))
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([markdown], { type: 'text/plain' }),
          'text/html': new Blob([holder.innerHTML], { type: 'text/html' }),
        }),
      ])
    } else {
      await navigator.clipboard.writeText(markdown)
    }
    emit('notify', '已复制这一块', 'info')
  } catch {
    emit('notify', '复制失败，浏览器不允许访问剪贴板', 'error')
  }
  props.editor.commands.focus()
}

function move(dir: -1 | 1) {
  const t = currentTarget()
  closeMenu()
  if (t && !moveBlock(props.editor, t.pos, dir)) emit('notify', dir === -1 ? '已经在最上面了' : '已经在最下面了', 'info')
}

function remove() {
  const t = currentTarget()
  closeMenu()
  if (t) deleteBlock(props.editor, t.pos)
}

function add() {
  const t = target.value
  if (!t) return
  props.editor.view.dispatch(props.editor.state.tr.setMeta('hideDragHandle', true).setMeta('addToHistory', false))
  openSlashAfter(props.editor, t.pos)
}

onBeforeUnmount(() => {
  stopFloat?.()
  stopOutside?.()
})
</script>

<template>
  <DragHandle
    :editor="editor"
    :compute-position-config="computePositionConfig"
    :on-node-change="onNodeChange"
    class="wr-handle"
    :class="{ 'is-touch': touch, 'is-open': menuOpen }"
  >
    <button
      v-if="!touch"
      type="button"
      class="wr-handle-btn"
      title="在下面插入"
      aria-label="在下面插入"
      draggable="false"
      @mousedown.prevent
      @click="add"
    >
      <Plus :size="16" />
    </button>
    <button
      ref="gripEl"
      type="button"
      class="wr-handle-btn is-grip"
      :title="touch ? '打开菜单' : '拖动可以移动；点击打开菜单'"
      aria-label="块菜单"
      @pointerup="onGripPointerUp"
      @click="onGripClick"
    >
      <GripVertical :size="16" />
    </button>
  </DragHandle>
  <div v-if="menuOpen" ref="menuEl" class="wr-pop wr-block-menu" role="menu" tabindex="-1" @keydown="onMenuKey">
    <button v-if="touch" type="button" class="wr-pop-item" role="menuitem" @click="(closeMenu(), add())">
      <span class="wr-pop-icon"><Plus :size="18" /></span>
      <span class="wr-pop-label">在下面插入</span>
    </button>
    <template v-if="canConvert">
      <div class="wr-pop-group">转换成</div>
      <div class="wr-convert-grid">
        <button
          v-for="c in convertItems"
          :key="c.id"
          type="button"
          class="wr-convert-btn"
          :class="{ 'is-current': c.id === currentKind }"
          role="menuitem"
          :title="c.label"
          :aria-label="`转换成${c.label}`"
          @click="convert(c.id)"
        >
          <component :is="c.icon" :size="18" />
        </button>
      </div>
      <div class="wr-pop-sep" />
    </template>
    <button type="button" class="wr-pop-item" role="menuitem" @click="copy">
      <span class="wr-pop-icon"><Copy :size="18" /></span>
      <span class="wr-pop-label">复制</span>
    </button>
    <button type="button" class="wr-pop-item" role="menuitem" @click="move(-1)">
      <span class="wr-pop-icon"><ArrowUp :size="18" /></span>
      <span class="wr-pop-label">上移</span>
    </button>
    <button type="button" class="wr-pop-item" role="menuitem" @click="move(1)">
      <span class="wr-pop-icon"><ArrowDown :size="18" /></span>
      <span class="wr-pop-label">下移</span>
    </button>
    <div class="wr-pop-sep" />
    <button type="button" class="wr-pop-item is-danger" role="menuitem" @click="remove">
      <span class="wr-pop-icon"><Trash2 :size="18" /></span>
      <span class="wr-pop-label">删除</span>
    </button>
  </div>
</template>
