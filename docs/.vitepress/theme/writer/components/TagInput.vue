<script setup lang="ts">
/*
 * 标签、分类的输入：已有的显示成小标签，点 × 删掉；打字后回车或逗号添加（中文的「，」「、」也行），
 * 输入框是空的时候按退格删掉最后一个。点输入框或打字时下拉提示仓库里已有的，可以点选，也可以用上下方向键选。
 * 用 Tab 移过来时不弹出提示，免得挡住下面的属性。
 */
import { computed, ref, useId } from 'vue'
import { X } from 'lucide-vue-next'

const model = defineModel<string[]>({ required: true })
const props = defineProps<{
  /** 仓库里已有的（用得多的在前） */
  suggestions: string[]
  placeholder: string
  /** 「标签」或「分类」，读屏和删除按钮的提示用 */
  label: string
  inputId?: string
}>()

const text = ref('')
const open = ref(false)
const active = ref(-1)
const composing = ref(false)
const input = ref<HTMLInputElement>()
const listId = useId()

const SEPARATOR = /[,，、]/

const options = computed(() => {
  const q = text.value.trim().toLowerCase()
  const chosen = new Set(model.value.map((t) => t.toLowerCase()))
  return props.suggestions
    .filter((s) => !chosen.has(s.toLowerCase()) && (!q || s.toLowerCase().includes(q)))
    .slice(0, 8)
})
const showList = computed(() => open.value && options.value.length > 0)

function add(raw: string) {
  const name = raw.trim()
  if (!name) return
  // 和已有的只差大小写时用已有的写法，免得出现 Vue 和 vue 两个标签
  const value = props.suggestions.find((s) => s.toLowerCase() === name.toLowerCase()) ?? name
  if (model.value.some((t) => t.toLowerCase() === value.toLowerCase())) return
  model.value = [...model.value, value]
}

/** 点了空白处：光标放进输入框，显示提示 */
function openList() {
  input.value?.focus()
  open.value = true
}

function remove(index: number) {
  model.value = model.value.filter((_, i) => i !== index)
  // 焦点留在输入框，但不弹出提示（免得挡住下面的属性）
  input.value?.focus()
}

function commitText() {
  add(text.value)
  text.value = ''
  active.value = -1
}

/** 打了逗号：逗号前面的都加进去，后面的留在输入框里 */
function splitSeparators() {
  if (!SEPARATOR.test(text.value)) return
  const parts = text.value.split(SEPARATOR)
  const rest = parts.pop() ?? ''
  for (const p of parts) add(p)
  text.value = rest
}

function onInput(e: Event) {
  text.value = (e.target as HTMLInputElement).value
  open.value = true
  active.value = -1
  if (!composing.value) splitSeparators()
}

function onCompositionEnd() {
  composing.value = false
  splitSeparators()
}

function pick(option: string) {
  add(option)
  text.value = ''
  active.value = -1
  input.value?.focus()
}

function move(step: number) {
  open.value = true
  const n = options.value.length
  if (!n) return
  active.value = active.value < 0 ? (step > 0 ? 0 : n - 1) : (active.value + step + n) % n
}

function onKeydown(e: KeyboardEvent) {
  // 输入法正在选字时的回车、方向键交给输入法
  if (e.isComposing || composing.value || e.keyCode === 229) return
  if (e.key === 'Enter') {
    e.preventDefault()
    const option = showList.value && active.value >= 0 ? options.value[active.value] : undefined
    if (option) pick(option)
    else commitText()
  } else if (e.key === 'ArrowDown') {
    e.preventDefault()
    move(1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    move(-1)
  } else if (e.key === 'Escape') {
    if (showList.value) {
      e.stopPropagation()
      open.value = false
    }
  } else if (e.key === 'Backspace' && !text.value && model.value.length) {
    model.value = model.value.slice(0, -1)
  }
}

function onBlur() {
  commitText()
  open.value = false
}
</script>

<template>
  <div class="wr-tags" :class="{ 'has-items': model.length > 0 }" @click.self="openList">
    <span v-for="(tag, i) in model" :key="tag" class="wr-tag">
      <span class="wr-tag__text">{{ tag }}</span>
      <button
        type="button"
        class="wr-tag__x"
        :aria-label="`删除${label}「${tag}」`"
        :title="`删除「${tag}」`"
        @click="remove(i)"
      >
        <X :size="12" aria-hidden="true" />
      </button>
    </span>
    <input
      :id="inputId"
      ref="input"
      class="wr-tags__input"
      :value="text"
      :placeholder="model.length ? '' : placeholder"
      :aria-label="`添加${label}`"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="showList"
      :aria-controls="listId"
      :aria-activedescendant="showList && active >= 0 ? `${listId}-${active}` : undefined"
      autocomplete="off"
      enterkeyhint="done"
      @input="onInput"
      @click="open = true"
      @blur="onBlur"
      @keydown="onKeydown"
      @compositionstart="composing = true"
      @compositionend="onCompositionEnd"
    />
    <ul v-show="showList" :id="listId" class="wr-tags__list" role="listbox" :aria-label="`已有的${label}`">
      <li
        v-for="(option, i) in options"
        :id="`${listId}-${i}`"
        :key="option"
        class="wr-tags__option"
        :class="{ 'is-active': i === active }"
        role="option"
        :aria-selected="i === active"
        @mousedown.prevent="pick(option)"
        @mouseenter="active = i"
      >
        {{ option }}
      </li>
    </ul>
  </div>
</template>

