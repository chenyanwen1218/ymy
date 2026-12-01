<script setup lang="ts">
/* 最新文章：最近发布的 5 篇，左边缩略图，右边标题和日期 */
import WidgetTitle from './WidgetTitle.vue'
import { posts, link } from '../../composables/useBlog'

const recent = posts.slice(0, 5)
</script>

<template>
  <section v-if="recent.length" class="blog-card blog-widget">
    <WidgetTitle icon="history" title="最新文章" />
    <ul class="side-recent">
      <li v-for="p in recent" :key="p.url">
        <a class="side-recent__link" :href="link.post(p)">
          <span class="side-recent__thumb">
            <img :src="link.asset(p.cover)" alt="" width="60" height="60" loading="lazy" decoding="async" />
          </span>
          <span class="side-recent__text">
            <span class="side-recent__title">{{ p.title }}</span>
            <time class="side-recent__date" :datetime="p.date.slice(0, 10)">{{ p.date.slice(0, 10) }}</time>
          </span>
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.side-recent {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.side-recent__link {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.side-recent__thumb {
  flex: none;
  width: 60px;
  height: 60px;
  overflow: hidden;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-image-fallback);
}
.side-recent__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.6s var(--blog-ease);
}
.side-recent__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.side-recent__title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  font-size: 14px;
  line-height: 1.5;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
.side-recent__date {
  font-size: 12px;
  line-height: 1.5;
  color: var(--blog-text-3);
  font-variant-numeric: tabular-nums;
}
@media (hover: hover) {
  .side-recent__link:hover .side-recent__title {
    color: var(--blog-accent);
  }
  .side-recent__link:hover .side-recent__thumb img {
    transform: scale(1.06);
  }
}
@media (prefers-reduced-motion: reduce) {
  .side-recent__link:hover .side-recent__thumb img {
    transform: none;
  }
}
</style>
