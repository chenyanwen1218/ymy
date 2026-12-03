<script setup lang="ts">
/*
 * 弹窗：居中的卡片，背后半透明遮罩。用 v-if 控制显示。
 * Esc 或点遮罩关闭（busy 时不能关），Tab 只在弹窗里转，关掉后焦点回到打开它的按钮。
 * 弹窗里想先获得焦点的元素加上 data-autofocus。
 */
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { X } from 'lucide-vue-next'

const props = withDefaults(
  defineProps<{
    title: string
    /** 最大宽度（px） */
    width?: number
    /** false：没有关闭按钮，Esc 和点遮罩也不关（必须选一个按钮） */
    closable?: boolean
    /** 正在处理（例如发布中），暂时不能关 */
    busy?: boolean
  }>(),
  { width: 440, closable: true, busy: false }
)
const emit = defineEmits<{ close: [] }>()

const panel = ref<HTMLElement>()
const titleId = useId()
let restoreTo: HTMLElement | null = null
let prevOverflow = ''

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusables() {
  if (!panel.value) return []
  return [...panel.value.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0)
}

function requestClose() {
  if (props.closable && !props.busy) emit('close')
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    requestClose()
    return
  }
  if (e.key !== 'Tab') return
  const list = focusables()
  if (!list.length) {
    e.preventDefault()
    return
  }
  const first = list[0]
  const last = list[list.length - 1]
  const active = document.activeElement
  if (e.shiftKey && (active === first || active === panel.value)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

onMounted(async () => {
  restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
  prevOverflow = document.documentElement.style.overflow
  document.documentElement.style.overflow = 'hidden'
  await nextTick()
  const target =
    panel.value?.querySelector<HTMLElement>('[data-autofocus]') ??
    focusables().find((el) => !el.classList.contains('wr-dialog__close')) ??
    panel.value
  target?.focus()
})

onBeforeUnmount(() => {
  document.documentElement.style.overflow = prevOverflow
  if (restoreTo && document.contains(restoreTo)) restoreTo.focus({ preventScroll: true })
})
</script>

<template>
  <div class="wr-dialog-mask" @mousedown.self="requestClose">
    <div
      ref="panel"
      class="wr-dialog"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      tabindex="-1"
      :style="{ maxWidth: `${width}px` }"
      @keydown="onKeydown"
    >
      <header class="wr-dialog__head">
        <h2 :id="titleId" class="wr-dialog__title">{{ title }}</h2>
        <button
          v-if="closable"
          type="button"
          class="wr-dialog__close"
          aria-label="关闭"
          title="关闭"
          :disabled="busy"
          @click="requestClose"
        >
          <X :size="18" aria-hidden="true" />
        </button>
      </header>
      <div class="wr-dialog__body">
        <slot />
      </div>
      <footer v-if="$slots.footer" class="wr-dialog__foot">
        <slot name="footer" />
      </footer>
    </div>
  </div>
</template>

