<script setup lang="ts">
/*
 * 一个心愿：左边一个圆圈（做到了是对勾），右边是心愿、备注、分类和日期。
 * 做到了的颜色淡一点，右上角盖一个「已达成」的章，下面是做到之后写的话。
 * 博主模式下圆圈可以点（打勾 / 改回去），右下角多出修改和删除。celebrate 为 true 时撒一把小爱心。
 */
import { computed } from 'vue'
import { withBase } from 'vitepress'
import Icon from '../Icon.vue'
import { categoryOf, linkKind, type Wish } from './wishes'

const props = defineProps<{ wish: Wish; owner: boolean; celebrate?: boolean }>()
const emit = defineEmits<{ toggle: []; edit: []; remove: [] }>()

const cat = computed(() => categoryOf(props.wish.category))
const name = computed(() => props.wish.title || '（还没写心愿）')
const kind = computed(() => linkKind(props.wish.link))
const href = computed(() => (kind.value === 'site' ? withBase(props.wish.link!) : kind.value === 'web' ? props.wish.link : ''))

/** 撒出去的 12 颗小爱心：方向、飞多远、大小、晚多久出发都错开一点 */
const hearts = Array.from({ length: 12 }, (_, i) => ({
  '--a': `${i * 30 + (i % 2 ? 9 : -7)}deg`,
  '--d': `${40 + (i % 3) * 12}px`,
  '--s': `${10 + (i % 4) * 3}px`,
  '--t': `${(i % 4) * 45}ms`
}))
</script>

<template>
  <li :id="`wish-${wish.id}`" class="blog-card wish" :class="{ 'is-done': wish.done, 'is-celebrating': celebrate }">
    <button
      v-if="owner"
      type="button"
      class="wish-tick"
      :aria-pressed="wish.done"
      :aria-label="wish.done ? `「${name}」已经做到，点一下改回还没做到` : `把「${name}」标成已经做到`"
      :title="wish.done ? '改回还没做到' : '标成已经做到'"
      @click="emit('toggle')"
    >
      <span class="wish-circle"><Icon v-if="wish.done" name="check" :size="16" :stroke-width="3" /></span>
    </button>
    <span v-else class="wish-tick" role="img" :aria-label="wish.done ? '已经做到' : '还没做到'">
      <span class="wish-circle"><Icon v-if="wish.done" name="check" :size="16" :stroke-width="3" /></span>
    </span>

    <span v-if="celebrate" class="wish-burst" aria-hidden="true">
      <Icon v-for="(h, i) in hearts" :key="i" name="heart" :style="h" />
    </span>

    <div class="wish-body">
      <h3 class="wish-title">{{ name }}</h3>
      <p v-if="wish.note" class="wish-note">{{ wish.note }}</p>
      <p v-if="wish.done && wish.doneNote" class="wish-said">
        <Icon name="heart" :size="13" />
        <span>{{ wish.doneNote }}</span>
      </p>
      <div class="wish-meta">
        <span class="wish-cat"><Icon :name="cat.icon" :size="13" />{{ cat.label }}</span>
        <time v-if="wish.done && wish.doneAt" :datetime="wish.doneAt">{{ wish.doneAt }} 达成</time>
        <time v-else-if="wish.createdAt" :datetime="wish.createdAt">{{ wish.createdAt }} 许下</time>
        <a
          v-if="href"
          class="wish-link"
          :href="href"
          :target="kind === 'web' ? '_blank' : undefined"
          :rel="kind === 'web' ? 'noopener noreferrer' : undefined"
        >
          <Icon name="link" :size="13" />{{ wish.done ? '看看记录' : '相关链接' }}
        </a>
        <span v-if="owner" class="wish-tools">
          <button type="button" class="wish-tool" :aria-label="`修改「${name}」`" title="修改" @click="emit('edit')">
            <Icon name="pencil" :size="16" />
          </button>
          <button type="button" class="wish-tool" :aria-label="`删除「${name}」`" title="删除" @click="emit('remove')">
            <Icon name="trash" :size="16" />
          </button>
        </span>
      </div>
    </div>

    <span v-if="wish.done" class="wish-stamp" aria-hidden="true">已达成</span>
  </li>
</template>

<style scoped>
.wish {
  position: relative;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  column-gap: 10px;
  padding: 14px 18px 16px 12px;
}
/* 侧栏卡片点过来时，亮一下是哪一个 */
.wish:target {
  box-shadow: 0 0 0 2px var(--blog-border-glow), var(--blog-shadow-hover);
}
/* 做到了的：底色和字都淡一点 */
.has-site-bg .wish.is-done {
  background-color: color-mix(in srgb, var(--blog-card) 74%, transparent);
}
.is-done .wish-title {
  padding-right: 64px;
  color: var(--blog-text-2);
}

.wish-tick {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
}
.wish-circle {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border: 2px solid color-mix(in srgb, var(--blog-accent) 45%, transparent);
  border-radius: 50%;
  color: var(--blog-on-accent);
  transition: background-color 0.25s, border-color 0.25s;
}
.is-done .wish-circle {
  border-color: var(--blog-accent);
  background: var(--blog-accent);
}
button.wish-tick:hover .wish-circle {
  border-color: var(--blog-accent);
}
button.wish-tick:not([aria-pressed='true']):hover .wish-circle {
  background: var(--blog-accent-soft);
}

.wish-body {
  min-width: 0;
}
.wish-title {
  margin: 9px 0 0;
  font-family: var(--blog-font-display);
  font-size: 17px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0.03em;
  color: var(--blog-text);
  overflow-wrap: anywhere;
}
.wish-note,
.wish-said {
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 1.65;
  color: var(--blog-text-2);
  white-space: pre-line;
  overflow-wrap: anywhere;
}
/* 做到之后写的话：一个淡粉色的小气泡 */
.wish-said {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding: 7px 12px;
  border-radius: 4px 14px 14px 14px;
  background: var(--blog-accent-softer);
}
.wish-said .blog-icon {
  margin-top: 0.3em;
  color: var(--blog-accent);
  fill: currentColor;
}
.wish-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--blog-text-3);
}
.wish-cat,
.wish-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
time {
  font-variant-numeric: tabular-nums;
}
.wish-link {
  position: relative;
  color: var(--blog-accent);
}
/* 字很小，用一层透明区域把能点的范围扩大到 44px 左右 */
.wish-link::after {
  content: '';
  position: absolute;
  inset: -12px -6px;
}
.wish-link:hover {
  text-decoration: underline;
}
.wish-tools {
  display: flex;
  margin: -6px -10px -10px auto;
}
.wish-tool {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--blog-text-3);
  transition: background-color 0.2s, color 0.2s;
}
.wish-tool:hover {
  background: var(--blog-accent-softer);
  color: var(--blog-accent);
}

/* 「已达成」的章：斜着盖在右上角，两圈边框 */
.wish-stamp {
  position: absolute;
  top: 10px;
  right: 12px;
  padding: 1px 6px 1px 9px;
  border: 1.5px solid currentColor;
  border-radius: 6px;
  outline: 1px solid currentColor;
  outline-offset: 2px;
  color: var(--blog-accent);
  font-family: var(--blog-font-display);
  font-size: 13px;
  line-height: 1.4;
  letter-spacing: 0.2em;
  white-space: nowrap;
  opacity: 0.85;
  transform: rotate(-10deg);
  pointer-events: none;
}

/* ---------- 刚打勾时的小庆祝 ---------- */
.wish-burst {
  position: absolute;
  left: 34px;
  top: 36px;
}
.wish-burst .blog-icon {
  position: absolute;
  left: calc(var(--s) / -2);
  top: calc(var(--s) / -2);
  width: var(--s);
  height: var(--s);
  color: var(--blog-accent);
  fill: currentColor;
  opacity: 0;
  animation: wish-heart 0.95s var(--blog-ease) var(--t) both;
}
.wish-burst .blog-icon:nth-child(even) {
  color: var(--blog-petal);
}
@keyframes wish-heart {
  0% {
    opacity: 1;
    transform: translate(0, 0) scale(0.2);
  }
  70% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: translate(calc(cos(var(--a)) * var(--d)), calc(sin(var(--a)) * var(--d))) scale(1);
  }
}
.is-celebrating .wish-circle {
  animation: wish-pop 0.45s var(--blog-ease);
}
@keyframes wish-pop {
  40% {
    transform: scale(1.3);
  }
}
.is-celebrating .wish-stamp {
  animation: wish-stamp 0.5s var(--blog-ease) 0.15s both;
}
@keyframes wish-stamp {
  from {
    opacity: 0;
    transform: rotate(-10deg) scale(1.8);
  }
}
@media (prefers-reduced-motion: reduce) {
  .wish-burst {
    display: none;
  }
  .is-celebrating .wish-circle,
  .is-celebrating .wish-stamp {
    animation: none;
  }
}
</style>
