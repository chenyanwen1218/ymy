<script setup lang="ts">
/* 手册文章页侧栏：当前章节的文章列表，当前这篇高亮 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { link } from '../../composables/useBlog'
import { getHandbookChapter, useCurrentHandbookItem } from '../../composables/useHandbook'

const item = useCurrentHandbookItem()
const chapter = computed(() => (item.value ? getHandbookChapter(item.value) : undefined))
const heading = computed(() => chapter.value?.name || item.value?.part || 'AI 手册')
</script>

<template>
  <nav v-if="item && chapter" class="blog-card blog-widget hb-chapter-card" aria-labelledby="hb-chapter-card-title">
    <h2 id="hb-chapter-card-title" class="blog-widget__title">
      <Icon name="book" :size="16" />
      <span class="hb-chapter-card__heading">{{ heading }}</span>
      <a class="blog-widget__more" :href="link.url('/handbook')">全部</a>
    </h2>
    <ol class="hb-chapter-card__list">
      <li v-for="x in chapter.items" :key="x.url">
        <a
          class="hb-chapter-card__link"
          :class="{ 'is-current': x.url === item.url }"
          :href="link.url(x.url)"
          :aria-current="x.url === item.url ? 'page' : undefined"
        >{{ x.title }}</a>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
.hb-chapter-card__heading {
  min-width: 0;
  overflow-wrap: anywhere;
}
.hb-chapter-card__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.hb-chapter-card__link {
  display: block;
  padding: 7px 10px;
  margin: 0 -10px;
  border-radius: var(--blog-radius-sm);
  font-size: 14px;
  line-height: 1.55;
  color: var(--blog-text-2);
  overflow-wrap: anywhere;
  transition: background 0.2s, color 0.2s;
}
.hb-chapter-card__link:hover {
  color: var(--blog-accent);
  background: var(--blog-accent-softer);
}
.hb-chapter-card__link.is-current {
  color: var(--blog-accent);
  background: var(--blog-accent-soft);
  font-weight: 600;
}
@media (max-width: 900px), (pointer: coarse) {
  .hb-chapter-card__link {
    padding-top: 11px;
    padding-bottom: 11px;
  }
}
</style>
