<script setup lang="ts">
/*
 * 看板娘的入口（Layout.vue 里包在 ClientOnly 里）：
 * - 等页面加载完、浏览器空闲下来，才下载真正的看板娘（Live2dCharacter.vue），首屏不多下载任何东西
 * - 屏幕宽度 900px 以下、又没有打开 live2d.mobile 时不下载；屏幕变宽后（比如平板横过来）再下载
 * - 访客点了「隐藏」以后，这里只留一个「召唤看板娘」按钮，看板娘整个卸载（监听、显存都释放）；
 *   记在浏览器里，刷新、下次再来也不下载，点按钮才回来
 * 切换页面时 Layout 不会重新创建，所以看板娘一直是同一个，不会出现第二个。
 */
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { useData } from 'vitepress'
import Icon from '../Icon.vue'
import { inkEditing, readMode } from '../../composables/useUi'
import type { ThemeConfig } from '../../types'

/** 下载失败（网络抖动）时 3 秒后再试一次；还不行就不显示，只在控制台提示一次 */
const Live2dCharacter = defineAsyncComponent(() =>
  import('./Live2dCharacter.vue')
    .catch(() => new Promise((resolve) => window.setTimeout(resolve, 3000)).then(() => import('./Live2dCharacter.vue')))
    .catch(() => {
      console.warn('[看板娘] 代码下载失败，先不显示了。')
      return { render: () => null }
    })
)

const HIDDEN_KEY = 'blog-live2d-hidden'
/** 页面加载完后再等一会儿，让背景视频、花瓣先跑起来 */
const DELAY = 1000
/** 访问量统计这类别的网站的脚本很慢时，页面迟迟等不到加载完；最多等这么久就不等了 */
const MAX_WAIT = 8000

const { theme } = useData<ThemeConfig>()
const idle = ref(false)
const wide = ref(false)
/** 访客点了「隐藏」 */
const hidden = ref(false)
/** 刚点了「召唤看板娘」：她出来时说「我回来啦」，不再打招呼 */
const summoned = ref(false)
/** 下载过一次就一直留着：屏幕变窄时她自己躲起来，再变宽不用重新下载 */
const loaded = ref(false)

/** 这个屏幕宽度下要不要显示 */
const fits = computed(() => wide.value || !!theme.value.live2d?.mobile)
watchEffect(() => {
  if (idle.value && fits.value && !hidden.value) loaded.value = true
})

function storage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

const summonButton = ref<HTMLButtonElement | null>(null)
let focusSummon = false

/** 她开始说再见时就记下来，免得再见还没说完就刷新了页面 */
function onHide(byKeyboard: boolean) {
  storage()?.setItem(HIDDEN_KEY, '1')
  focusSummon = byKeyboard
}
async function onHidden() {
  hidden.value = true
  summoned.value = false
  if (!focusSummon) return
  focusSummon = false
  await nextTick()
  summonButton.value?.focus()
}
function summon() {
  storage()?.removeItem(HIDDEN_KEY)
  summoned.value = true
  hidden.value = false
}

let query: MediaQueryList | null = null
let timer = 0
let maxTimer = 0
let idleId = 0
let waiting = true
const onWidth = () => (wide.value = query!.matches)

/** 页面加载完（或者等太久了）：再等一会儿，浏览器空闲时开始 */
function onLoad() {
  if (!waiting) return
  waiting = false
  window.removeEventListener('load', onLoad)
  window.clearTimeout(maxTimer)
  timer = window.setTimeout(() => {
    if ('requestIdleCallback' in window) idleId = window.requestIdleCallback(() => (idle.value = true), { timeout: 3000 })
    else idle.value = true
  }, DELAY)
}

onMounted(() => {
  query = window.matchMedia('not all and (max-width: 900px)')
  wide.value = query.matches
  query.addEventListener('change', onWidth)
  hidden.value = storage()?.getItem(HIDDEN_KEY) === '1'
  if (document.readyState === 'complete') onLoad()
  else {
    window.addEventListener('load', onLoad)
    maxTimer = window.setTimeout(onLoad, MAX_WAIT)
  }
})
onBeforeUnmount(() => {
  query?.removeEventListener('change', onWidth)
  window.removeEventListener('load', onLoad)
  window.clearTimeout(timer)
  window.clearTimeout(maxTimer)
  if (idleId) window.cancelIdleCallback(idleId)
})
</script>

<template>
  <Live2dCharacter
    v-if="loaded && !hidden"
    :summoned="summoned"
    :away="!fits || readMode || inkEditing"
    @hide="onHide"
    @hidden="onHidden"
  />
  <button
    v-else-if="hidden && fits && !readMode"
    ref="summonButton"
    type="button"
    class="blog-l2d-summon"
    @click="summon"
  >
    <Icon name="sparkles" :size="15" />
    <span>召唤看板娘</span>
  </button>
</template>

<style>
/*
 * 收起后的「召唤看板娘」：放在悬浮按钮下面那一条空着的地方（按钮离屏幕底边 40px），和按钮右边对齐，
 * 不会盖住文章目录、侧栏这些
 */
.blog-l2d-summon {
  position: fixed;
  right: 16px;
  bottom: 8px;
  z-index: calc(var(--blog-z-float) - 1);
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 11px;
  border: 1px solid var(--blog-border-strong);
  border-radius: 999px;
  background: color-mix(in srgb, var(--blog-card) 92%, transparent);
  color: var(--blog-text-2);
  box-shadow: var(--blog-shadow);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  font-size: 12px;
  transition: color 0.2s, border-color 0.2s;
}
.blog-l2d-summon:hover,
.blog-l2d-summon:focus-visible {
  color: var(--blog-accent);
  border-color: var(--blog-border-glow);
}
.blog-l2d-summon:focus-visible {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}
/* 手机（live2d.mobile 为 true 时）：悬浮按钮离底边只有 24px，放到按钮左边，加高到 44px 好点 */
@media (max-width: 900px) {
  .blog-l2d-summon {
    right: 64px;
    bottom: 24px;
    height: 44px;
    padding: 0 14px;
    font-size: 13px;
  }
}
@media print {
  .blog-l2d-summon {
    display: none !important;
  }
}
</style>
