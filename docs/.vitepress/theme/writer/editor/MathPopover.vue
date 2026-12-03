<script setup lang="ts">
/* 编辑公式的小浮层：上面输入 LaTeX 源码，下面实时预览 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { NodeSelection } from '@tiptap/pm/state'
import { floatAt, onPointerOutside } from './popover.ts'
import { renderMath } from './math.ts'
import type { MathEditRequest } from './context.ts'

const props = defineProps<{ editor: Editor; req: MathEditRequest }>()
const emit = defineEmits<{ (e: 'close'): void }>()

const draft = ref(props.req.latex)
const el = ref<HTMLElement | null>(null)
const input = ref<HTMLTextAreaElement | null>(null)
const preview = computed(() => (draft.value.trim() ? renderMath(draft.value, props.req.display) : ''))
let stopFloat: (() => void) | null = null
let stopOutside: (() => void) | null = null
let closed = false

/** 找到要改的公式节点（打开浮层以后文档可能变了） */
function findNode() {
  const type = props.req.display ? 'mathBlock' : 'mathInline'
  const node = props.editor.state.doc.nodeAt(props.req.pos)
  return node && node.type.name === type ? { node, pos: props.req.pos } : null
}

function finish(apply: boolean) {
  if (closed) return
  closed = true
  const found = findNode()
  if (found) {
    const latex = apply ? draft.value.replace(/\s+$/, '') : found.node.attrs.latex
    const { tr } = props.editor.state
    if (!String(latex).trim()) {
      // 空公式没有意义，删掉
      tr.delete(found.pos, found.pos + found.node.nodeSize)
    } else {
      if (latex !== found.node.attrs.latex) tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, latex })
      tr.setSelection(NodeSelection.create(tr.doc, found.pos))
    }
    props.editor.view.dispatch(tr)
    props.editor.view.focus()
  }
  emit('close')
}

function remove() {
  draft.value = ''
  finish(true)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    finish(false)
  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !props.req.display)) {
    // 行内公式回车就完成；独立公式回车换行，Ctrl+回车完成
    e.preventDefault()
    finish(true)
  }
}

onMounted(async () => {
  await nextTick()
  if (!el.value) return
  stopFloat = floatAt(props.req.anchor, el.value, { placement: 'bottom-start', maxHeight: 480 })
  stopOutside = onPointerOutside(() => [el.value], () => finish(true))
  input.value?.focus()
  input.value?.select()
})

onBeforeUnmount(() => {
  stopFloat?.()
  stopOutside?.()
})
</script>

<template>
  <div ref="el" class="wr-pop wr-math-pop" role="dialog" aria-label="编辑公式">
    <div class="wr-math-pop-head">{{ req.display ? '公式' : '行内公式' }}<span>LaTeX</span></div>
    <textarea
      ref="input"
      v-model="draft"
      class="wr-math-input"
      :rows="req.display ? 4 : 2"
      spellcheck="false"
      :placeholder="req.display ? '例如 \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}' : '例如 E = mc^2'"
      aria-label="公式源码"
      @keydown="onKey"
    />
    <div class="wr-math-preview" :class="{ 'is-empty': !preview }">
      <span v-if="preview" v-html="preview" />
      <span v-else>预览</span>
    </div>
    <div class="wr-math-actions">
      <span class="wr-math-tip">{{ req.display ? 'Ctrl+回车完成' : '回车完成' }}，Esc 取消</span>
      <button type="button" class="wr-btn is-ghost" @click="remove">删除</button>
      <button type="button" class="wr-btn is-primary" @click="finish(true)">完成</button>
    </div>
  </div>
</template>
