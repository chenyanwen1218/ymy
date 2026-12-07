<script setup lang="ts">
/*
 * 在网页上显示一页手写（访客看的）。笔记本和文章里都按这个来接：
 *
 *   <InkViewer
 *     svg="/ink/drawings/k3j9x2ab.svg"       // 不带网站前缀
 *     preview="/ink/drawings/k3j9x2ab.jpg"   // 位图，SVG 加载出来之前（或加载失败时）先显示它
 *     :width="1414" :height="1000"           // 页面大小（页面单位），用来先占好位置，不跳
 *     alt="手写：闭包的笔记"
 *   />
 *
 * svg、preview 可以是网站上的路径（/ 开头，不带网站前缀，可以带 ?v= 之类的参数，这里加上前缀），
 * 也可以是 blob:、data:、https:（例如 raw.githubusercontent.com）的地址，原样用。
 * SVG 里插的图片只认网站上的 /ink/images/… （见 svg.ts）。
 *
 * - 先按 width、height 的比例占好位置，显示位图；滚到附近才去取 SVG，检查一遍（去掉脚本这些）再放进页面，矢量的，放大也清楚。
 *   SVG 取不到或者不对，就一直显示位图
 * - 胶带点一下（或者 Tab 过去按回车、空格）揭开，再点一下盖回去；有胶带时下面有「全部揭开 / 全部盖上」
 * - 「放大」全屏看：双指缩放、拖动，电脑上滚轮缩放、按住拖动，Esc 或右上角关掉；胶带在那里也能点
 * - 纸在深色模式下也是浅色的（是纸），四周一圈淡淡的边和阴影，放在深色底上也清楚
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter, withBase, type Router } from 'vitepress'
import Eye from 'lucide-vue-next/dist/esm/icons/eye.js'
import EyeOff from 'lucide-vue-next/dist/esm/icons/eye-off.js'
import Maximize2 from 'lucide-vue-next/dist/esm/icons/maximize-2.js'
import { applyTapes, instanceOf, loadInkSvg, preloadImages, tapeAt, type InkSvg } from './svg'
import { bindBackButton } from './history'
import InkZoom from './InkZoom.vue'
import './tapes.css'

const props = defineProps<{
  svg: string
  preview: string
  width: number
  height: number
  alt?: string
}>()

/** 按返回键关全屏时要用（见 history.ts）；不在 VitePress 的页面里（例如测试页）就没有 */
let router: Router | undefined
try {
  router = useRouter()
} catch {
  router = undefined
}

const label = computed(() => props.alt?.trim() || '手写')
const ratio = computed(() => (props.width > 0 && props.height > 0 ? props.width / props.height : 1414 / 1000))
/** 网站上的路径（/ 开头）加上网站前缀；blob:、data:、https: 之类的地址原样用 */
function siteUrl(url: string): string {
  return url.startsWith('/') && !url.startsWith('//') ? withBase(url) : url
}
const previewSrc = computed(() => siteUrl(props.preview))

const root = ref<HTMLElement>()
const host = ref<HTMLElement>()
const zoomBtn = ref<HTMLButtonElement>()
/** 检查过的 SVG（不在页面上，放进页面的是它的复制品） */
const source = shallowRef<InkSvg | null>(null)
/** SVG 已经放进页面（位图可以拿掉了） */
const inlined = ref(false)
const tapes = ref<string[]>([])
/** 揭开了的胶带 */
const revealed = ref<string[]>([])
const allOpen = computed(() => tapes.value.length > 0 && tapes.value.every((id) => revealed.value.includes(id)))
const zoomOpen = ref(false)

let disposed = false
let token = 0
let observer: IntersectionObserver | null = null

async function load() {
  const my = ++token
  try {
    const parsed = await loadInkSvg(siteUrl(props.svg), withBase)
    if (!parsed || my !== token || disposed) return
    // 里面插的图片先加载好再换上去，免得纸先出来、图片晚一步
    await preloadImages(parsed.images)
    if (my !== token || disposed || !host.value) return
    const el = instanceOf(parsed, label.value)
    revealed.value = revealed.value.filter((id) => parsed.tapes.includes(id))
    applyTapes(el, new Set(revealed.value))
    host.value.replaceChildren(el)
    source.value = parsed
    tapes.value = parsed.tapes
    inlined.value = true
  } catch (err) {
    if (import.meta.env.DEV) console.warn('[ink] 手写的 SVG 没加载出来，先显示位图', err)
  }
}

/** 滚到附近再加载（没有 IntersectionObserver 的浏览器直接加载） */
function watchVisible() {
  observer?.disconnect()
  observer = null
  if (typeof IntersectionObserver === 'undefined' || !root.value) {
    void load()
    return
  }
  observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      observer?.disconnect()
      observer = null
      void load()
    },
    { rootMargin: '600px 0px' }
  )
  observer.observe(root.value)
}

/* ---------- 胶带 ---------- */

function toggle(id: string) {
  revealed.value = revealed.value.includes(id) ? revealed.value.filter((x) => x !== id) : [...revealed.value, id]
}
function toggleAll() {
  revealed.value = allOpen.value ? [] : [...tapes.value]
}
watch(revealed, (list) => applyTapes(host.value?.firstElementChild, new Set(list)))

function onClick(e: MouseEvent) {
  const id = tapeAt(e.target)
  if (id) toggle(id)
}
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  const id = tapeAt(e.target)
  if (!id) return
  e.preventDefault()
  if (!e.repeat) toggle(id)
}

/* ---------- 全屏 ---------- */

let unbindBack: ((goBack?: boolean) => void) | null = null

function openZoom() {
  if (zoomOpen.value) return
  zoomOpen.value = true
  // 按手机的返回键只关全屏
  unbindBack = bindBackButton(() => {
    unbindBack = null
    closeZoom()
  }, router)
}
function closeZoom() {
  if (!zoomOpen.value) return
  zoomOpen.value = false
  unbindBack?.()
  unbindBack = null
  nextTick(() => zoomBtn.value?.focus({ preventScroll: true }))
}

/* ---------- 换一页（笔记本里翻页时 props 会变） ---------- */

watch(
  () => [props.svg, props.preview] as const,
  () => {
    token++
    source.value = null
    inlined.value = false
    tapes.value = []
    revealed.value = []
    host.value?.replaceChildren()
    if (!disposed) watchVisible()
  }
)
watch(label, (text) => host.value?.firstElementChild?.setAttribute('aria-label', text))

onMounted(watchVisible)

onBeforeUnmount(() => {
  disposed = true
  observer?.disconnect()
  observer = null
  // 页面正在换走：只解除返回键的监听，不再退一步
  unbindBack?.(false)
  unbindBack = null
})
</script>

<template>
  <div ref="root" class="ink-viewer" :style="{ '--ink-ratio': ratio }">
    <div class="ink-viewer__inner">
      <div class="ink-viewer__page">
        <img
          v-if="!inlined"
          class="ink-viewer__preview"
          :src="previewSrc"
          :width="width"
          :height="height"
          :alt="label"
          loading="lazy"
          decoding="async"
        />
        <div ref="host" class="ink-viewer__svg" :class="{ 'is-on': inlined }" @click="onClick" @keydown="onKeydown" />
      </div>
      <div class="ink-viewer__bar">
        <button v-if="tapes.length" type="button" class="ink-viewer__btn" :class="{ 'is-on': allOpen }" @click="toggleAll">
          <component :is="allOpen ? EyeOff : Eye" :size="15" aria-hidden="true" />
          <span>{{ allOpen ? '全部盖上' : '全部揭开' }}</span>
        </button>
        <button ref="zoomBtn" type="button" class="ink-viewer__btn" :aria-label="`放大看：${label}`" title="全屏放大看" @click="openZoom">
          <Maximize2 :size="15" aria-hidden="true" />
          <span>放大</span>
        </button>
      </div>
    </div>
    <Teleport v-if="zoomOpen" to="body">
      <InkZoom
        :source="source"
        :preview="previewSrc"
        :width="width"
        :height="height"
        :label="label"
        :tapes="tapes"
        :revealed="revealed"
        @toggle="toggle"
        @all="toggleAll"
        @close="closeZoom"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.ink-viewer {
  display: block;
  width: 100%;
}
/*
 * 竖着的页面别太高：最多和屏幕差不多高（86% 屏幕高），宽度跟着缩，居中。
 * 外面想让它铺满宽度（例如笔记本里已经有一张纸的框），在外层元素上设 --ink-width: 100%
 */
.ink-viewer__inner {
  width: var(--ink-width, min(100%, calc(86vh * var(--ink-ratio))));
  margin: 0 auto;
}
@supports (height: 1svh) {
  .ink-viewer__inner {
    width: var(--ink-width, min(100%, calc(86svh * var(--ink-ratio))));
  }
}
.ink-viewer__page {
  position: relative;
  aspect-ratio: var(--ink-ratio);
  overflow: hidden;
  border-radius: 6px;
  background: #fbfaf9;
  box-shadow: 0 0 0 1px rgba(64, 35, 52, 0.07), 0 2px 6px rgba(150, 60, 100, 0.06), 0 10px 28px rgba(150, 60, 100, 0.08);
}
/* 深色模式下纸还是浅色的：多一圈浅色的细边，阴影深一些 */
.dark .ink-viewer__page {
  box-shadow: 0 0 0 1px rgba(255, 235, 245, 0.14), 0 12px 32px rgba(0, 0, 0, 0.5);
}
/* 正文里的 img 有外边距和圆角（.vp-doc img），这里不要 */
.ink-viewer__preview {
  display: block;
  width: 100%;
  height: 100%;
  margin: 0;
  border-radius: 0;
  object-fit: contain;
}
.ink-viewer__svg {
  position: absolute;
  inset: 0;
  /* 快速点两下胶带（揭开再盖上）时手机不要把网页放大；双指缩放网页照常 */
  touch-action: manipulation;
}
.ink-viewer__svg:not(.is-on) {
  pointer-events: none;
}
.ink-viewer__svg :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}

.ink-viewer__bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}
.ink-viewer__btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--blog-border-strong);
  border-radius: 999px;
  background: var(--blog-card);
  color: var(--blog-text-2);
  font-family: var(--blog-font);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
}
.ink-viewer__btn:hover {
  border-color: var(--blog-accent);
  color: var(--blog-accent);
}
.ink-viewer__btn:focus-visible {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}
.ink-viewer__btn.is-on {
  border-color: transparent;
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
}
/* 触屏上按钮看起来不变大，但能点的地方撑到 44px 高 */
@media (pointer: coarse) {
  .ink-viewer__bar {
    gap: 10px;
  }
  .ink-viewer__btn::after {
    content: '';
    position: absolute;
    inset: -7px -2px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .ink-viewer__btn {
    transition: color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
  }
}
</style>
