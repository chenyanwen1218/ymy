<script setup lang="ts">
/* 代码块：顶部一条显示语言（可以改）和复制按钮，代码用 lowlight 高亮 */
import { computed, inject, nextTick, onBeforeUnmount, ref } from 'vue'
import { NodeViewContent, NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { Check, ChevronDown, Copy } from 'lucide-vue-next'
import { CODE_LANGUAGES, languageId, languageLabel } from '../languages.ts'
import { floatAt, onPointerOutside } from '../popover.ts'
import { WR_CONTEXT } from '../context.ts'

const props = defineProps(nodeViewProps)
const ctx = inject(WR_CONTEXT, null)

const language = computed(() => String(props.node.attrs.language ?? ''))
const label = computed(() => languageLabel(language.value))
const meta = computed(() => String(props.node.attrs.meta ?? '').trim())
const currentId = computed(() => languageId(language.value))

const langBtn = ref<HTMLElement | null>(null)
const menuEl = ref<HTMLElement | null>(null)
const searchEl = ref<HTMLInputElement | null>(null)
const menuOpen = ref(false)
const search = ref('')
const activeIndex = ref(0)
let stopFloat: (() => void) | null = null
let stopOutside: (() => void) | null = null

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return CODE_LANGUAGES
  return CODE_LANGUAGES.filter(
    (l) => l.id.includes(q) || l.label.toLowerCase().includes(q) || l.aliases?.some((a) => a.includes(q)),
  )
})

function closeMenu() {
  menuOpen.value = false
  stopFloat?.()
  stopOutside?.()
  stopFloat = stopOutside = null
}

async function toggleMenu() {
  if (menuOpen.value) return closeMenu()
  search.value = ''
  activeIndex.value = Math.max(0, CODE_LANGUAGES.findIndex((l) => l.id === currentId.value))
  menuOpen.value = true
  await nextTick()
  if (!langBtn.value || !menuEl.value) return
  stopFloat = floatAt(langBtn.value, menuEl.value, { placement: 'bottom-start', maxHeight: 320 })
  stopOutside = onPointerOutside(() => [menuEl.value, langBtn.value], closeMenu)
  // 手机上不自动弹出键盘
  if (window.matchMedia('(hover: hover)').matches) searchEl.value?.focus()
}

function choose(id: string) {
  // 语言后面的 {2} 之类原样保留
  props.updateAttributes({ language: id || null })
  closeMenu()
  // 光标放回代码的末尾
  const pos = props.getPos()
  if (typeof pos === 'number') props.editor.chain().focus().setTextSelection(pos + 1 + props.node.content.size).run()
  else props.editor.commands.focus()
}

function onSearchKey(e: KeyboardEvent) {
  const n = filtered.value.length
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIndex.value = n ? (activeIndex.value + 1) % n : 0
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = n ? (activeIndex.value - 1 + n) % n : 0
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const item = filtered.value[activeIndex.value]
    if (item) choose(item.id)
    else if (search.value.trim()) choose(search.value.trim())
  } else if (e.key === 'Escape') {
    e.preventDefault()
    closeMenu()
    props.editor.commands.focus()
  }
}

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
async function copy() {
  try {
    await navigator.clipboard.writeText(props.node.textContent)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 1500)
  } catch {
    ctx?.notify('复制失败，浏览器不允许访问剪贴板', 'error')
  }
}

onBeforeUnmount(() => {
  closeMenu()
  clearTimeout(copiedTimer)
})
</script>

<template>
  <NodeViewWrapper class="wr-code">
    <div class="wr-code-head" contenteditable="false">
      <button
        ref="langBtn"
        type="button"
        class="wr-code-lang"
        title="选择语言"
        :disabled="!editor.isEditable"
        @click="toggleMenu"
      >
        <span>{{ label }}</span>
        <ChevronDown :size="14" />
      </button>
      <span v-if="meta" class="wr-code-meta" :title="`语言后面的「${meta}」（行高亮等设置）会原样保留`">{{ meta }}</span>
      <span class="wr-code-spacer" />
      <button type="button" class="wr-code-copy" :title="copied ? '已复制' : '复制代码'" @click="copy">
        <component :is="copied ? Check : Copy" :size="14" />
        <span>{{ copied ? '已复制' : '复制' }}</span>
      </button>
      <div v-if="menuOpen" ref="menuEl" class="wr-pop wr-lang-menu" role="listbox">
        <input
          ref="searchEl"
          v-model="search"
          class="wr-pop-search"
          placeholder="搜索语言"
          aria-label="搜索语言"
          @keydown="onSearchKey"
          @input="activeIndex = 0"
        />
        <div class="wr-pop-scroll">
          <button
            v-for="(l, i) in filtered"
            :key="l.id || 'plain'"
            type="button"
            class="wr-pop-item is-compact"
            :class="{ 'is-active': i === activeIndex, 'is-current': l.id === currentId }"
            role="option"
            :aria-selected="l.id === currentId"
            @click="choose(l.id)"
            @mousemove="activeIndex = i"
          >
            <span class="wr-pop-label">{{ l.label }}</span>
            <span class="wr-pop-hint">{{ l.id || 'text' }}</span>
          </button>
          <button
            v-if="!filtered.length && search.trim()"
            type="button"
            class="wr-pop-item is-compact is-active"
            @click="choose(search.trim())"
          >
            <span class="wr-pop-label">用「{{ search.trim() }}」</span>
          </button>
        </div>
      </div>
    </div>
    <pre spellcheck="false"><NodeViewContent as="code" :class="language ? `language-${language}` : undefined" /></pre>
  </NodeViewWrapper>
</template>
