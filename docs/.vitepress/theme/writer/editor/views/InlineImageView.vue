<script setup lang="ts">
/* 夹在文字中间的图片（比如徽章） */
import { computed, inject } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { WR_CONTEXT } from '../context.ts'

const props = defineProps(nodeViewProps)
const ctx = inject(WR_CONTEXT, null)
const src = computed(() => {
  const raw = String(props.node.attrs.src ?? '')
  if (!ctx) return ''
  try {
    return ctx.resolveImage(raw)
  } catch {
    return raw
  }
})
</script>

<template>
  <NodeViewWrapper as="span" class="wr-inline-image" :class="{ 'is-selected': selected }">
    <img v-if="src" :src="src" :alt="String(node.attrs.alt ?? '')" :title="String(node.attrs.alt ?? '')" draggable="false" />
  </NodeViewWrapper>
</template>
