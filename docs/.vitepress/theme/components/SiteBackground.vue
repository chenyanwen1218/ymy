<script setup lang="ts">
/*
 * 整站背景：横幅图片（banner）和视频（bannerVideo）铺满整个屏幕，固定不动，所有页面的内容都在它上面滚。
 * blog.config.ts 的 siteBackground 为 true 时，Layout 会渲染这个组件。
 *
 * - 先显示静态图（视频的第一帧），视频能播放了再淡入盖上去。
 * - 视频只在浏览器里加载；开了「减少动态效果」、手机开了省流量模式时不放视频，只显示静态图。
 * - 切到别的标签页时暂停。站内换页不会重新加载（Layout 一直都在）。
 * - 上面盖一层底色（::after），往下滚时慢慢变浓，读文章时背景不抢眼，见 base.css。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBlogConfig, link } from '../composables/useBlog'
import { inkEditing, prefersReducedMotion } from '../composables/useUi'

const theme = useBlogConfig()
const mediaStyle = computed(() => (theme.value.bannerPosition ? { objectPosition: theme.value.bannerPosition } : undefined))

const videoEl = ref<HTMLVideoElement | null>(null)
/** 要不要放视频：只在浏览器里决定，构建时渲染的页面里没有视频，两边第一次渲染一致 */
const videoOn = ref(false)
/** 视频真的开始播放了：这时才淡入 */
const playing = ref(false)
/** 用哪个视频：手机（窄屏）用小的那个，省流量 */
const videoSrc = ref('')
let mqReduce: MediaQueryList | null = null
let mqSmall: MediaQueryList | null = null

function pickSource() {
  const small = mqSmall?.matches && theme.value.bannerVideoMobile
  const next = small ? theme.value.bannerVideoMobile! : theme.value.bannerVideo || ''
  if (next !== videoSrc.value) {
    playing.value = false
    videoSrc.value = next
  }
}

function canUseVideo() {
  if (!theme.value.bannerVideo || prefersReducedMotion()) return false
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return !conn?.saveData
}
function updateVideo() {
  pickSource()
  videoOn.value = canUseVideo()
  if (!videoOn.value) playing.value = false
}
function syncPlayback() {
  const v = videoEl.value
  if (!v) return
  // 手写编辑器开着时也暂停：它盖满了屏幕，背景看不见，把算力留给写字
  if (document.hidden || inkEditing.value) v.pause()
  else v.play().catch(() => {})
}
watch(inkEditing, syncPlayback)
watch(videoEl, (v) => {
  if (!v) return
  v.muted = true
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
  mqSmall = matchMedia('(max-width: 900px)')
  mqSmall.addEventListener('change', updateVideo)
  document.addEventListener('visibilitychange', syncPlayback)
  updateVideo()
})
watch([() => theme.value.bannerVideo, () => theme.value.bannerVideoMobile], updateVideo)
onBeforeUnmount(() => {
  mqReduce?.removeEventListener('change', updateVideo)
  mqSmall?.removeEventListener('change', updateVideo)
  document.removeEventListener('visibilitychange', syncPlayback)
})
</script>

<template>
  <div class="blog-site-bg" aria-hidden="true">
    <img
      class="blog-site-bg__media"
      :src="link.asset(theme.banner)"
      :style="mediaStyle"
      alt=""
      fetchpriority="high"
      decoding="async"
    />
    <video
      v-if="videoOn && videoSrc"
      ref="videoEl"
      class="blog-site-bg__media blog-site-bg__video"
      :class="{ 'is-playing': playing }"
      :style="mediaStyle"
      :src="link.asset(videoSrc)"
      :poster="link.asset(theme.banner)"
      muted
      autoplay
      loop
      playsinline
      preload="auto"
      disablepictureinpicture
      tabindex="-1"
      @playing="playing = true"
      @error="onVideoError"
    />
  </div>
</template>

<style>
/* 固定在最底下：页面底色之上，背景花瓣和所有内容之下 */
.blog-site-bg {
  position: fixed;
  top: 0;
  left: 0;
  z-index: var(--blog-z-bg);
  width: 100%;
  /* 手机上地址栏收起、展开时不跟着变高，背景不会跳 */
  height: 100vh;
  height: 100lvh;
  overflow: hidden;
  pointer-events: none;
  background: var(--blog-bg);
}
.blog-site-bg__media {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
}
.blog-site-bg__video {
  opacity: 0;
  transition: opacity 0.8s var(--blog-ease);
}
.blog-site-bg__video.is-playing {
  opacity: 1;
}
/* 盖在背景上的一层底色：往下滚时慢慢变浓（base.css 里有滚动的动画） */
.blog-site-bg::after {
  content: '';
  position: absolute;
  inset: 0;
  background: var(--blog-bg);
  opacity: var(--blog-wash-end);
}
@media print {
  .blog-site-bg {
    display: none;
  }
}
</style>
