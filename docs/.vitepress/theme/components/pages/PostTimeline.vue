<script setup lang="ts">
/**
 * 文章时间线：归档、单个标签、单个分类共用。
 * 外面一张卡片，左边一条竖线，按年分组，每篇文章一行（缩略图、月-日、标题），整行可点击。
 * anchors 为 true 时，每个月第一篇文章那一行带 id="archive-YYYY-MM"，侧栏归档卡片靠它定位。
 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { link } from '../../composables/useBlog'
import type { PostData } from '../../types'

const props = withDefaults(defineProps<{ posts: PostData[]; anchors?: boolean }>(), {
  anchors: false
})

interface Row {
  post: PostData
  anchor?: string
}

/** 文章已经按时间从新到旧排好，这里只按年切开，并标出每个月的第一篇 */
const groups = computed(() => {
  const out: { year: string; rows: Row[] }[] = []
  let lastMonth = ''
  for (const post of props.posts) {
    const year = post.date.slice(0, 4)
    const month = post.date.slice(0, 7)
    let group = out[out.length - 1]
    if (!group || group.year !== year) {
      group = { year, rows: [] }
      out.push(group)
    }
    group.rows.push({ post, anchor: props.anchors && month !== lastMonth ? `archive-${month}` : undefined })
    lastMonth = month
  }
  return out
})
</script>

<template>
  <section class="blog-card timeline">
    <slot name="head" />

    <ol v-if="groups.length" class="years">
      <li v-for="group in groups" :key="group.year" class="year">
        <h3 class="year-title">
          <span class="year-num">{{ group.year }}</span>
          <span class="year-count">{{ group.rows.length }} 篇</span>
        </h3>
        <ol class="rows">
          <li v-for="{ post, anchor } in group.rows" :id="anchor" :key="post.url" class="row">
            <div class="thumb">
              <img
                v-if="post.cover"
                :src="link.asset(post.cover)"
                alt=""
                width="80"
                height="80"
                loading="lazy"
                decoding="async"
              />
              <Icon v-else name="file" :size="22" />
            </div>
            <div class="body">
              <time class="date" :datetime="post.date.slice(0, 10)">{{ post.date.slice(5, 10) }}</time>
              <a class="title" :href="link.post(post)">{{ post.title }}</a>
            </div>
          </li>
        </ol>
      </li>
    </ol>

    <div v-else class="empty">
      <Icon name="file" :size="28" />
      <p><slot name="empty">这里还没有文章。</slot></p>
    </div>
  </section>
</template>

<style scoped>
.timeline {
  /* 竖线离左边的距离、列表的左缩进、缩略图边长 */
  --tl-x: 9px;
  --tl-pad: 34px;
  --thumb: 80px;
  padding: 28px 32px 32px;
}

.years {
  position: relative;
  padding-left: var(--tl-pad);
}
/* 从第一个年份圆点的圆心，到最后一篇文章圆点的圆心 */
.years::before {
  content: '';
  position: absolute;
  left: calc(var(--tl-x) - 1px);
  top: 16px;
  bottom: calc(var(--thumb) / 2);
  width: 2px;
  border-radius: 1px;
  background: var(--blog-border-strong);
}

.year + .year {
  margin-top: 32px;
}
.year-title {
  position: relative;
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 0 0 16px;
  font-size: 24px;
  font-weight: 700;
  line-height: 32px;
  color: var(--blog-text);
}
.year-title::before {
  content: '';
  position: absolute;
  left: calc(var(--tl-x) - var(--tl-pad) - 8px);
  top: 8px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 4px solid var(--blog-accent);
  background: var(--blog-card);
}
.year-num {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}
.year-count {
  font-size: 14px;
  font-weight: 400;
  line-height: 1.5;
  color: var(--blog-text-3);
}

.rows {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.row::before {
  content: '';
  position: absolute;
  left: calc(var(--tl-x) - var(--tl-pad) - 5px);
  top: 50%;
  width: 10px;
  height: 10px;
  margin-top: -5px;
  border-radius: 50%;
  border: 2px solid var(--blog-border-strong);
  background: var(--blog-card);
  transition: border-color 0.25s, background-color 0.25s;
}

.thumb {
  flex: none;
  display: grid;
  place-items: center;
  width: var(--thumb);
  height: var(--thumb);
  overflow: hidden;
  isolation: isolate;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-image-fallback);
  color: var(--blog-on-image-2);
}
.thumb img {
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
  transition: transform 0.6s var(--blog-ease);
}

.body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.date {
  font-family: var(--blog-font-mono);
  font-size: 13px;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  color: var(--blog-text-3);
}
.title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.55;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
/* 让整行（包括缩略图）都能点 */
.title::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: var(--blog-radius-sm);
}
.title:focus-visible {
  outline: none;
}
.title:focus-visible::after {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}

.row:hover::before {
  border-color: var(--blog-accent);
  background: var(--blog-accent);
}
/* 单独写一条：不支持 :has 的浏览器只会丢掉这一条，不影响上面的悬停效果 */
.row:has(.title:focus-visible)::before {
  border-color: var(--blog-accent);
  background: var(--blog-accent);
}
.row:hover .title,
.title:focus-visible {
  color: var(--blog-accent);
}
.row:hover .thumb img {
  transform: scale(1.08);
}

.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 36px 0 28px;
  text-align: center;
  color: var(--blog-text-3);
}
.empty p {
  margin: 0;
  font-size: 15px;
}

@media (max-width: 640px) {
  .timeline {
    --tl-x: 7px;
    --tl-pad: 26px;
    --thumb: 64px;
    padding: 22px 16px 24px;
  }
  .year-title {
    font-size: 21px;
  }
  .row {
    gap: 12px;
  }
}
</style>
