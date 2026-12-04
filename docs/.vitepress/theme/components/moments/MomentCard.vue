<script setup lang="ts">
/*
 * 一条即刻：头像、名字、时间，下面是正文、照片和地点。
 * 给了 remove（博主模式）时右上角有「…」菜单，可以删除这一条，删之前要再确认一次。
 */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import Icon from '../Icon.vue'
import MomentImages from './MomentImages.vue'
import type { LocalMoment, MomentData } from './types'
import { friendlyTime, fullTime, isoBeijing } from './time'

const props = defineProps<{
  moment: MomentData | LocalMoment
  /** 现在的时间（毫秒）；页面挂载之前是 null，这时显示完整日期 */
  now: number | null
  author: string
  /** 头像地址（已经带上网站前缀） */
  avatar: string
  /** 删除这一条；失败时返回给用户看的错误说明。不给就没有「…」菜单 */
  remove?: (m: MomentData) => Promise<string | undefined>
}>()

const local = computed(() => ('local' in props.moment ? (props.moment as LocalMoment) : null))
const when = computed(() => friendlyTime(props.moment.timestamp, props.now))

/* ---------- 「…」菜单和删除 ---------- */
const menuOpen = ref(false)
const confirming = ref(false)
const deleting = ref(false)
const error = ref('')
const moreBtn = ref<HTMLButtonElement>()
const menuEl = ref<HTMLElement>()
const cancelBtn = ref<HTMLButtonElement>()

function onOutside(e: PointerEvent) {
  const t = e.target as Node
  if (!menuEl.value?.contains(t) && !moreBtn.value?.contains(t)) closeMenu(false)
}

function openMenu() {
  menuOpen.value = true
  document.addEventListener('pointerdown', onOutside, true)
  nextTick(() => menuEl.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus())
}

function closeMenu(focusBack = true) {
  if (!menuOpen.value) return
  menuOpen.value = false
  document.removeEventListener('pointerdown', onOutside, true)
  if (focusBack) moreBtn.value?.focus()
}

function toggleMenu() {
  if (menuOpen.value) closeMenu()
  else openMenu()
}

/** 用 Tab 移出菜单时收起来 */
function onMenuFocusOut(e: FocusEvent) {
  const to = e.relatedTarget as Node | null
  if (to && !(e.currentTarget as HTMLElement).contains(to)) closeMenu(false)
}

function askDelete() {
  closeMenu(false)
  error.value = ''
  confirming.value = true
  // 焦点先放在「取消」上，免得一下按回车就删了
  nextTick(() => cancelBtn.value?.focus())
}

function cancelDelete() {
  if (deleting.value) return
  confirming.value = false
  error.value = ''
  nextTick(() => moreBtn.value?.focus())
}

async function doDelete() {
  if (!props.remove || deleting.value) return
  deleting.value = true
  error.value = ''
  const message = await props.remove(props.moment)
  // 成功时这张卡片会被移走；还在的话说明失败了
  deleting.value = false
  if (message) error.value = message
}

onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside, true))
</script>

<template>
  <article class="blog-card moment" :class="{ 'is-busy': deleting }" tabindex="-1">
    <header class="moment__head">
      <img class="moment__avatar" :src="avatar" alt="" width="44" height="44" />
      <div class="moment__who">
        <span class="moment__name">{{ author }}</span>
        <time class="moment__time" :datetime="isoBeijing(moment.timestamp)" :title="fullTime(moment.timestamp)">{{ when }}</time>
      </div>

      <div v-if="remove" class="moment__menu" @keydown.esc.stop="closeMenu()" @focusout="onMenuFocusOut">
        <button
          ref="moreBtn"
          type="button"
          class="moment__more"
          aria-haspopup="menu"
          :aria-expanded="menuOpen"
          aria-label="更多操作"
          :disabled="deleting"
          @click="toggleMenu"
        >
          <Icon name="more" :size="20" />
        </button>
        <div v-if="menuOpen" ref="menuEl" class="moment__pop" role="menu" aria-label="更多操作">
          <button type="button" class="moment__item is-danger" role="menuitem" @click="askDelete">
            <Icon name="trash" :size="16" />删除这条
          </button>
        </div>
      </div>
    </header>

    <div class="moment__body">
      <div v-if="local" class="moment__text is-plain">{{ local.body }}</div>
      <div v-else-if="moment.html" class="moment__text" v-html="moment.html" />

      <MomentImages v-if="moment.images.length" :images="moment.images" :local="local?.local" />

      <p v-if="moment.location" class="moment__loc">
        <Icon name="map-pin" :size="13" />
        <span class="sr-only">地点：</span>{{ moment.location }}
      </p>

      <p v-if="local" class="moment__fresh"><Icon name="sparkles" :size="13" />刚发布，网站大约 1 分钟后更新</p>

      <div v-if="confirming" class="moment__confirm" role="group" aria-label="确认删除" @keydown.esc.stop="cancelDelete">
        <p class="moment__confirm-text">删掉这条即刻吗？照片会一起删掉，删了就找不回来了。</p>
        <div class="moment__confirm-actions">
          <button ref="cancelBtn" type="button" class="blog-btn is-ghost" :disabled="deleting" @click="cancelDelete">取消</button>
          <button type="button" class="blog-btn moment__danger-btn" :disabled="deleting" @click="doDelete">
            <Icon v-if="deleting" name="loading" :size="16" class="moment__spin" />
            {{ deleting ? '正在删除…' : '删除' }}
          </button>
        </div>
        <p v-if="error" class="moment__error" role="alert">{{ error }}</p>
      </div>
    </div>
  </article>
</template>

<style scoped>
.moment {
  --danger: #b8264b;
  padding: 18px 20px 20px;
  transition: opacity 0.2s;
}
:global(.dark) .moment {
  --danger: #ff8fa6;
}
/* 加载更多、删除以后焦点会挪到卡片上：用键盘时显示焦点框，用鼠标点的不显示 */
.moment:focus:not(:focus-visible) {
  outline: none;
}
.moment.is-busy {
  opacity: 0.65;
}

.moment__head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.moment__avatar {
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--blog-card-alt);
  box-shadow: 0 0 0 2px var(--blog-accent-soft);
}
.moment__who {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}
.moment__name {
  font-size: 15.5px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--blog-accent);
  overflow-wrap: anywhere;
}
.moment__time {
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--blog-text-3);
  font-variant-numeric: tabular-nums;
}

/* 「…」菜单 */
.moment__menu {
  position: relative;
  flex: none;
  margin: -6px -8px -6px 0;
}
.moment__more {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--blog-text-3);
  transition: background 0.2s, color 0.2s;
}
.moment__more:hover,
.moment__more[aria-expanded='true'] {
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
}
.moment__pop {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 5;
  min-width: 148px;
  padding: 6px;
  border: 1px solid var(--blog-border-strong);
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card);
  box-shadow: var(--blog-shadow-hover);
}
.moment__item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 8px;
  font-size: 14.5px;
  color: var(--blog-text);
  text-align: left;
  white-space: nowrap;
}
.moment__item.is-danger {
  color: var(--danger);
}
.moment__item:hover,
.moment__item:focus-visible {
  background: color-mix(in srgb, var(--danger) 10%, transparent);
}

/* 正文 */
.moment__body {
  margin-top: 12px;
  min-width: 0;
}
.moment__text {
  font-size: 15.5px;
  line-height: 1.8;
  color: var(--blog-text);
  overflow-wrap: anywhere;
}
.moment__text.is-plain {
  white-space: pre-wrap;
}
.moment__text :deep(p),
.moment__text :deep(ul),
.moment__text :deep(ol),
.moment__text :deep(blockquote),
.moment__text :deep(pre) {
  margin: 0 0 0.6em;
}
.moment__text :deep(:last-child) {
  margin-bottom: 0;
}
.moment__text :deep(ul),
.moment__text :deep(ol) {
  padding-left: 1.4em;
}
.moment__text :deep(ul) {
  list-style: disc;
}
.moment__text :deep(ol) {
  list-style: decimal;
}
.moment__text :deep(a) {
  color: var(--blog-accent);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--blog-accent) 40%, transparent);
  text-underline-offset: 3px;
}
.moment__text :deep(a:hover) {
  text-decoration-color: currentColor;
}
.moment__text :deep(strong) {
  font-weight: 700;
}
.moment__text :deep(blockquote) {
  padding-left: 12px;
  border-left: 3px solid var(--blog-accent-soft);
  color: var(--blog-text-2);
}
.moment__text :deep(code) {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--blog-accent-softer);
  font-family: var(--blog-font-mono);
  font-size: 0.88em;
}
.moment__text :deep(pre) {
  overflow-x: auto;
  padding: 10px 12px;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
}
.moment__text :deep(pre code) {
  padding: 0;
  background: none;
}

.moment__loc,
.moment__fresh {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  margin-top: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--blog-text-2);
  background: var(--blog-accent-softer);
  overflow-wrap: anywhere;
}
.moment__loc .blog-icon,
.moment__fresh .blog-icon {
  color: var(--blog-accent);
}
.moment__fresh {
  display: flex;
  width: fit-content;
  margin-top: 10px;
  color: var(--blog-accent);
  background: var(--blog-accent-soft);
}

/* 删除前的确认 */
.moment__confirm {
  margin-top: 14px;
  padding: 14px 16px;
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  border-radius: var(--blog-radius-sm);
  background: color-mix(in srgb, var(--danger) 6%, transparent);
}
.moment__confirm-text {
  font-size: 14.5px;
  line-height: 1.7;
  color: var(--blog-text);
}
.moment__confirm-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 12px;
}
.moment__confirm-actions .blog-btn {
  min-height: 44px;
  min-width: 88px;
}
.moment__danger-btn {
  background: var(--danger);
  color: #fff;
}
:global(.dark) .moment__danger-btn {
  color: #2a0d18;
}
.moment__danger-btn:hover {
  background: color-mix(in srgb, var(--danger) 85%, #000);
}
.blog-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.moment__error {
  margin-top: 10px;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--danger);
}
@media (prefers-reduced-motion: no-preference) {
  .moment__spin {
    animation: moment-spin 0.9s linear infinite;
  }
}
@keyframes moment-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 够宽时正文和名字对齐（头像那一列空着），像朋友圈；手机上正文占满一行，照片大一些 */
@container moments (min-width: 560px) {
  .moment {
    padding: 22px 26px 24px;
  }
  .moment__body {
    margin-top: 6px;
    padding-left: 56px;
  }
}
</style>
