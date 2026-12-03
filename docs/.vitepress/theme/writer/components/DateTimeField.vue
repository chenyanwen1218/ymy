<script setup lang="ts">
/*
 * 日期时间：平时显示成「2026-12-03 10:00」，点开是浏览器自带的日期时间选择（input type=datetime-local）。
 * 值的格式是 'YYYY-MM-DD HH:mm:ss'；空字符串或 undefined 表示没有。
 */
import { nextTick, ref } from 'vue'
import { fromInputValue, showDateTime, toInputValue } from '../composables/utils'

const model = defineModel<string | undefined>()
const props = defineProps<{ label: string; placeholder?: string; id?: string }>()

const editing = ref(false)
const input = ref<HTMLInputElement>()
const button = ref<HTMLButtonElement>()

async function startEdit() {
  editing.value = true
  await nextTick()
  const el = input.value
  if (!el) return
  el.focus()
  try {
    el.showPicker?.()
  } catch {
    // 不支持 showPicker 的浏览器：输入框已经有焦点，可以直接改
  }
}

/** 把输入框里的值存回去。清空了不算（发布时间不能为空；更新时间用旁边的 × 清除） */
function commit() {
  const value = input.value?.value
  if (!value) return
  const next = fromInputValue(value, model.value)
  if (next && next !== model.value) model.value = next
}

/** iPhone 上选完时间，可能先失去焦点、后触发 change，所以收起之前先存一次 */
async function stopEdit(refocus: boolean) {
  commit()
  editing.value = false
  if (refocus) {
    await nextTick()
    button.value?.focus()
  }
}
</script>

<template>
  <input
    v-if="editing"
    :id="id"
    ref="input"
    type="datetime-local"
    class="wr-dt__input"
    :value="toInputValue(model)"
    :aria-label="props.label"
    @change="commit"
    @blur="stopEdit(false)"
    @keydown.enter.prevent="stopEdit(true)"
    @keydown.esc.stop.prevent="stopEdit(true)"
  />
  <button
    v-else
    :id="id"
    ref="button"
    type="button"
    class="wr-dt__btn"
    :class="{ 'is-empty': !model }"
    :aria-label="`${props.label}：${showDateTime(model) || '未设置'}，点击修改`"
    @click="startEdit"
  >
    {{ showDateTime(model) || placeholder || '未设置' }}
  </button>
</template>

