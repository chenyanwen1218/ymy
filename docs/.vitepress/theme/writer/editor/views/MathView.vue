<script setup lang="ts">
/* 公式（行内 $…$ 和独立 $$…$$）：用 KaTeX 显示，点击打开编辑框 */
import { computed, inject, ref } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { WR_CONTEXT } from '../context.ts'
import { renderMath } from '../math.ts'

const props = defineProps(nodeViewProps)
const ctx = inject(WR_CONTEXT, null)

const display = computed(() => props.node.type.name === 'mathBlock')
const latex = computed(() => String(props.node.attrs.latex ?? ''))
const html = computed(() => (latex.value.trim() ? renderMath(latex.value, display.value) : ''))
const el = ref<{ $el: HTMLElement } | null>(null)

function edit() {
  if (!props.editor.isEditable) return
  const pos = props.getPos()
  const anchor = el.value?.$el
  if (typeof pos !== 'number' || !anchor || !ctx) return
  ctx.editMath({ pos, latex: latex.value, display: display.value, anchor })
}
</script>

<template>
  <NodeViewWrapper
    ref="el"
    :as="display ? 'div' : 'span'"
    :class="[display ? 'wr-math-block' : 'wr-math-inline', { 'is-selected': selected, 'is-empty': !html }]"
    :title="display ? '点击编辑公式' : `点击编辑公式：${latex}`"
    @click="edit"
  >
    <span v-if="html" class="wr-math-render" v-html="html" />
    <span v-else class="wr-math-placeholder">{{ display ? '点击输入公式' : '公式' }}</span>
  </NodeViewWrapper>
</template>
