<script setup lang="ts">
/*
 * 首页横幅。
 * 第 1 页：整屏大图，站名 + 打字机效果的副标题 + 社交图标，底部箭头滚到正文。
 * 第 2 页起：和其他页面一样高的横幅，显示站名和「第 N 页」。
 *
 * 打字效果只在浏览器里跑（onMounted 之后），构建时渲染的是空行 + 光标，两边第一次渲染一致。
 * 副标题的高度按最长的一句预留，打字、删字时下面的图标不会上下跳。
 *
 * 有横幅视频（bannerVideo）时：先显示静态图（banner，视频的第一帧），视频能播放了再淡入盖上去。
 * 视频只在浏览器里加载；开了「减少动态效果」、手机开了省流量模式时不放视频，只显示静态图；
 * 横幅滚出屏幕、切到别的标签页时暂停。
 */
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Icon from '../Icon.vue'
import SocialLinks from '../aside/SocialLinks.vue'
import { useBlogConfig, useHomePagination, link } from '../../composables/useBlog'
import { prefersReducedMotion } from '../../composables/useUi'

// 樱花花瓣只在浏览器里需要，按需加载
const SakuraPetals = defineAsyncComponent(() => import('../effects/SakuraPetals.vue'))

const theme = useBlogConfig()
const { current } = useHomePagination()
const isFirst = computed(() => current.value <= 1)
/** 横幅图片显示哪一部分（blog.config.ts 的 bannerPosition） */
const imgStyle = computed(() => (theme.value.bannerPosition ? { objectPosition: theme.value.bannerPosition } : undefined))
/** 亮图用深色字，站名放下方时不挡住图片中间的人脸（blog.config.ts 的 bannerTone、bannerText） */
const bannerClass = computed(() => ({
  'is-light': theme.value.bannerTone === 'light',
  'is-text-bottom': theme.value.bannerText === 'bottom',
  // 整站背景：横幅本身是透明的，透出后面固定的背景（图片和视频由 SiteBackground 负责）
  'is-site-bg': !!theme.value.siteBackground
}))

/* ---------- 横幅视频 ---------- */
const videoEl = ref<HTMLVideoElement | null>(null)
/** 要不要放视频：只在浏览器里决定，构建时渲染的页面里没有视频，两边第一次渲染一致 */
const videoOn = ref(false)
/** 视频真的开始播放了：这时才淡入，盖住下面的静态图 */
const playing = ref(false)
let inView = true
let io: IntersectionObserver | null = null
let mqReduce: MediaQueryList | null = null

function canUseVideo() {
  if (!theme.value.bannerVideo || theme.value.siteBackground || !isFirst.value || prefersReducedMotion()) return false
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return !conn?.saveData
}
function updateVideo() {
  videoOn.value = canUseVideo()
  if (!videoOn.value) playing.value = false
}
/** 看得见就播放，看不见（滚出屏幕、切到别的标签页）就暂停 */
function syncPlayback() {
  const v = videoEl.value
  if (!v) return
  if (inView && !document.hidden) v.play().catch(() => {})
  else v.pause()
}
watch(videoEl, (v) => {
  io?.disconnect()
  io = null
  if (!v) return
  v.muted = true
  io = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting
    syncPlayback()
  })
  io.observe(v)
  syncPlayback()
})
function onVideoError() {
  // 视频加载失败就一直显示静态图
  videoOn.value = false
  playing.value = false
}

onMounted(() => {
  mqReduce = matchMedia('(prefers-reduced-motion: reduce)')
  mqReduce.addEventListener('change', updateVideo)
  document.addEventListener('visibilitychange', syncPlayback)
  updateVideo()
})
watch([isFirst, () => theme.value.bannerVideo], updateVideo)
onBeforeUnmount(() => {
  io?.disconnect()
  mqReduce?.removeEventListener('change', updateVideo)
  document.removeEventListener('visibilitychange', syncPlayback)
})

const root = ref<HTMLElement | null>(null)
const subtitles = computed(() =>
  (Array.isArray(theme.value.subtitles) ? theme.value.subtitles : []).map((s) => String(s).trim()).filter(Boolean)
)

/* ---------- 打字机 ---------- */
const TYPE_MS = 130
const DELETE_MS = 55
const HOLD_MS = 2200
const GAP_MS = 500
const START_MS = 400

const typed = ref('')
/** 正在打字或删字：光标常亮；停下来时光标闪烁 */
const busy = ref(false)
/** 开了「减少动态效果」：直接显示第一句，不显示光标 */
const reduced = ref(false)

let timer: ReturnType<typeof setTimeout> | undefined
let run = 0

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms)
  })
}

async function play(list: string[], id: number) {
  await wait(START_MS)
  for (let i = 0; id === run; i = (i + 1) % list.length) {
    const chars = Array.from(list[i])
    busy.value = true
    for (let n = 1; n <= chars.length; n++) {
      typed.value = chars.slice(0, n).join('')
      await wait(TYPE_MS)
      if (id !== run) return
    }
    busy.value = false
    // 只有一句时打完就停在那里
    if (list.length < 2) return
    await wait(HOLD_MS)
    if (id !== run) return
    busy.value = true
    for (let n = chars.length - 1; n >= 0; n--) {
      typed.value = chars.slice(0, n).join('')
      await wait(DELETE_MS)
      if (id !== run) return
    }
    busy.value = false
    await wait(GAP_MS)
  }
}

function stop() {
  run++
  clearTimeout(timer)
  busy.value = false
}

function start() {
  stop()
  const list = subtitles.value
  if (!list.length) return
  if (prefersReducedMotion()) {
    reduced.value = true
    typed.value = list[0]
    return
  }
  reduced.value = false
  typed.value = ''
  play(list, run)
}

onMounted(() => {
  if (isFirst.value) start()
})
// 首页和 /page/n 之间切换时横幅组件不会重新创建，这里跟着开关
watch(isFirst, (first) => (first ? start() : stop()))
watch(subtitles, () => isFirst.value && start())
onBeforeUnmount(stop)

/* ---------- 向下箭头 ---------- */
function scrollToMain() {
  const banner = root.value
  if (!banner) return
  // 滚到横幅下沿，也就是正文区的开头
  const top = banner.getBoundingClientRect().bottom + window.scrollY
  window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  // 键盘用户接着按 Tab 就从正文开始
  document.getElementById('main')?.focus({ preventScroll: true })
}
</script>

<template>
  <div v-if="isFirst" ref="root" class="blog-banner home-banner" :class="bannerClass">
    <img v-if="!theme.siteBackground" class="blog-banner__img" :src="link.asset(theme.banner)" :style="imgStyle" alt="" fetchpriority="high" decoding="async" />
    <video
      v-if="videoOn && theme.bannerVideo"
      ref="videoEl"
      class="blog-banner__img home-banner__video"
      :class="{ 'is-playing': playing }"
      :style="imgStyle"
      :src="link.asset(theme.bannerVideo)"
      :poster="link.asset(theme.banner)"
      muted
      autoplay
      loop
      playsinline
      preload="auto"
      disablepictureinpicture
      aria-hidden="true"
      tabindex="-1"
      @playing="playing = true"
      @error="onVideoError"
    />
    <ClientOnly>
      <SakuraPetals v-if="theme.effects?.bannerPetals !== false" mode="banner" />
    </ClientOnly>
    <div class="blog-banner__inner home-banner__inner">
      <h1 class="home-banner__title">{{ theme.title }}</h1>

      <p v-if="subtitles.length" class="home-banner__subtitle">
        <span class="home-banner__line is-sizer" aria-hidden="true">
          <span v-for="(s, i) in subtitles" :key="i">{{ s }}<span class="home-banner__cursor" /></span>
        </span>
        <span class="home-banner__line" aria-hidden="true">{{ typed }}<span v-if="!reduced" class="home-banner__cursor" :class="{ 'is-busy': busy }" /></span>
        <span class="sr-only">{{ subtitles[0] }}</span>
      </p>

      <SocialLinks class="home-banner__social" variant="banner" :size="22" />
    </div>

    <button type="button" class="home-banner__down" aria-label="向下滚动到文章列表" title="看文章" @click="scrollToMain">
      <span class="home-banner__down-icon"><Icon name="chevron-down" :size="30" /></span>
    </button>
  </div>

  <div v-else class="blog-banner blog-page-header home-banner is-compact" :class="bannerClass">
    <img v-if="!theme.siteBackground" class="blog-banner__img" :src="link.asset(theme.banner)" :style="imgStyle" alt="" fetchpriority="high" decoding="async" />
    <div class="blog-banner__inner">
      <h1 class="blog-page-header__title">{{ theme.title }}</h1>
      <p class="home-banner__page">第 {{ current }} 页</p>
    </div>
  </div>
</template>

<style scoped>
/* ---------- 第 1 页：整屏 ---------- */
.home-banner:not(.is-compact) {
  height: 100vh;
  height: 100dvh;
  min-height: 440px;
  padding: var(--blog-nav-h) 0 76px;
}
/* 文字和箭头盖在花瓣上面 */
.home-banner__inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.home-banner__title {
  max-width: 100%;
  min-width: 0;
  margin: 0;
  font-family: var(--blog-font-display);
  font-size: clamp(40px, 6.6vw, 76px);
  font-weight: 400;
  line-height: 1.2;
  letter-spacing: 0.1em;
  overflow-wrap: anywhere;
  text-shadow: 0 2px 18px color-mix(in srgb, var(--blog-image-fallback) 60%, transparent);
}

.home-banner__subtitle {
  display: grid;
  width: 100%;
  margin-top: 14px;
  font-family: var(--blog-font-display);
  font-size: clamp(18px, 2.4vw, 24px);
  line-height: 1.6;
  letter-spacing: 0.08em;
  color: var(--blog-on-image);
  text-shadow: 0 1px 10px color-mix(in srgb, var(--blog-image-fallback) 70%, transparent);
}
/* 看得见的那一行和「量尺寸」的那一行叠在同一格里，高度取最长的一句 */
.home-banner__line {
  grid-area: 1 / 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.home-banner__line.is-sizer {
  display: grid;
  visibility: hidden;
}
.home-banner__line.is-sizer > span {
  grid-area: 1 / 1;
}

.home-banner__cursor {
  display: inline-block;
  width: 2px;
  height: 1.15em;
  margin-left: 3px;
  vertical-align: -0.2em;
  border-radius: 1px;
  background: currentColor;
  animation: home-banner-blink 1s step-end infinite;
}
.home-banner__cursor.is-busy,
.is-sizer .home-banner__cursor {
  animation: none;
}
@keyframes home-banner-blink {
  50% {
    opacity: 0;
  }
}

.home-banner__social {
  margin-top: 22px;
}

.home-banner__down {
  position: absolute;
  z-index: 1;
  left: 50%;
  bottom: 16px;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin-left: -24px;
  border-radius: 999px;
  color: var(--blog-on-image);
  transition: background-color 0.2s;
}
.home-banner__down:focus-visible {
  outline: 2px solid var(--blog-on-image);
  outline-offset: 2px;
}
@media (hover: hover) {
  .home-banner__down:hover {
    background: color-mix(in srgb, var(--blog-on-image) 16%, transparent);
  }
}
.home-banner__down-icon {
  display: block;
  filter: drop-shadow(0 1px 6px color-mix(in srgb, var(--blog-image-fallback) 70%, transparent));
  animation: home-banner-bob 2.4s ease-in-out infinite;
}
@keyframes home-banner-bob {
  0%,
  100% {
    transform: translateY(-3px);
  }
  50% {
    transform: translateY(5px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .home-banner__down-icon {
    animation: none;
  }
}

/* 往下滚时，横幅里的画比文字和花瓣滚得慢一点，有景深感。
 * 只在支持滚动驱动动画的浏览器里有（不支持就不动），不用 JS 监听滚动。 */
@supports (animation-timeline: scroll()) {
  @media (prefers-reduced-motion: no-preference) {
    .home-banner:not(.is-compact) .blog-banner__img {
      animation: home-banner-parallax linear both;
      animation-timeline: scroll(root block);
      animation-range: 0 100vh;
    }
  }
}
@keyframes home-banner-parallax {
  to {
    transform: translateY(28%);
  }
}

/* ---------- 横幅视频：能播放了再淡入，盖住下面的静态图 ---------- */
.home-banner__video {
  opacity: 0;
  transition: opacity 0.8s var(--blog-ease);
}
.home-banner__video.is-playing {
  opacity: 1;
}

/* ---------- 站名放下方（图片正中间是人脸时用） ---------- */
.home-banner.is-text-bottom:not(.is-compact) {
  align-items: end;
  padding-bottom: 84px;
}
.home-banner.is-text-bottom .home-banner__title {
  font-size: clamp(36px, 4.8vw, 60px);
}
.home-banner.is-text-bottom .home-banner__subtitle {
  margin-top: 8px;
}
.home-banner.is-text-bottom .home-banner__social {
  margin-top: 12px;
}

/* ---------- 亮的横幅图：字用深色，底部渐渐融进页面底色 ----------
 * 只改这几个变量，站名、副标题、社交图标、向下箭头就一起变成页面的文字颜色；
 * 文字的阴影变成一圈淡淡的底色，花瓣换成更深一点的粉色，在亮图上才看得见。
 * 深色模式下文字是浅色，所以把图片压暗一些，底部融进深色的页面底色。 */
.home-banner.is-light {
  --blog-on-image: var(--blog-text);
  --blog-on-image-2: var(--blog-text-2);
  --blog-image-fallback: var(--blog-bg);
  --blog-petal-on-image: #f083aa;
  --blog-petal-on-image-light: #ffdee8;
  --blog-petal-on-image-alpha: 0.85;
}
.home-banner.is-light::after {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--blog-bg) 62%, transparent) 0%, transparent 16%),
    linear-gradient(0deg, var(--blog-bg) 0%, color-mix(in srgb, var(--blog-bg) 84%, transparent) 20%, color-mix(in srgb, var(--blog-bg) 38%, transparent) 38%, transparent 56%);
}
/* 站名在正中间时，中间也铺一层淡淡的底色 */
.home-banner.is-light:not(.is-text-bottom):not(.is-compact)::after {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--blog-bg) 62%, transparent) 0%, transparent 16%),
    radial-gradient(ellipse 55% 40% at 50% 50%, color-mix(in srgb, var(--blog-bg) 72%, transparent) 0%, transparent 100%),
    linear-gradient(0deg, var(--blog-bg) 0%, transparent 30%);
}
/* 第 2 页起的矮横幅：整张图铺一层底色，站名在哪都看得清 */
.home-banner.is-compact.is-light::after {
  background: color-mix(in srgb, var(--blog-bg) 58%, transparent);
}
.home-banner.is-light .home-banner__title,
.home-banner.is-light .home-banner__subtitle,
.home-banner.is-light .blog-page-header__title {
  text-shadow: 0 1px 14px color-mix(in srgb, var(--blog-bg) 90%, transparent);
}
.dark .home-banner.is-light .blog-banner__img {
  filter: brightness(0.68) saturate(1.05);
}

/* ---------- 整站背景：横幅透明，只在顶部（导航那里）和站名下面铺一层淡淡的底色 ---------- */
.home-banner.is-site-bg {
  background-color: transparent;
}
.home-banner.is-site-bg.is-light::after {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--blog-bg) 55%, transparent) 0%, transparent 14%),
    linear-gradient(0deg, color-mix(in srgb, var(--blog-bg) 80%, transparent) 0%, color-mix(in srgb, var(--blog-bg) 50%, transparent) 24%, transparent 48%);
}
.home-banner.is-site-bg.is-light:not(.is-text-bottom):not(.is-compact)::after {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--blog-bg) 55%, transparent) 0%, transparent 14%),
    radial-gradient(ellipse 55% 40% at 50% 50%, color-mix(in srgb, var(--blog-bg) 72%, transparent) 0%, transparent 100%);
}
.home-banner.is-compact.is-site-bg.is-light::after {
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--blog-bg) 55%, transparent) 0%, transparent 30%),
    radial-gradient(ellipse 62% 58% at 50% 58%, color-mix(in srgb, var(--blog-bg) 74%, transparent) 0%, transparent 100%);
}

/* ---------- 第 2 页起：矮横幅 ---------- */
.home-banner__page {
  margin-top: 10px;
  font-size: 16px;
  line-height: 1.6;
  letter-spacing: 0.1em;
  color: var(--blog-on-image-2);
}
</style>
