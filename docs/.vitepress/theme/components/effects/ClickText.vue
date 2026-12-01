<script setup lang="ts">
/*
 * 点击冒字：在页面任意位置点击，点击处冒出一个词（按顺序轮流取 theme.effects.clickTexts），
 * 向上飘约 80px 并淡出，约 1 秒后删除。输入框、文本框、可编辑区域里点击不出现；
 * 系统开了“减少动态效果”时不出现。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useBlogConfig } from '../../composables/useBlog'
import { prefersReducedMotion } from '../../composables/useUi'

const theme = useBlogConfig()
const layer = ref<HTMLElement | null>(null)

/** 同时最多留几个，连点时先结束最早的 */
const MAX_ALIVE = 12
const SKIP = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

const DURATION = 1000

let index = 0
/** 还在播放的动画、它的元素和保底定时器（按创建顺序） */
const alive = new Map<Animation, { el: HTMLElement; timer: number }>()

/** 删掉元素；可以重复调用 */
function drop(anim: Animation) {
  const item = alive.get(anim)
  if (!item) return
  window.clearTimeout(item.timer)
  item.el.remove()
  alive.delete(anim)
}

function nextText() {
  const list = (theme.value.effects?.clickTexts ?? []).filter((t) => typeof t === 'string' && t.trim())
  if (!list.length) return ''
  const text = list[index % list.length]
  index = (index + 1) % list.length
  return text
}

function onClick(e: MouseEvent) {
  // detail 为 0 是键盘或脚本触发的点击，没有点击位置
  if (e.detail === 0 || !layer.value || prefersReducedMotion()) return
  const target = e.target
  if (target instanceof Element && target.closest(SKIP)) return

  const text = nextText()
  if (!text) return

  const el = document.createElement('span')
  el.className = 'blog-fx-click'
  el.textContent = text
  if (typeof el.animate !== 'function') return
  layer.value.appendChild(el)

  const at = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`
  const anim = el.animate(
    [
      { transform: `${at} translateY(0) scale(0.8)`, opacity: 0 },
      { transform: `${at} translateY(-10px) scale(1)`, opacity: 1, offset: 0.15 },
      { transform: `${at} translateY(-40px) scale(1)`, opacity: 1, offset: 0.5 },
      { transform: `${at} translateY(-80px) scale(1)`, opacity: 0 }
    ],
    { duration: DURATION, easing: 'cubic-bezier(0.25, 0.6, 0.35, 1)', fill: 'forwards' }
  )
  anim.onfinish = () => drop(anim)
  anim.oncancel = () => drop(anim)
  // 保底：页面卡顿或动画时间线停住时 finish 可能迟迟不来，到时间也删掉
  alive.set(anim, { el, timer: window.setTimeout(() => drop(anim), DURATION + 500) })

  // finish、cancel 事件要等下一帧才触发，连点时这里直接删掉最早的
  if (alive.size > MAX_ALIVE) {
    const [oldest] = alive.keys()
    oldest.cancel()
    drop(oldest)
  }
}

onMounted(() => {
  // 捕获阶段监听，别的组件阻止冒泡也不影响
  window.addEventListener('click', onClick, { capture: true, passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('click', onClick, { capture: true })
  for (const anim of [...alive.keys()]) {
    anim.cancel()
    drop(anim)
  }
})
</script>

<template>
  <div ref="layer" class="blog-fx-click-layer" aria-hidden="true" />
</template>

<style>
.blog-fx-click-layer {
  pointer-events: none;
}
.blog-fx-click {
  position: fixed;
  left: 0;
  top: 0;
  z-index: var(--blog-z-float);
  color: var(--blog-accent);
  font: 700 14px/1.2 var(--blog-font);
  letter-spacing: 0.02em;
  white-space: nowrap;
  text-shadow: 0 1px 2px color-mix(in srgb, var(--blog-bg) 70%, transparent);
  pointer-events: none;
  user-select: none;
  will-change: transform, opacity;
  opacity: 0;
}
@media print {
  .blog-fx-click-layer {
    display: none;
  }
}
</style>
