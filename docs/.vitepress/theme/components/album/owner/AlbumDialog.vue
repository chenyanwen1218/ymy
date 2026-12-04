<script setup lang="ts">
/*
 * 博主工具的弹窗：电脑上居中，手机上从底部升起。用 v-if 控制显示。
 * Esc、点遮罩、点右上角关闭（busy 时不能关）；Tab 只在弹窗里转，关掉后焦点回到打开它的按钮。
 * 想先获得焦点的元素加上 data-autofocus。
 */
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import Icon from '../../Icon.vue'
import { installOwnerStyles } from './styles'
import { hideToast } from './toast'

installOwnerStyles()

const props = withDefaults(defineProps<{ title: string; width?: number; busy?: boolean }>(), { width: 460, busy: false })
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
  if (!props.busy) emit('close')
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
  // 上一件事的提示条在手机上正好压着弹窗底部的按钮，打开弹窗时收起来
  hideToast()
  restoreTo = document.activeElement instanceof HTMLElement ? document.activeElement : null
  prevOverflow = document.documentElement.style.overflow
  document.documentElement.style.overflow = 'hidden'
  await nextTick()
  const target = panel.value?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.value
  target?.focus({ preventScroll: true })
})

onBeforeUnmount(() => {
  document.documentElement.style.overflow = prevOverflow
  if (restoreTo && document.contains(restoreTo)) restoreTo.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div class="ao-mask" @mousedown.self="requestClose">
      <div
        ref="panel"
        class="ao-dialog"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-busy="busy || undefined"
        tabindex="-1"
        :style="{ '--ao-w': `${width}px` }"
        @keydown="onKeydown"
      >
        <header class="ao-dialog__head">
          <h2 :id="titleId" class="ao-dialog__title">{{ title }}</h2>
          <button type="button" class="ao-icon-btn" aria-label="关闭" title="关闭" :disabled="busy" @click="requestClose">
            <Icon name="close" :size="18" />
          </button>
        </header>
        <div class="ao-dialog__body">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="ao-dialog__foot">
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>
