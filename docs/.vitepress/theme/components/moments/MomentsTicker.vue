<script setup lang="ts">
/*
 * 首页文章列表上面的一行「即刻」：轮流显示最近几条即刻的文字（太长的显示省略号），点一下去即刻页。
 * 鼠标移上去、或者用键盘选中时停下来；系统设置了「减少动态效果」时不轮播，只显示最新的一条。
 * 还没有即刻时什么都不显示。数据来自 moments-latest.data.ts，只有最近 5 条的文字。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import Icon from '../Icon.vue'
import { data } from './moments-latest.data'
import { friendlyTime, fullTime, isoBeijing } from './time'
import type { MomentBrief } from './types'

/** 每条停留多久 */
const INTERVAL = 4500

const items = data
const index = ref(0)
const now = ref<number | null>(null)
const current = computed(() => items[index.value])

let timer: ReturnType<typeof setInterval> | undefined
let paused = false

function textOf(m: MomentBrief) {
  if (m.text) return m.text
  if (m.photos) return `分享了 ${m.photos} 张照片`
  return m.location ? `在 ${m.location}` : '发了一条即刻'
}

function pause() {
  paused = true
}
function resume() {
  paused = false
}

onMounted(() => {
  now.value = Date.now()
  if (items.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  timer = setInterval(() => {
    now.value = Date.now()
    if (!paused && document.visibilityState === 'visible') index.value = (index.value + 1) % items.length
  }, INTERVAL)
})

onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <a
    v-if="current"
    class="blog-card ticker"
    :href="withBase('/moments')"
    @mouseenter="pause"
    @mouseleave="resume"
    @focusin="pause"
    @focusout="resume"
  >
    <span class="ticker__label"><Icon name="moments" :size="16" />即刻</span>
    <span class="ticker__window">
      <Transition name="ticker">
        <span :key="current.id" class="ticker__item">
          <span class="ticker__text">{{ textOf(current) }}</span>
          <time class="ticker__time" :datetime="isoBeijing(current.timestamp)" :title="fullTime(current.timestamp)">
            {{ friendlyTime(current.timestamp, now, true) }}
          </time>
        </span>
      </Transition>
    </span>
    <Icon class="ticker__go" name="chevron-right" :size="16" />
  </a>
</template>

<style scoped>
.ticker {
  display: flex;
  align-items: center;
  gap: 12px;
  text-decoration: none;
  min-height: 48px;
  padding: 0 14px 0 16px;
  color: var(--blog-text-2);
  font-size: 14px;
  transition: box-shadow 0.3s var(--blog-ease), border-color 0.3s;
}
@media (hover: hover) {
  .ticker:hover {
    border-color: var(--blog-border-glow);
    box-shadow: var(--blog-shadow-hover);
  }
}
.ticker:focus-visible {
  outline-offset: 3px;
}
.ticker__label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 2px 10px 2px 8px;
  border-radius: 999px;
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
  font-family: var(--blog-font-display);
  font-size: 14.5px;
  letter-spacing: 0.06em;
}
/* 一次只露出一行，新的一条从下面滑上来 */
.ticker__window {
  position: relative;
  flex: 1;
  min-width: 0;
  height: 24px;
  overflow: hidden;
}
.ticker__item {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  line-height: 24px;
}
.ticker__text {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--blog-text);
}
.ticker__time {
  flex: none;
  font-size: 12.5px;
  color: var(--blog-text-3);
  font-variant-numeric: tabular-nums;
}
.ticker__go {
  flex: none;
  color: var(--blog-text-3);
  transition: transform 0.3s var(--blog-ease), color 0.2s;
}
.ticker:hover .ticker__go {
  color: var(--blog-accent);
  transform: translateX(2px);
}

.ticker-enter-active,
.ticker-leave-active {
  transition: transform 0.5s var(--blog-ease), opacity 0.4s;
}
.ticker-enter-from {
  opacity: 0;
  transform: translateY(100%);
}
.ticker-leave-to {
  opacity: 0;
  transform: translateY(-100%);
}
@media (prefers-reduced-motion: reduce) {
  .ticker-enter-active,
  .ticker-leave-active {
    transition: none;
  }
}
/* 特别窄的手机上不显示时间，多留点地方给文字 */
@media (max-width: 359px) {
  .ticker__time {
    display: none;
  }
}
</style>
