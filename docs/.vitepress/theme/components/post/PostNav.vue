<script setup lang="ts">
/* 上一篇（更新的一篇）和下一篇（更早的一篇），用各自的封面做背景；没有的那一边不显示 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { getNeighbors, link } from '../../composables/useBlog'
import type { PostData } from '../../types'

const props = defineProps<{ post: PostData }>()
const nav = computed(() => getNeighbors(props.post))
</script>

<template>
  <nav
    v-if="nav.newer || nav.older"
    class="blog-post-nav"
    :class="{ 'is-single': !(nav.newer && nav.older) }"
    aria-label="上一篇和下一篇"
  >
    <a v-if="nav.newer" class="blog-banner blog-post-nav__item is-prev" :href="link.post(nav.newer)">
      <img class="blog-banner__img blog-post-nav__img" :src="link.asset(nav.newer.cover)" alt="" loading="lazy" decoding="async" />
      <span class="blog-post-nav__body">
        <span class="blog-post-nav__label"><Icon name="arrow-left" :size="14" />上一篇</span>
        <span class="blog-post-nav__title">{{ nav.newer.title }}</span>
      </span>
    </a>
    <a v-if="nav.older" class="blog-banner blog-post-nav__item is-next" :href="link.post(nav.older)">
      <img class="blog-banner__img blog-post-nav__img" :src="link.asset(nav.older.cover)" alt="" loading="lazy" decoding="async" />
      <span class="blog-post-nav__body">
        <span class="blog-post-nav__label">下一篇<Icon name="arrow-right" :size="14" /></span>
        <span class="blog-post-nav__title">{{ nav.older.title }}</span>
      </span>
    </a>
  </nav>
</template>

<style scoped>
.blog-post-nav {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--blog-gap);
}
.blog-post-nav.is-single {
  grid-template-columns: minmax(0, 1fr);
}
.blog-post-nav__item {
  min-width: 0;
  min-height: 140px;
  padding: 22px 28px;
  border-radius: var(--blog-radius);
  box-shadow: var(--blog-shadow);
  place-items: center start;
  transition: box-shadow 0.3s var(--blog-ease);
}
.blog-post-nav__item.is-next {
  place-items: center end;
  text-align: right;
}
/* 图片压暗一些（底下垫的是 --blog-image-fallback），浅色大图上也能看清白字 */
.blog-post-nav__img {
  opacity: 0.6;
  transition: transform 0.6s var(--blog-ease), opacity 0.3s;
}
.blog-post-nav__item:hover {
  box-shadow: var(--blog-shadow-hover);
}
.blog-post-nav__item:hover .blog-post-nav__img {
  opacity: 0.7;
  transform: scale(1.05);
}
.blog-post-nav__body {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
}
.is-next .blog-post-nav__body {
  align-items: flex-end;
}
.blog-post-nav__label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  line-height: 1.5;
  white-space: nowrap;
  color: var(--blog-on-image-2);
}
.blog-post-nav__title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  max-width: 100%;
  font-family: var(--blog-font-display);
  font-size: 19px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0.03em;
  color: var(--blog-on-image);
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .blog-post-nav {
    grid-template-columns: minmax(0, 1fr);
  }
  .blog-post-nav__item {
    min-height: 112px;
    padding: 18px 20px;
  }
  .blog-post-nav__title {
    font-size: 16px;
  }
}
</style>
