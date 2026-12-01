<script setup lang="ts">
/* 相关推荐：标签重合最多的 3 篇；一篇都没有就不显示 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { getRelated, link } from '../../composables/useBlog'
import type { PostData } from '../../types'

const props = defineProps<{ post: PostData }>()
const list = computed(() => getRelated(props.post, 3))
</script>

<template>
  <section v-if="list.length" class="blog-card blog-post-section" aria-labelledby="blog-post-related-title">
    <h2 id="blog-post-related-title" class="blog-post-section__title">
      <Icon name="book" :size="18" />
      <span>相关推荐</span>
    </h2>
    <ul class="blog-post-related">
      <li v-for="p in list" :key="p.url" class="blog-post-related__cell">
        <a class="blog-post-related__item" :href="link.post(p)">
          <span class="blog-post-related__thumb">
            <img :src="link.asset(p.cover)" alt="" loading="lazy" decoding="async" />
          </span>
          <span class="blog-post-related__body">
            <span class="blog-post-related__title">{{ p.title }}</span>
            <time class="blog-post-related__date" :datetime="p.date.replace(' ', 'T')">
              <Icon name="calendar" :size="13" />
              {{ p.date.slice(0, 10) }}
            </time>
          </span>
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.blog-post-related {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}
.blog-post-related__cell {
  min-width: 0;
}
.blog-post-related__item {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  border-radius: var(--blog-radius-sm);
}
.blog-post-related__thumb {
  display: block;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-image-fallback);
}
.blog-post-related__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.6s var(--blog-ease);
}
.blog-post-related__item:hover .blog-post-related__thumb img {
  transform: scale(1.05);
}
.blog-post-related__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.blog-post-related__title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
.blog-post-related__item:hover .blog-post-related__title {
  color: var(--blog-accent);
}
.blog-post-related__date {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  line-height: 1.5;
  color: var(--blog-text-3);
  white-space: nowrap;
}

/* 手机上改成一行一篇：左边小图，右边标题和日期 */
@media (max-width: 640px) {
  .blog-post-related {
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
  }
  .blog-post-related__item {
    flex-direction: row;
    align-items: center;
    gap: 12px;
  }
  .blog-post-related__thumb {
    flex: none;
    width: 112px;
  }
  .blog-post-related__body {
    flex: 1;
  }
}
</style>
