<script setup lang="ts">
/*
 * 看板娘：站在右下角悬浮按钮左边的 Live2D 小人（Live2D 官方示例角色桃濑日和），
 * 会打招呼、提醒休息，鼠标移到导航和按钮上时说两句，点她会做动作、说悄悄话。
 *
 * - 由 Live2dWidget.vue 在页面空闲后加载。模型和渲染代码都放在 docs/public/live2d/，不从别的网站加载
 * - 鼠标移到她身上，左边会出现「说句话」「隐藏」两个小按钮（触屏上一直显示）
 * - 系统开了“减少动态效果”时只显示一张不动的立绘：不做动作、不跟着鼠标转头，对话框也不晃
 * - away（屏幕太窄、阅读模式）时先躲起来，不画也不说话；回来后补上躲着时错过的休息提醒
 * 渲染在 stage.ts，什么时候说什么在 talk.ts，台词在 lines.ts。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useData } from 'vitepress'
import Icon from '../Icon.vue'
import type { ThemeConfig } from '../../types'
import { createStage, type HitBox, type Stage } from './stage'
import { lines, PRIORITY, startTalking } from './talk'

const props = defineProps<{
  /** 刚从「召唤看板娘」回来：说「我回来啦」，不再打招呼 */
  summoned?: boolean
  /** 暂时躲起来（屏幕太窄、阅读模式） */
  away?: boolean
}>()
const emit = defineEmits<{
  /** 点了「隐藏」，开始说再见；byKeyboard：是用键盘点的 */
  hide: [byKeyboard: boolean]
  /** 再见说完、退场动画播完，可以卸载了 */
  hidden: []
}>()

const GREETED_KEY = 'blog-live2d-greeted'

const { theme, isDark, site } = useData<ThemeConfig>()

/** loading：在后台加载，看不见；shown：显示着；leaving：正在退场；failed：加载失败，不显示 */
const phase = ref<'loading' | 'shown' | 'leaving' | 'failed'>('loading')
const still = ref(false)
const hitBox = ref<HitBox | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
/** 重试时换一个新的 canvas（旧的 WebGL 已经释放了，不能再用） */
const canvasKey = ref(0)
const tip = reactive({ text: '', id: 0, on: false })

const hoverStyle = computed(() => {
  const b = hitBox.value
  return b ? { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` } : undefined
})

let stage: Stage | null = null
let stopTalking: (() => void) | null = null
let disposed = false
let tipPriority = 0
let tipTimer = 0
/** 躲着的时候到了时间的休息提醒，回来后再说 */
let missedRest = false
const timers = new Set<number>()

function later(fn: () => void, ms: number) {
  const id = window.setTimeout(() => {
    timers.delete(id)
    fn()
  }, ms)
  timers.add(id)
}

/* ---------- 说话：正在说的话优先级更高时，新的话不打断它 ---------- */
function say(text: string, priority: number, ms = 4500) {
  if (!text || phase.value !== 'shown') return
  if (props.away) {
    if (text === lines.REST) missedRest = true
    return
  }
  if (tip.on && priority < tipPriority) return
  window.clearTimeout(tipTimer)
  tip.text = text
  tip.id++
  tip.on = true
  tipPriority = priority
  tipTimer = window.setTimeout(() => {
    tip.on = false
    tipPriority = 0
  }, ms)
}
function hush() {
  window.clearTimeout(tipTimer)
  tip.on = false
  tipPriority = 0
}

/* ---------- 加载 ---------- */
/** 加载失败（多半是网络断了一下）时，过一会儿再试一次 */
const RETRY_DELAY = 5000

function describe(err: unknown) {
  // fetch、import() 连不上（断网、连接中断）时是 TypeError
  if (err instanceof TypeError) return '模型或渲染代码下载失败'
  return err instanceof Error ? err.message : String(err)
}

async function start(attempt = 1) {
  try {
    if (!canvas.value) return
    const s = await createStage(canvas.value, {
      still: still.value,
      onHitBox: (box) => (hitBox.value = box)
    })
    if (disposed) {
      s.dispose()
      return
    }
    stage = s
    s.setActive(!props.away)
    await s.ready
    if (disposed) return
    phase.value = 'shown'
    stopTalking = startTalking({
      say,
      isDark: () => isDark.value,
      nav: theme.value.nav ?? [],
      base: site.value.base
    })
    if (props.summoned) {
      later(() => say(lines.SUMMONED, PRIORITY.greet, 5000), 600)
    } else if (!sessionFlag()) {
      // 同一个标签页里只打一次招呼，换页面、刷新不再打
      later(() => say(lines.greeting(), PRIORITY.greet, 6500), 600)
    }
  } catch (err) {
    if (disposed) return
    teardown()
    // 浏览器不支持 WebGL 2 时再试也没用
    if (attempt < 2 && !/WebGL/.test(describe(err))) {
      later(async () => {
        canvasKey.value++
        await nextTick()
        if (!disposed) start(attempt + 1)
      }, RETRY_DELAY)
      return
    }
    phase.value = 'failed'
    console.warn(`[看板娘] ${describe(err)}，先不显示了。`)
  }
}

/** 这个标签页里打过招呼没有；没有就记上 */
function sessionFlag() {
  try {
    if (sessionStorage.getItem(GREETED_KEY)) return true
    sessionStorage.setItem(GREETED_KEY, '1')
  } catch {
    /* 浏览器禁用了存储，就每次都打招呼 */
  }
  return false
}

function teardown() {
  stopTalking?.()
  stopTalking = null
  stage?.dispose()
  stage = null
  hitBox.value = null
  hush()
}

/* ---------- 点她、说句话、隐藏 ---------- */
/*
 * 手机上（屏幕宽度 900px 以下）她平时往下躲，只露出头和肩膀，「说句话」「隐藏」也收着，少挡住页面。
 * 点她一下：站起来、说句话、露出两个小按钮，过一会儿没再点她就又躲下去。
 */
const PEEK_MS = 6000
const peekOpen = ref(false)
let peekTimer = 0
let narrowQuery: MediaQueryList | null = null
const narrow = ref(false)
const onNarrow = () => {
  narrow.value = narrowQuery!.matches
  if (!narrow.value) closePeek()
}
function openPeek() {
  peekOpen.value = true
  window.clearTimeout(peekTimer)
  peekTimer = window.setTimeout(closePeek, PEEK_MS)
}
function closePeek() {
  window.clearTimeout(peekTimer)
  peekOpen.value = false
}

function poke() {
  if (narrow.value) openPeek()
  stage?.tap()
  say(lines.pick(lines.POKE), PRIORITY.poke)
}

/** 读屏软件要念的话：只有用「说句话」按钮时才念，别的时候她说的话只是装饰 */
const announce = ref('')

function chat() {
  if (narrow.value) openPeek()
  const text = lines.pick(lines.CHAT)
  say(text, PRIORITY.chat, 5500)
  announce.value = tip.text === text ? text : ''
}

/** 先说再见，说完再退场，退场动画播完通知外面卸载 */
function hide(e: MouseEvent) {
  if (phase.value !== 'shown') return
  // 用键盘点的（detail 为 0）：收起后把焦点交给「召唤看板娘」，不然焦点会丢到页面最前面
  emit('hide', e.detail === 0)
  say(lines.BYE, PRIORITY.bye, 2400)
  stopTalking?.()
  stopTalking = null
  later(
    () => {
      hush()
      phase.value = 'leaving'
      later(() => emit('hidden'), still.value ? 250 : 800)
    },
    still.value ? 1400 : 2000
  )
}

/*
 * ---------- 鼠标在她身上时 ----------
 * tools：左边的「说句话」「隐藏」露出来（鼠标在她身上或者在这两个按钮上）。
 * yielding：鼠标下面、她身后有能点的东西（文章目录、侧栏链接、按钮）时，她变淡，点击穿过她点到后面的东西。
 * 两样都按鼠标位置算，不用 CSS 的 :hover：她让开的时候鼠标其实在后面的链接上，:hover 就不灵了。
 */
const INTERACTIVE =
  'a[href], button, input, select, textarea, summary, label, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])'
const hoverEl = ref<HTMLElement | null>(null)
const toolsEl = ref<HTMLElement | null>(null)
const yielding = ref(false)
const toolsOpen = ref(false)
let pointerX = NaN
let pointerY = NaN
let checkQueued = false

/** 她身后（鼠标下面第一个不属于她的元素）是能点的东西，或者在能滚动的列表（文章目录）里 */
function clickableBehind(x: number, y: number) {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.closest('.blog-l2d')) continue
    if (el.closest(INTERACTIVE)) return true
    for (let p: Element | null = el; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return true
    }
    return false
  }
  return false
}
function within(el: HTMLElement | null, pad = 0) {
  if (!el) return false
  const r = el.getBoundingClientRect()
  return pointerX >= r.left - pad && pointerX <= r.right + pad && pointerY >= r.top - pad && pointerY <= r.bottom + pad
}
function checkBehind() {
  checkQueued = false
  if (!hoverEl.value || phase.value !== 'shown' || props.away || Number.isNaN(pointerX)) {
    yielding.value = false
    toolsOpen.value = false
    return
  }
  const onTools = within(toolsEl.value, 6)
  const onBody = within(hoverEl.value)
  toolsOpen.value = onTools || onBody
  // 让开以后，鼠标还在她身上就一直让着（在目录的两行之间移动时不会一闪一闪）
  yielding.value = onBody && !onTools && (yielding.value || clickableBehind(pointerX, pointerY))
}
/** 一帧最多查一次 */
function queueCheck() {
  if (checkQueued) return
  checkQueued = true
  requestAnimationFrame(checkBehind)
}
function onPointerMove(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  pointerX = e.clientX
  pointerY = e.clientY
  queueCheck()
}
function onMouseOut(e: MouseEvent) {
  if (e.relatedTarget) return
  pointerX = pointerY = NaN
  queueCheck()
}
/** 页面或者目录滚动了，她身后的东西就变了 */
function onScroll() {
  if (!Number.isNaN(pointerX)) queueCheck()
}

/* ---------- 减少动态效果、躲起来 ---------- */
let reduceQuery: MediaQueryList | null = null
const onReduce = () => {
  still.value = reduceQuery!.matches
  stage?.setStill(still.value)
}

watch(
  () => props.away,
  (away) => {
    stage?.setActive(!away)
    if (away) {
      hush()
    } else if (missedRest && phase.value === 'shown') {
      missedRest = false
      later(() => say(lines.REST, PRIORITY.rest, 9000), 900)
    }
  }
)

onMounted(() => {
  reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  still.value = reduceQuery.matches
  reduceQuery.addEventListener('change', onReduce)
  narrowQuery = window.matchMedia('(max-width: 900px)')
  narrow.value = narrowQuery.matches
  narrowQuery.addEventListener('change', onNarrow)
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  document.addEventListener('mouseout', onMouseOut, { passive: true })
  // 用捕获：目录、代码块这些里面的滚动也算
  window.addEventListener('scroll', onScroll, { passive: true, capture: true })
  start()
})

onBeforeUnmount(() => {
  disposed = true
  reduceQuery?.removeEventListener('change', onReduce)
  narrowQuery?.removeEventListener('change', onNarrow)
  window.clearTimeout(peekTimer)
  window.removeEventListener('pointermove', onPointerMove)
  document.removeEventListener('mouseout', onMouseOut)
  window.removeEventListener('scroll', onScroll, { capture: true })
  for (const id of timers) window.clearTimeout(id)
  timers.clear()
  teardown()
})
</script>

<template>
  <div
    v-if="phase !== 'failed'"
    class="blog-l2d"
    :class="{
      'is-shown': phase === 'shown' && !away,
      'is-still': still,
      'is-yielding': yielding,
      'is-tools-open': toolsOpen,
      'is-peek-open': peekOpen
    }"
  >
    <p :key="tip.id" class="blog-l2d__tip" :class="{ 'is-on': tip.on }" aria-hidden="true">{{ tip.text }}</p>
    <canvas id="live2d" :key="canvasKey" ref="canvas" class="blog-l2d__canvas" aria-hidden="true" />
    <div v-if="hoverStyle && phase === 'shown'" ref="hoverEl" class="blog-l2d__hover" :style="hoverStyle">
      <!-- 点她：鼠标、手指用；键盘可以用旁边的「说句话」 -->
      <button type="button" class="blog-l2d__body" tabindex="-1" aria-hidden="true" @click="poke" />
      <div ref="toolsEl" class="blog-l2d__tools">
        <button type="button" class="blog-l2d__tool" title="说句话" aria-label="让看板娘说句话" @click="chat">
          <Icon name="comment" :size="16" />
        </button>
        <button type="button" class="blog-l2d__tool" title="隐藏看板娘" aria-label="隐藏看板娘" @click="hide">
          <Icon name="eye-off" :size="16" />
        </button>
      </div>
    </div>
    <p class="sr-only" role="status">{{ announce }}</p>
  </div>
</template>

<style>
/*
 * 位置：右下角悬浮按钮（right 16px，宽 40px）的左边，再空 8px；画布底边贴着屏幕底边，只露出头顶到大腿。
 * 左下角是音乐播放器，不放那边。层级比播放器、悬浮按钮低一层：窄屏上播放器展开时盖在她上面，按钮照样能点。
 * 画布是透明的，除了她的头和身体，其余地方点击都会穿过去。
 */
.blog-l2d {
  --l2d-size: 260px;
  /* 头顶离画布顶边的距离，占画布的比例（和 stage.ts 的 HEAD_GAP 一致） */
  --l2d-head: 0.06;
  position: fixed;
  right: 64px;
  bottom: 0;
  z-index: calc(var(--blog-z-float) - 1);
  width: var(--l2d-size);
  height: var(--l2d-size);
  pointer-events: none;
  opacity: 0;
  visibility: hidden;
  transform: translateY(32px);
  transition: opacity 0.5s ease, transform 0.8s var(--blog-ease), visibility 0s 0.8s;
}
.blog-l2d.is-shown {
  opacity: 1;
  visibility: visible;
  transform: none;
  transition: opacity 0.6s ease, transform 0.8s var(--blog-ease), visibility 0s;
}
.blog-l2d__canvas {
  display: block;
  width: 100%;
  height: 100%;
  transition: opacity 0.2s ease;
}
/* 身后有能点的东西时让开：变淡，点击穿过她 */
.blog-l2d.is-yielding .blog-l2d__canvas {
  opacity: 0.22;
}

/* ---------- 对话框：在头顶上，颜色跟着明暗模式变 ---------- */
.blog-l2d__tip {
  position: absolute;
  left: 50%;
  bottom: calc(100% - var(--l2d-size) * var(--l2d-head) + 12px);
  width: max-content;
  max-width: min(240px, calc(100vw - 32px));
  margin: 0;
  padding: 9px 14px;
  border: 1px solid var(--blog-border-glow);
  border-radius: var(--blog-radius-sm);
  background: color-mix(in srgb, var(--blog-card) 96%, transparent);
  color: var(--blog-text);
  box-shadow: var(--blog-shadow);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  font-size: 13.5px;
  line-height: 1.65;
  text-align: center;
  /* 两行时上下两行差不多长，不会剩一两个字单独一行 */
  text-wrap: balance;
  overflow-wrap: anywhere;
  pointer-events: none;
  opacity: 0;
  translate: -50% 0;
  transition: opacity 0.3s ease;
}
.blog-l2d__tip::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 100%;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border: 1px solid var(--blog-border-glow);
  border-width: 0 1px 1px 0;
  background: inherit;
  rotate: 45deg;
}
.blog-l2d__tip.is-on {
  opacity: 1;
  animation: blog-l2d-pop 0.35s var(--blog-ease), blog-l2d-float 3.2s ease-in-out 0.35s infinite;
}
@keyframes blog-l2d-pop {
  from {
    opacity: 0;
    translate: -50% 6px;
  }
}
/* 手机上对话框靠右对齐，没有 -50% 的平移，出现时只往上浮一点 */
@keyframes blog-l2d-pop-m {
  from {
    opacity: 0;
    translate: 0 6px;
  }
}
@keyframes blog-l2d-float {
  50% {
    transform: translateY(-3px);
  }
}

/* ---------- 头和身体（点她）、旁边的小按钮 ---------- */
.blog-l2d__hover {
  position: absolute;
  pointer-events: none;
}
.blog-l2d__body {
  position: absolute;
  inset: 0;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  -webkit-tap-highlight-color: transparent;
}
/* 平时看不见、点不到；鼠标移到她身上，或者用 Tab 选到按钮时出来 */
.blog-l2d__tools {
  position: absolute;
  right: calc(100% - 6px);
  top: 18%;
  display: flex;
  flex-direction: column;
  gap: 6px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.25s ease;
}
.blog-l2d.is-tools-open .blog-l2d__tools,
.blog-l2d__tools:focus-within {
  opacity: 1;
  pointer-events: auto;
}
/* 让开时只是身体不接点击，旁边的小按钮照样能点 */
.blog-l2d.is-yielding .blog-l2d__body {
  pointer-events: none;
}
.blog-l2d__tool {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--blog-border-strong);
  border-radius: 50%;
  background: color-mix(in srgb, var(--blog-card) 92%, transparent);
  color: var(--blog-text-2);
  box-shadow: var(--blog-shadow);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  transition: color 0.2s, border-color 0.2s;
}
.blog-l2d__tool:hover,
.blog-l2d__tool:focus-visible {
  color: var(--blog-accent);
  border-color: var(--blog-border-glow);
}
.blog-l2d__tool:focus-visible {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}

@media (min-width: 1440px) {
  .blog-l2d {
    --l2d-size: 300px;
  }
}
/* 没有鼠标的设备：小按钮加大到 44px 好点；电脑屏幕的触屏上一直显示 */
@media (hover: none) {
  .blog-l2d__tools {
    right: calc(100% + 2px);
    top: 8%;
    opacity: 1;
    pointer-events: auto;
  }
  .blog-l2d__tool {
    width: 44px;
    height: 44px;
  }
}
/*
 * 手机（blog.config.ts 里 live2d.mobile 为 true 时才会显示）：小一点；对话框不超出屏幕左边。
 * 平时往下躲，只露出头和肩膀（--l2d-peek 是露出来的高度），两个小按钮收着；
 * 点她以后（is-peek-open）站起来、露出小按钮，过一会儿再躲下去。
 */
@media (max-width: 900px) {
  /* 往右挪一点：首页横幅正中间底下的「向下滚动」箭头不被她挡住；她身体右边离悬浮按钮还有 40px 左右 */
  .blog-l2d {
    --l2d-size: 170px;
    --l2d-peek: 74px;
    right: 44px;
  }
  /* 选择器写得具体一些：减少动态效果时的 .is-still 也不能把她顶回原位。鼠标移到她身上（窄的电脑窗口）也站起来 */
  .blog-l2d.is-shown:not(.is-peek-open):not(.is-tools-open) {
    transform: translateY(calc(var(--l2d-size) - var(--l2d-peek)));
  }
  /*
   * 对话框靠右对齐，右边离她的右边 30px，不伸到右边那列悬浮按钮下面（居中的话长一点的话会被按钮挡住几个字）。
   * 小尖角挪到她头顶的位置：画布宽的一半减去这 30px
   */
  .blog-l2d__tip {
    left: auto;
    right: 30px;
    translate: none;
    min-width: 96px;
    max-width: min(200px, calc(100vw - 104px));
    font-size: 13px;
  }
  .blog-l2d__tip.is-on {
    animation: blog-l2d-pop-m 0.35s var(--blog-ease), blog-l2d-float 3.2s ease-in-out 0.35s infinite;
  }
  .blog-l2d__tip::after {
    left: auto;
    right: calc(var(--l2d-size) / 2 - 30px - 5px);
    margin: -5px 0 0;
  }
  .blog-l2d .blog-l2d__tools {
    opacity: 0;
    pointer-events: none;
  }
  .blog-l2d.is-peek-open .blog-l2d__tools,
  .blog-l2d .blog-l2d__tools:focus-within {
    opacity: 1;
    pointer-events: auto;
  }
}

/* 减少动态效果：不滑进滑出，只淡入淡出；对话框不晃 */
.blog-l2d.is-still {
  transform: none;
  transition: opacity 0.2s ease, visibility 0s 0.2s;
}
.blog-l2d.is-still.is-shown {
  transition: opacity 0.2s ease, visibility 0s;
}
.blog-l2d.is-still .blog-l2d__tip.is-on {
  animation: none;
}
@media (prefers-reduced-motion: reduce) {
  .blog-l2d {
    transform: none;
    transition: opacity 0.2s ease, visibility 0s 0.2s;
  }
  .blog-l2d.is-shown {
    transition: opacity 0.2s ease, visibility 0s;
  }
  .blog-l2d__tip.is-on {
    animation: none;
  }
}

@media print {
  .blog-l2d {
    display: none !important;
  }
}
</style>
