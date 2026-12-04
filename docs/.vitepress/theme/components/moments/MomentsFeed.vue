<script setup lang="ts">
/*
 * 即刻页的内容：像朋友圈一样一条条列出生活里的小事，最新的在最上面，一次显示 20 条，下面有「加载更多」。
 * 博主模式（在写作台登录过的浏览器）下，最上面有发布框，每条右上角的「…」里可以删除。
 * 发布和删除提交以后网站大约 1 分钟后才更新，这期间按 pending.ts 里记的先显示出来。
 * 数据来自 docs/data/moments，格式见 read.ts 开头。
 */
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, withBase } from 'vitepress'
import Icon from '../Icon.vue'
import MomentCard from './MomentCard.vue'
import { data } from './moments.data'
import { added, rememberAdded, rememberRemoved, removed, restorePending } from './pending'
import { useOwner } from '../../composables/useOwner'
import type { ThemeConfig } from '../../types'
import type { LocalMoment, MomentData } from './types'

// 发布框只有博主用得到，访客不下载这部分代码
const MomentComposer = defineAsyncComponent(() => import('./MomentComposer.vue'))

const PAGE = 20

const { theme } = useData<ThemeConfig>()
const owner = useOwner()
const avatar = computed(() => withBase(theme.value.avatar))

/*
 * 挂载以后才显示博主的按钮和刚发布的内容。
 * 服务端渲染出来的是访客看到的样子，浏览器接手（水合）时必须和它一模一样，不然会对不上；
 * 别的组件先把博主模式打开了也一样，以这里自己挂载为准。
 */
const mounted = ref(false)
const canEdit = computed(() => mounted.value && owner.isOwner.value)

/** 现在几点。挂载以后才有，之前显示完整日期 */
const now = ref<number | null>(null)
let clock: ReturnType<typeof setInterval> | undefined

const builtIds = new Set(data.map((m) => m.id))
const shown = ref(PAGE)
const listEl = ref<HTMLElement>()
const emptyEl = ref<HTMLElement>()

const all = computed<(MomentData | LocalMoment)[]>(() => {
  if (!canEdit.value) return data
  const gone = new Set(removed.value)
  const fresh = added.value.filter((m) => !builtIds.has(m.id))
  return [...fresh, ...data].filter((m) => !gone.has(m.id))
})
const visible = computed(() => all.value.slice(0, shown.value))
const rest = computed(() => all.value.length - visible.value.length)

function cardEl(id: string) {
  return listEl.value?.querySelector<HTMLElement>(`article[data-id="${CSS.escape(id)}"]:not(.moment-leave-active)`)
}

async function loadMore() {
  const first = all.value[visible.value.length]
  shown.value += PAGE
  // 焦点放到新出来的第一条上，用键盘和读屏的人接着往下看
  await nextTick()
  if (first) cardEl(first.id)?.focus()
}

/* ---------- 提示（发好了、删好了） ---------- */
const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
function say(message: string) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 5000)
}

function onPublished(m: LocalMoment) {
  if (owner.mode.value) rememberAdded(m, owner.mode.value)
  // 多出来的这一条不把原来第 20 条挤到「加载更多」后面去
  shown.value += 1
  say('发好了！网站大约 1 分钟后更新，到时候大家都能看到。')
}

/** 删除一条；成功时返回 undefined，失败时返回给用户看的说明（显示在那张卡片上） */
async function removeMoment(m: MomentData): Promise<string | undefined> {
  let mod: typeof import('./publish')
  try {
    mod = await import('./publish')
  } catch {
    return '网络不太好，删除用的代码没有下载下来，请稍后再试。'
  }
  try {
    const result = await mod.deleteMoment(owner, m)
    // 删掉以后焦点挪到下一条（没有就上一条）
    const list = visible.value
    const i = list.findIndex((x) => x.id === m.id)
    const next = list[i + 1] ?? list[i - 1]
    if (owner.mode.value) rememberRemoved(m.id, owner.mode.value)
    say(
      result === 'gone'
        ? '仓库里已经没有这一条了（可能刚删过），网站更新以后就看不到了。'
        : '删好了，网站大约 1 分钟后更新。'
    )
    await nextTick()
    ;((next && cardEl(next.id)) || emptyEl.value)?.focus()
    return undefined
  } catch (err) {
    return mod.errorText(err)
  }
}

/** 刷新页面以后，刚发布的照片网站上还没有，从仓库里直接读 */
async function photoUrl() {
  const b = await owner.backend()
  return (src: string) => b.rawUrl('docs/public' + src)
}

watch(canEdit, (yes) => {
  if (yes && owner.mode.value) restorePending(builtIds, owner.mode.value, photoUrl)
})

onMounted(() => {
  mounted.value = true
  now.value = Date.now()
  clock = setInterval(() => (now.value = Date.now()), 30_000)
})

onBeforeUnmount(() => {
  clearInterval(clock)
  clearTimeout(toastTimer)
})
</script>

<template>
  <div class="moments">
    <MomentComposer v-if="canEdit" @published="onPublished" />

    <div v-if="all.length" ref="listEl" class="moments__list">
      <TransitionGroup name="moment">
        <MomentCard
          v-for="m in visible"
          :key="m.id"
          :data-id="m.id"
          :moment="m"
          :now="now"
          :author="theme.author"
          :avatar="avatar"
          :remove="canEdit ? removeMoment : undefined"
        />
      </TransitionGroup>
    </div>

    <section v-else ref="emptyEl" class="blog-card moments__empty" tabindex="-1">
      <span class="moments__empty-icon"><Icon name="moments" :size="26" /></span>
      <h2 class="moments__empty-title">还没有即刻</h2>
      <p class="moments__empty-text">
        {{ canEdit ? '在上面写下第一条吧：一句话、一张照片都行。' : '这里会记下生活里的小事和随手拍的照片，过几天再来看看吧 ~' }}
      </p>
    </section>

    <div v-if="rest > 0" class="moments__more">
      <button type="button" class="blog-btn is-ghost moments__more-btn" @click="loadMore">
        加载更多<span class="moments__more-count">（还有 {{ rest }} 条）</span>
      </button>
    </div>
    <p v-else-if="all.length > PAGE" class="moments__end"><Icon name="heart" :size="14" />没有更早的啦</p>

    <div class="moments__toast" :class="{ 'is-shown': toast }" role="status" aria-live="polite">
      <template v-if="toast"><Icon name="check" :size="16" />{{ toast }}</template>
    </div>
  </div>
</template>

<style scoped>
.moments {
  container: moments / inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
}
.moments__list {
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
}
.moments__empty:focus:not(:focus-visible) {
  outline: none;
}

/* 新发的一条从上面轻轻落下来，删掉的淡出 */
.moment-enter-active {
  transition: opacity 0.45s var(--blog-ease), transform 0.45s var(--blog-ease);
}
.moment-leave-active {
  transition: opacity 0.25s ease;
}
.moment-enter-from {
  opacity: 0;
  transform: translateY(-12px);
}
.moment-leave-to {
  opacity: 0;
}

.moments__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 44px 24px 40px;
  text-align: center;
}
.moments__empty-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
}
.moments__empty-title {
  margin-top: 16px;
  font-family: var(--blog-font-display);
  font-size: 21px;
  font-weight: 400;
  letter-spacing: 0.04em;
  color: var(--blog-text);
}
.moments__empty-text {
  max-width: 28em;
  margin-top: 8px;
  font-size: 15px;
  line-height: 1.8;
  color: var(--blog-text-2);
}

.moments__more {
  display: flex;
  justify-content: center;
}
.moments__more-btn {
  min-height: 44px;
  padding: 0 24px;
  background: color-mix(in srgb, var(--blog-card) 80%, transparent);
}
.moments__more-count {
  font-weight: 400;
  color: var(--blog-text-3);
}
.moments__end {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 13px;
  color: var(--blog-text-3);
}
.moments__end .blog-icon,
.moments__toast .blog-icon {
  color: var(--blog-accent);
}

/* 顶部正中间的提示，几秒后自己消失 */
.moments__toast {
  position: fixed;
  top: calc(var(--blog-nav-h) + 12px);
  left: 50%;
  z-index: calc(var(--blog-z-nav) + 1);
  display: flex;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100vw - 32px);
  padding: 10px 18px;
  border: 1px solid var(--blog-border-glow);
  border-radius: 999px;
  background: var(--blog-card);
  box-shadow: var(--blog-shadow-hover);
  font-size: 14px;
  line-height: 1.5;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, -8px);
  transition: opacity 0.25s, transform 0.35s var(--blog-ease);
}
.moments__toast.is-shown {
  opacity: 1;
  transform: translate(-50%, 0);
}
@media (prefers-reduced-motion: reduce) {
  .moment-enter-active,
  .moment-leave-active,
  .moments__toast {
    transition: none;
  }
}
</style>
