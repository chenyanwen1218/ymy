<script setup lang="ts">
/*
 * 心愿清单的弹窗：居中的卡片，背后半透明遮罩，用 v-if 控制显示。
 * Esc 或点遮罩关闭（busy 时不能关），Tab 只在弹窗里转，关掉后焦点回到打开它的按钮。
 * 想先获得焦点的元素加上 data-autofocus。
 */
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import Icon from '../Icon.vue'

const props = defineProps<{ title: string; busy?: boolean }>()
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
  if (!list.length) return e.preventDefault()
  const first = list[0]
  const last = list[list.length - 1]
  if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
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
    focusables().find((el) => !el.classList.contains('wd-close')) ??
    panel.value
  target?.focus()
})

onBeforeUnmount(() => {
  document.documentElement.style.overflow = prevOverflow
  // 打开它的按钮还在（删除心愿后就不在了）才把焦点还回去
  if (restoreTo && document.contains(restoreTo)) restoreTo.focus({ preventScroll: true })
})
</script>

<template>
  <div class="wd-mask" @mousedown.self="requestClose">
    <div
      ref="panel"
      class="wd"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      tabindex="-1"
      @keydown="onKeydown"
    >
      <header class="wd-head">
        <h2 :id="titleId" class="wd-title">{{ title }}</h2>
        <button type="button" class="wd-close" aria-label="关闭" title="关闭" :disabled="busy" @click="requestClose">
          <Icon name="close" :size="18" />
        </button>
      </header>
      <div class="wd-body">
        <slot />
      </div>
      <footer class="wd-foot">
        <slot name="footer" />
      </footer>
    </div>
  </div>
</template>

<style scoped>
.wd-mask {
  position: fixed;
  inset: 0;
  z-index: var(--blog-z-overlay);
  display: grid;
  place-items: center;
  padding: 16px 12px;
  overflow-y: auto;
  background: var(--blog-mask);
  animation: wd-fade 0.2s ease-out;
}
/* 不用 .blog-card：整站背景时卡片是半透明的，弹窗要不透明才看得清 */
.wd {
  width: 100%;
  max-width: 460px;
  border: 1px solid var(--blog-border);
  border-radius: var(--blog-radius);
  background: var(--blog-card);
  box-shadow: var(--blog-shadow-hover);
  animation: wd-pop 0.28s var(--blog-ease);
}
.wd:focus {
  outline: none;
}
.wd-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 12px 4px 22px;
}
.wd-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-family: var(--blog-font-display);
  font-size: 19px;
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: 0.04em;
  color: var(--blog-text);
}
.wd-close {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--blog-text-3);
  transition: background-color 0.2s, color 0.2s;
}
.wd-close:hover {
  background: var(--blog-accent-softer);
  color: var(--blog-accent);
}
.wd-body {
  padding: 8px 22px 4px;
}
.wd-foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  padding: 12px 22px 20px;
}
@keyframes wd-fade {
  from {
    opacity: 0;
  }
}
@keyframes wd-pop {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.97);
  }
}
@media (prefers-reduced-motion: reduce) {
  .wd-mask,
  .wd {
    animation: none;
  }
}
@media (max-width: 640px) {
  .wd-head {
    padding-left: 18px;
  }
  .wd-body {
    padding: 8px 18px 4px;
  }
  .wd-foot {
    padding: 12px 18px 18px;
  }
}
</style>
