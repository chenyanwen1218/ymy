<script setup lang="ts">
/* 提示块（VitePress 的 ::: tip 标题 … :::），显示成飞书「高亮块」的样子 */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { NodeViewContent, NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { floatAt, onPointerOutside } from '../popover.ts'
import { CALLOUT_META, CALLOUT_ORDER } from '../callouts.ts'
import type { CalloutKind } from '../md/tokenizers.ts'

const props = defineProps(nodeViewProps)

const kind = computed(() => (CALLOUT_META[props.node.attrs.kind as CalloutKind] ? (props.node.attrs.kind as CalloutKind) : 'tip'))
const meta = computed(() => CALLOUT_META[kind.value])
const title = computed(() => String(props.node.attrs.title ?? ''))

const iconBtn = ref<HTMLElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const menuOpen = ref(false)
let stopFloat: (() => void) | null = null
let stopOutside: (() => void) | null = null

function closeMenu() {
  menuOpen.value = false
  stopFloat?.()
  stopOutside?.()
  stopFloat = stopOutside = null
}

async function toggleMenu() {
  if (menuOpen.value) return closeMenu()
  menuOpen.value = true
  await nextTick()
  if (!iconBtn.value || !menuEl.value) return
  stopFloat = floatAt(iconBtn.value, menuEl.value, { placement: 'bottom-start' })
  stopOutside = onPointerOutside(() => [menuEl.value, iconBtn.value], closeMenu)
}

function setKind(k: CalloutKind) {
  props.updateAttributes({ kind: k })
  closeMenu()
}

function onTitleInput(e: Event) {
  props.updateAttributes({ title: (e.target as HTMLInputElement).value })
}

/** 标题里按回车：光标移到提示块的第一行 */
function focusBody() {
  const pos = props.getPos()
  if (typeof pos !== 'number') return
  props.editor.chain().focus().setTextSelection(pos + 2).run()
}

onBeforeUnmount(closeMenu)
</script>

<template>
  <NodeViewWrapper class="wr-callout" :class="`is-${kind}`" :data-kind="kind">
    <div class="wr-callout-head" contenteditable="false">
      <button
        ref="iconBtn"
        type="button"
        class="wr-callout-icon"
        :title="`${meta.label}（点击切换类型）`"
        :aria-label="`${meta.label}，点击切换类型`"
        :disabled="!editor.isEditable"
        @click="toggleMenu"
      >
        <component :is="meta.icon" :size="18" :stroke-width="2.2" />
      </button>
      <input
        class="wr-callout-title"
        :value="title"
        :placeholder="`${meta.label}（不填就显示「${meta.defaultTitle}」）`"
        :readonly="!editor.isEditable"
        aria-label="提示块的标题"
        @input="onTitleInput"
        @keydown.enter.prevent="focusBody"
      />
      <div v-if="menuOpen" ref="menuEl" class="wr-pop wr-callout-menu" role="menu">
        <button
          v-for="k in CALLOUT_ORDER"
          :key="k"
          type="button"
          class="wr-pop-item"
          :class="{ 'is-active': k === kind }"
          role="menuitem"
          @click="setKind(k)"
        >
          <span class="wr-pop-icon" :style="{ color: `var(--wr-${k}-icon)` }"><component :is="CALLOUT_META[k].icon" :size="18" /></span>
          <span class="wr-pop-label">{{ CALLOUT_META[k].label }}</span>
          <span class="wr-pop-hint">::: {{ k }}</span>
        </button>
      </div>
    </div>
    <NodeViewContent class="wr-callout-body" />
  </NodeViewWrapper>
</template>
