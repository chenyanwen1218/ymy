<script setup lang="ts">
/*
 * 文章目录卡片。宽屏：在侧栏里吸顶，内容多时卡片内部滚动。
 * 手机（≤ 900px）：平时隐藏，点右下角“目录”按钮（tocOpen）时浮在按钮上方；点目录项或按 Esc 关闭。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from '../Icon.vue'
import { prefersReducedMotion, tocOpen } from '../../composables/useUi'
import { useScrollState } from '../../composables/useScrollState'
import { useToc, type TocItem } from '../../composables/useToc'

const { items, activeId, scrollToHeading } = useToc()
const { progress } = useScrollState()

const navRef = ref<HTMLElement>()
const listRef = ref<HTMLElement>()
/** 以文章里最高的一级标题为基准缩进（只有 h3、h4 的文章，h3 也顶格） */
const minLevel = computed(() => items.value.reduce((min, item) => Math.min(min, item.level), 6))

const isFloating = () => window.matchMedia('(max-width: 900px)').matches

/** 刚点过的那一项本来就在眼前，不用再滚动目录列表（也避免和页面的平滑滚动同时进行） */
let skipReveal = false

function onItemClick(e: MouseEvent, item: TocItem) {
  // 按住 Ctrl、⌘、Shift 等键点击时交给浏览器处理（比如在新标签页打开）
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  tocOpen.value = false
  skipReveal = true
  scrollToHeading(item.id)
  // activeId 的 watch 先于这里执行；高亮没变时也要把标记清掉
  nextTick(() => {
    skipReveal = false
  })
}

/** 让当前项留在卡片的可视区域里：只滚动目录列表自己，不带动页面 */
function revealActive(smooth: boolean) {
  const list = listRef.value
  if (!list || list.scrollHeight <= list.clientHeight) return
  const el = list.querySelector<HTMLElement>('.is-active')
  if (!el) return
  const top = el.offsetTop
  const bottom = top + el.offsetHeight
  const margin = 24
  if (top - margin >= list.scrollTop && bottom + margin <= list.scrollTop + list.clientHeight) return
  list.scrollTo({
    top: top - (list.clientHeight - el.offsetHeight) / 2,
    behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto'
  })
}

watch(activeId, () => {
  if (!skipReveal) nextTick(() => revealActive(true))
})
// 换了一篇文章：列表回到顶部
watch(
  items,
  () => {
    if (listRef.value) listRef.value.scrollTop = 0
  },
  { flush: 'post' }
)

/* ---------- 手机浮层：打开时把焦点移进来，Esc 关闭后还给原来的按钮 ---------- */
let returnFocus: HTMLElement | null = null

/** 浮层的底边放在右下角那一列悬浮按钮上方 10px；量不到时用样式里按 4 个按钮算好的默认值 */
const floatBottom = ref('')
function measureFloatBottom() {
  const side = document.querySelector<HTMLElement>('.blog-rightside')
  const height = side?.getBoundingClientRect().height ?? 0
  const bottom = side ? parseFloat(getComputedStyle(side).bottom) : NaN
  floatBottom.value = height && Number.isFinite(bottom) ? `${Math.round(bottom + height + 10)}px` : ''
}

watch(tocOpen, async (open) => {
  if (!open || !isFloating()) return
  measureFloatBottom()
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  await nextTick()
  const list = listRef.value
  if (!list) return
  revealActive(false)
  const target = list.querySelector<HTMLElement>('.is-active') ?? list.querySelector<HTMLElement>('a')
  target?.focus({ preventScroll: true })
})

function close() {
  const focusInside = Boolean(navRef.value?.contains(document.activeElement))
  tocOpen.value = false
  if (focusInside && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
  returnFocus = null
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && tocOpen.value) close()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <nav
    v-if="items.length"
    id="blog-post-toc"
    ref="navRef"
    class="blog-card blog-post-toc"
    :class="{ 'is-open': tocOpen }"
    :style="floatBottom ? { '--toc-float-bottom': floatBottom } : undefined"
    aria-labelledby="blog-post-toc-title"
  >
    <div class="blog-post-toc__head">
      <h2 id="blog-post-toc-title" class="blog-widget__title blog-post-toc__title">
        <Icon name="toc" :size="16" />
        <span>目录</span>
      </h2>
      <span class="blog-post-toc__pct" title="阅读进度"><span class="sr-only">阅读进度</span>{{ progress }}%</span>
      <button type="button" class="blog-post-toc__close" aria-label="关闭目录" @click="close">
        <Icon name="close" :size="18" />
      </button>
    </div>
    <!-- vp-raw：VitePress 的路由不接管这些 # 链接，滚动和地址栏由 useToc 处理 -->
    <ol ref="listRef" class="blog-post-toc__list vp-raw">
      <li v-for="item in items" :key="item.id">
        <a
          class="blog-post-toc__link"
          :class="{ 'is-active': item.id === activeId, 'is-sub': item.level > minLevel }"
          :href="`#${encodeURIComponent(item.id)}`"
          :title="item.text"
          :style="{ '--toc-indent': item.level - minLevel }"
          :aria-current="item.id === activeId ? 'location' : undefined"
          @click="onItemClick($event, item)"
        >{{ item.text }}</a>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.blog-post-toc {
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - var(--blog-nav-h) - 40px);
  padding: 16px 0 10px;
}
.blog-post-toc__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  padding: 0 20px;
}
.blog-post-toc__title {
  flex: 1;
  min-width: 0;
  margin: 0;
}
.blog-post-toc__pct {
  flex: none;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--blog-text-3);
}
.blog-post-toc__close {
  display: none;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: -10px -12px -10px -4px;
  border-radius: var(--blog-radius-sm);
  color: var(--blog-text-2);
  transition: color 0.2s;
}
.blog-post-toc__close:hover {
  color: var(--blog-accent);
}
.blog-post-toc__close:focus-visible {
  outline: 2px solid var(--blog-accent);
  outline-offset: -2px;
}

.blog-post-toc__list {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  padding: 2px 10px 2px 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--blog-border-strong) transparent;
}
.blog-post-toc__link {
  position: relative;
  display: block;
  padding: 5px 8px 5px calc(14px + var(--toc-indent, 0) * 14px);
  border-radius: 6px;
  font-size: 14px;
  line-height: 22px;
  color: var(--blog-text-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: color 0.2s, background-color 0.2s;
}
.blog-post-toc__link.is-sub {
  font-size: 13px;
}
/* 当前项左边的小指示条 */
.blog-post-toc__link::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 2px;
  width: 3px;
  height: 14px;
  margin-top: -7px;
  border-radius: 2px;
  background: var(--blog-accent);
  opacity: 0;
  transform: scaleY(0.3);
  transition: opacity 0.2s, transform 0.3s var(--blog-ease);
}
.blog-post-toc__link:hover {
  color: var(--blog-accent);
  background: var(--blog-accent-softer);
}
.blog-post-toc__link.is-active {
  color: var(--blog-accent);
}
.blog-post-toc__link.is-active::before {
  opacity: 1;
  transform: none;
}
/* 焦点框画在里面，免得被列表的滚动区域裁掉 */
.blog-post-toc__link:focus-visible {
  outline-offset: -2px;
}

/* 触屏：每一项至少 44px 高 */
@media (max-width: 900px), (pointer: coarse) {
  .blog-post-toc__link {
    padding-top: 11px;
    padding-bottom: 11px;
  }
}

/* ---------- 手机：浮在右下角悬浮按钮上方 ---------- */
@media (max-width: 900px) {
  .blog-post-toc {
    display: none;
    /* 悬浮按钮那一列：距底部 24px，4 个 44px 高的按钮，间距 6px；浮层再往上留 10px */
    --toc-float-bottom: calc(24px + 4 * 44px + 3 * 6px + 10px);
  }
  .blog-post-toc.is-open {
    display: flex;
    position: fixed;
    right: 12px;
    bottom: var(--toc-float-bottom);
    z-index: var(--blog-z-float);
    width: min(300px, calc(100vw - 24px));
    max-height: min(60vh, calc(100vh - var(--toc-float-bottom) - var(--blog-nav-h) - 12px));
    max-height: min(60dvh, calc(100dvh - var(--toc-float-bottom) - var(--blog-nav-h) - 12px));
    box-shadow: var(--blog-shadow-hover);
    transition: opacity 0.2s, transform 0.3s var(--blog-ease);
  }
  @starting-style {
    .blog-post-toc.is-open {
      opacity: 0;
      transform: translateY(8px);
    }
  }
  .blog-post-toc__close {
    display: grid;
  }
}
/* 横屏手机这类矮屏幕：按钮那一列占掉大半高度，浮层改放到按钮左边 */
@media (max-width: 900px) and (max-height: 560px) {
  .blog-post-toc.is-open {
    right: calc(12px + 44px + 10px);
    bottom: 24px;
    width: min(300px, calc(100vw - 78px));
    max-height: calc(100vh - var(--blog-nav-h) - 36px);
    max-height: calc(100dvh - var(--blog-nav-h) - 36px);
  }
}
</style>
