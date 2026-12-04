<script setup lang="ts">
/*
 * 心愿清单 /wishes：上面一张卡片是完成进度和筛选，下面是一个个心愿，新许下的在前面。
 * 数据在 docs/data/wishes.yml，网站构建时由 wishes.data.ts 读进来。
 * 博主模式（见 composables/useOwner.ts）下可以许愿、打勾、修改、删除，每次改动直接提交到仓库，网站一分钟左右后更新。
 * 博主用的按钮都在页面挂载以后才出现（服务端渲染时是访客看到的样子），不会和服务端渲染的内容对不上。
 */
import { computed, defineAsyncComponent, nextTick, ref, shallowRef, watch } from 'vue'
import Icon from '../Icon.vue'
import WishCard from './WishCard.vue'
import { useOwner } from '../../composables/useOwner'
import { wishes } from './store'
import { CATEGORIES, categoryOf, progressOf, sortWishes, type Wish, type WishCategory } from './wishes'
import type { ChangeResult, EditorMode } from './actions'

// 弹窗和提交用的代码只有博主用得到，打开弹窗时才下载
const WishEditor = defineAsyncComponent(() => import('./WishEditor.vue'))

const owner = useOwner()
const isOwner = owner.isOwner

type CategoryFilter = 'all' | WishCategory
type StatusFilter = 'all' | 'todo' | 'done'
const category = ref<CategoryFilter>('all')
const status = ref<StatusFilter>('all')

const matchCategory = (w: Wish, c: CategoryFilter) => c === 'all' || w.category === c
const matchStatus = (w: Wish, s: StatusFilter) => s === 'all' || (s === 'done') === w.done
const count = (c: CategoryFilter, s: StatusFilter) => wishes.value.filter((w) => matchCategory(w, c) && matchStatus(w, s)).length

/** 刚打勾、正在撒花的那个心愿；撒完之前就算不符合筛选也先留着 */
const celebrating = ref<string | null>(null)

const progress = computed(() => progressOf(wishes.value))
const shown = computed(() =>
  sortWishes(wishes.value).filter(
    (w) => (matchCategory(w, category.value) && matchStatus(w, status.value)) || w.id === celebrating.value
  )
)

const categoryTabs = computed(() => [
  { key: 'all' as const, label: '全部', icon: 'list', count: count('all', status.value) },
  ...CATEGORIES.map((c) => ({ ...c, count: count(c.key, status.value) }))
])
const statusTabs = computed(() => [
  { key: 'all' as const, label: '全部', count: count(category.value, 'all') },
  { key: 'todo' as const, label: '还没做到', count: count(category.value, 'todo') },
  { key: 'done' as const, label: '已经做到', count: count(category.value, 'done') }
])

/** 进度环：半径 34，周长按完成的比例画出来 */
const CIRC = 2 * Math.PI * 34
const dash = computed(() => CIRC * (1 - progress.value.done / Math.max(1, progress.value.total)))

const cheer = computed(() => {
  const { done, total } = progress.value
  if (!total) return '还没有许下心愿。'
  if (!done) return `许下了 ${total} 个心愿，第一个会是哪一个呢？`
  if (done === total) return '全部实现啦！再许几个新的吧～'
  return `还有 ${total - done} 个心愿在路上，一个一个来～`
})

const EMPTY_CATEGORY: Record<WishCategory, string> = {
  place: '还没有想去的地方。世界那么大，总有一天会想去看看的。',
  do: '还没有想做的事，慢慢来，不着急。',
  buy: '还没有想要的东西，知足常乐～'
}
const empty = computed(() => {
  if (!wishes.value.length) {
    return {
      icon: 'gift',
      text: isOwner.value ? '还没有许下心愿。点上面的「许个新心愿」，写下第一个吧。' : '这里还空空的，过些日子再来看看吧。'
    }
  }
  const c = category.value
  const icon = c === 'all' ? 'gift' : categoryOf(c).icon
  if (c !== 'all' && !count(c, 'all')) return { icon, text: EMPTY_CATEGORY[c] }
  const where = c === 'all' ? '所有' : '这一类的'
  if (status.value === 'done') return { icon: 'star', text: `${where}心愿都还在路上，再加把劲～` }
  return { icon: 'party', text: `${where}心愿都实现啦，真了不起！` }
})

/** 给读屏软件：筛选以后有几个 */
const liveText = computed(() => `显示 ${shown.value.length} 个心愿`)

/* ---------- 博主模式 ---------- */

/** 仓库里最新的清单读到了没有：loading 读取中，failed 没读到（先显示网站上的） */
const sync = ref<'idle' | 'loading' | 'failed'>('idle')
const syncError = ref('')
watch(
  isOwner,
  async (yes) => {
    if (!yes) return
    sync.value = 'loading'
    try {
      const { fetchLatest } = await import('./actions')
      wishes.value = await fetchLatest(owner)
      sync.value = 'idle'
    } catch (e) {
      // 读不到也没关系：先显示网站上的，保存时还会再读一次。原因（例如令牌过期）写在提示里
      syncError.value = e instanceof Error ? e.message : ''
      sync.value = 'failed'
    }
  },
  { immediate: true }
)

const editor = shallowRef<{ mode: EditorMode; wish?: Wish } | null>(null)
const open = (mode: EditorMode, wish?: Wish) => (editor.value = { mode, wish })
/** 仓库在别处改过时，弹窗读到了最新的清单 */
const replaceList = (list: Wish[]) => (wishes.value = list)

const listEl = ref<HTMLElement>()
const toast = ref('')
let toastTimer: ReturnType<typeof setTimeout> | undefined
function say(text: string) {
  toast.value = text
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 6000)
}

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

let celebrateTimer: ReturnType<typeof setTimeout> | undefined
function celebrate(id: string) {
  if (reduceMotion()) return
  celebrating.value = id
  clearTimeout(celebrateTimer)
  celebrateTimer = setTimeout(() => {
    celebrating.value = null
    // 撒完花，这个心愿不符合筛选、从列表里拿掉了：焦点放回列表
    nextTick(() => {
      if (document.activeElement === document.body) listEl.value?.focus({ preventScroll: true })
    })
  }, 1600)
}

function onSaved(r: ChangeResult, mode: EditorMode) {
  wishes.value = r.list
  editor.value = null
  if (r.unchanged) return say('没有改动，不用保存。')
  const name = `「${r.wish.title}」`
  const done = {
    add: `许下了${name}。`,
    edit: `改好了${name}。`,
    done: `太棒了，${name}实现啦！`,
    undone: `${name}改回了还没做到。`,
    remove: `删掉了${name}。`
  }[mode]
  say(done + (owner.mode.value === 'mock' ? '（存在本地的模拟仓库里）' : '网站大约一分钟后更新。'))

  if (mode === 'done') celebrate(r.wish.id)
  if (mode === 'add') {
    // 新心愿被筛选挡住了的话，换回能看到它的筛选
    if (!matchCategory(r.wish, category.value)) category.value = 'all'
    if (!matchStatus(r.wish, status.value)) status.value = 'all'
    nextTick(() =>
      document.getElementById(`wish-${r.wish.id}`)?.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' })
    )
  }
  if (mode === 'remove') nextTick(() => listEl.value?.focus({ preventScroll: true }))
}
</script>

<template>
  <div class="wishes">
    <section class="blog-card wishes-head" aria-label="心愿进度和筛选">
      <div class="wh-top">
        <div class="wh-ring" aria-hidden="true">
          <svg class="wh-ring-svg" viewBox="0 0 80 80">
            <circle class="wh-track" cx="40" cy="40" r="34" />
            <circle class="wh-bar" cx="40" cy="40" r="34" :stroke-dasharray="CIRC" :stroke-dashoffset="dash" />
          </svg>
          <Icon class="wh-heart" name="heart" :size="24" />
        </div>
        <div class="wh-text">
          <p class="wh-count">
            已完成 <b>{{ progress.done }}</b> / {{ progress.total }}
          </p>
          <p class="wh-cheer">{{ cheer }}</p>
        </div>
        <button v-if="isOwner" type="button" class="blog-btn wh-add" @click="open('add')">
          <Icon name="plus" :size="16" />许个新心愿
        </button>
      </div>

      <p v-if="isOwner" class="wh-owner">
        <Icon :name="sync === 'loading' ? 'loading' : sync === 'failed' ? 'alert' : 'sparkles'" :size="14" />
        <template v-if="sync === 'loading'">正在读仓库里最新的清单…</template>
        <template v-else-if="sync === 'failed'">
          没读到仓库里最新的清单，先显示网站上的，保存时会再读一次。{{ syncError }}
        </template>
        <template v-else>博主模式：点圆圈打勾，右下角可以修改和删除{{ owner.mode.value === 'mock' ? '（本地模拟仓库）' : '' }}。</template>
      </p>

      <div class="wh-filters">
        <div class="wh-cats" role="group" aria-label="按分类看">
          <button
            v-for="t in categoryTabs"
            :key="t.key"
            type="button"
            class="wh-chip"
            :class="{ 'is-active': category === t.key }"
            :aria-pressed="category === t.key"
            @click="category = t.key"
          >
            <Icon :name="t.icon" :size="15" />
            <span>{{ t.label }}</span>
            <span class="wh-num">{{ t.count }}</span>
          </button>
        </div>
        <div class="wh-status" role="group" aria-label="按状态看">
          <button
            v-for="t in statusTabs"
            :key="t.key"
            type="button"
            class="wh-seg"
            :class="{ 'is-active': status === t.key }"
            :aria-pressed="status === t.key"
            @click="status = t.key"
          >
            {{ t.label }}<span class="wh-num">{{ t.count }}</span>
          </button>
        </div>
      </div>
    </section>

    <h2 class="sr-only">心愿</h2>
    <p class="sr-only" aria-live="polite">{{ liveText }}</p>

    <ul v-if="shown.length" ref="listEl" class="wishes-list" tabindex="-1">
      <WishCard
        v-for="w in shown"
        :key="w.id"
        :wish="w"
        :owner="isOwner"
        :celebrate="celebrating === w.id"
        @toggle="open(w.done ? 'undone' : 'done', w)"
        @edit="open('edit', w)"
        @remove="open('remove', w)"
      />
    </ul>
    <div v-else ref="listEl" class="blog-card wishes-empty" tabindex="-1">
      <Icon :name="empty.icon" :size="30" />
      <p>{{ empty.text }}</p>
    </div>

    <div class="wishes-toast" role="status" aria-live="polite">
      <p v-if="toast" class="wishes-toast__inner"><Icon name="heart" :size="15" />{{ toast }}</p>
    </div>

    <WishEditor
      v-if="editor && isOwner"
      :mode="editor.mode"
      :wish="editor.wish"
      :category="category === 'all' ? undefined : category"
      :owner="owner"
      @close="editor = null"
      @saved="onSaved"
      @refreshed="replaceList"
    />
  </div>
</template>

<style scoped>
.wishes {
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
}
/* VitePress 默认主题给按钮的焦点框是浏览器自带的黑框，这里换回全站的粉色（包括卡片和弹窗里的按钮） */
.wishes :deep(button:focus-visible) {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}
.wishes-head {
  padding: 24px 28px;
}
.wh-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 18px;
}
.wh-ring {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 80px;
  height: 80px;
}
/* 从正上方开始画 */
.wh-ring-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.wh-ring-svg circle {
  fill: none;
  stroke-width: 8;
}
.wh-track {
  stroke: var(--blog-accent-soft);
}
.wh-bar {
  stroke: var(--blog-accent);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.9s var(--blog-ease);
}
.wh-heart {
  color: var(--blog-accent);
  fill: var(--blog-accent-soft);
}
.wh-text {
  flex: 1;
  min-width: 0;
}
.wh-count {
  margin: 0;
  font-family: var(--blog-font-display);
  font-size: 22px;
  line-height: 1.4;
  letter-spacing: 0.04em;
  color: var(--blog-text);
}
.wh-count b {
  font-size: 30px;
  font-weight: 400;
  color: var(--blog-accent);
}
.wh-cheer {
  margin: 2px 0 0;
  font-size: 14px;
  color: var(--blog-text-2);
}
.wh-add {
  min-height: 44px;
}
.wh-owner {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 14px 0 0;
  font-size: 13px;
  color: var(--blog-text-3);
}
.wh-owner .blog-icon {
  color: var(--blog-accent);
}

.wh-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 16px;
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px dashed var(--blog-border-strong);
}
.wh-cats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.wh-chip,
.wh-seg {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 14px;
  border-radius: 999px;
  font-size: 14px;
  color: var(--blog-text-2);
  white-space: nowrap;
  transition: background-color 0.2s, color 0.2s, box-shadow 0.2s;
}
.wh-chip {
  background: var(--blog-accent-softer);
}
.wh-chip:hover,
.wh-seg:hover {
  color: var(--blog-accent);
}
.wh-chip.is-active {
  background: var(--blog-accent);
  color: var(--blog-on-accent);
}
.wh-num {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  opacity: 0.75;
}
.wh-status {
  display: flex;
  padding: 3px;
  border-radius: 999px;
  background: var(--blog-accent-softer);
}
.wh-seg {
  min-height: 36px;
  gap: 5px;
}
.wh-seg.is-active {
  background: var(--blog-card);
  color: var(--blog-accent);
  font-weight: 600;
  box-shadow: 0 1px 4px var(--blog-shadow-color);
}

.wishes-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 16px;
}
.wishes-list:focus,
.wishes-empty:focus {
  outline: none;
}
.wishes-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 40px 24px;
  text-align: center;
  color: var(--blog-text-3);
}
.wishes-empty .blog-icon {
  color: var(--blog-accent);
}
.wishes-empty p {
  margin: 0;
  font-size: 15px;
}

.wishes-toast {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: var(--blog-z-float);
  width: max-content;
  max-width: calc(100vw - 32px);
  transform: translateX(-50%);
  pointer-events: none;
}
.wishes-toast__inner {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 10px 18px;
  border-radius: 999px;
  background: var(--blog-text);
  color: var(--blog-card);
  font-size: 14px;
  line-height: 1.5;
  box-shadow: var(--blog-shadow-hover);
  animation: wishes-toast 0.3s var(--blog-ease);
}
.wishes-toast__inner .blog-icon {
  fill: currentColor;
}
@keyframes wishes-toast {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .wh-bar {
    transition: none;
  }
  .wishes-toast__inner {
    animation: none;
  }
}
@media (max-width: 900px) {
  .wh-chip,
  .wh-seg {
    min-height: 44px;
  }
}
@media (max-width: 640px) {
  .wishes-head {
    padding: 20px 16px;
  }
  .wh-ring {
    width: 68px;
    height: 68px;
  }
  .wh-add {
    width: 100%;
  }
  /* 手机上分类排成两列，状态占满一行 */
  .wh-cats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
  }
  .wh-chip {
    padding: 0 10px;
  }
  .wh-status {
    width: 100%;
  }
  .wh-seg {
    flex: 1;
    padding: 0 6px;
  }
  /* 让开左下角的音乐播放器（48px 高）和右下角的悬浮按钮（44px 宽，离右边 12px） */
  .wishes-toast {
    left: 12px;
    right: 68px;
    bottom: 60px;
    width: auto;
    max-width: none;
    transform: none;
  }
  .wishes-toast__inner {
    border-radius: var(--blog-radius);
  }
}
</style>
