<script setup lang="ts">
/*
 * 首页文章卡片：封面 + 标题 + 信息行 + 摘要。
 * 列表够宽时封面和文字左右排（封面约占 42%），reverse 为 true 时封面在右；窄的时候封面在上。
 * 标题是主要链接；封面是同一个链接，但不进 Tab 顺序、读屏也跳过。
 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { link } from '../../composables/useBlog'
import type { PostData } from '../../types'

const props = defineProps<{ post: PostData; reverse?: boolean }>()

const href = computed(() => link.post(props.post))
const day = computed(() => props.post.date.slice(0, 10))
</script>

<template>
  <article class="blog-card is-hoverable post-card" :class="{ 'is-reverse': reverse }">
    <a class="post-card__cover" :href="href" tabindex="-1" aria-hidden="true">
      <img :src="link.asset(post.cover)" alt="" loading="lazy" decoding="async" />
    </a>

    <div class="post-card__body">
      <h2 class="post-card__title">
        <a class="post-card__link" :href="href"><span class="post-card__title-text">{{ post.title }}</span></a>
      </h2>

      <div class="blog-meta post-card__meta">
        <span v-if="post.sticky > 0" class="blog-meta__item post-card__sticky">
          <Icon name="pin" :size="14" />置顶
        </span>
        <span class="blog-meta__item">
          <Icon name="calendar" :size="14" />
          <span class="sr-only">发布于</span>
          <time :datetime="day">{{ day }}</time>
        </span>
        <span v-if="post.categories.length" class="blog-meta__item post-card__cats">
          <Icon name="folder" :size="14" />
          <span class="sr-only">分类</span>
          <template v-for="(c, i) in post.categories" :key="c">
            <span v-if="i" class="post-card__sep" aria-hidden="true">/</span>
            <a :href="link.category(c)">{{ c }}</a>
          </template>
        </span>
        <span class="blog-meta__item">
          <Icon name="timer" :size="14" />阅读约 {{ post.readingTime }} 分钟
        </span>
      </div>

      <p v-if="post.excerpt" class="post-card__excerpt">{{ post.excerpt }}</p>
    </div>
  </article>
</template>

<style scoped>
.post-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow: hidden;
  /* Safari：圆角裁切里的图片在放大动画时不会露出直角 */
  isolation: isolate;
}
/* 用键盘移到标题上时，和鼠标悬停的效果一样 */
.post-card:has(.post-card__link:focus-visible) {
  box-shadow: var(--blog-shadow-hover);
  border-color: var(--blog-border-glow);
}
.post-card {
  transition: box-shadow 0.3s var(--blog-ease), border-color 0.3s;
}
@media (hover: hover) {
  .post-card:hover {
    border-color: var(--blog-border-glow);
  }
}

/* 封面 */
.post-card__cover {
  position: relative;
  display: block;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  background: var(--blog-image-fallback);
}
.post-card__cover img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
  transition: transform 0.6s var(--blog-ease);
}
@media (hover: hover) {
  .post-card:hover .post-card__cover img {
    transform: scale(1.04);
  }
}
.post-card:has(.post-card__link:focus-visible) .post-card__cover img {
  transform: scale(1.04);
}
@media (prefers-reduced-motion: reduce) {
  .post-card .post-card__cover img {
    transform: none !important;
  }
}

/* 文字 */
.post-card__body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  padding: 18px 20px 22px;
}
.post-card__title {
  font-family: var(--blog-font-display);
  font-size: 20px;
  font-weight: 400;
  letter-spacing: 0.03em;
  line-height: 1.45;
  color: var(--blog-text);
  overflow-wrap: anywhere;
}
/* 上下各多出 9px 的可点区域（一行标题也有 44px 高），用负外边距抵消，不影响排版 */
.post-card__link {
  display: block;
  margin: -9px -6px;
  padding: 9px 6px;
  border-radius: 6px;
  transition: color 0.2s;
}
/* 焦点框收在可点区域里面，不压到下面的信息行 */
.post-card__link:focus-visible {
  outline-offset: -2px;
}
.post-card__title-text {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
}
@media (hover: hover) {
  .post-card__link:hover {
    color: var(--blog-accent);
  }
}

.post-card__meta {
  margin-top: 8px;
}
.post-card__sticky {
  color: var(--blog-accent);
  font-weight: 600;
}
.post-card__cats {
  flex-wrap: wrap;
  white-space: normal;
  min-width: 0;
}
.post-card__cats a {
  position: relative;
  white-space: nowrap;
  transition: color 0.2s;
}
/* 分类链接字小，用透明区域把可点范围扩大一些 */
.post-card__cats a::after {
  content: '';
  position: absolute;
  inset: -6px -3px;
}
@media (pointer: coarse) {
  .post-card__cats a::after {
    inset: -12px -4px;
  }
}
.post-card__sep {
  color: var(--blog-border-strong);
}

.post-card__excerpt {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
  margin-top: 10px;
  font-size: 14.5px;
  line-height: 1.75;
  color: var(--blog-text-2);
  overflow-wrap: anywhere;
}

/* 列表够宽时左右排：奇数篇封面在左，偶数篇在右 */
@container home-posts (min-width: 600px) {
  .post-card {
    grid-template-columns: minmax(0, 42fr) minmax(0, 58fr);
    min-height: 230px;
  }
  .post-card.is-reverse {
    grid-template-columns: minmax(0, 58fr) minmax(0, 42fr);
  }
  .post-card.is-reverse .post-card__cover {
    order: 2;
  }
  /* 封面跟着卡片高度拉满 */
  .post-card__cover {
    aspect-ratio: auto;
  }
  .post-card__body {
    padding: 26px 34px;
  }
  .post-card__title {
    font-size: 23px;
  }
  .post-card__title-text {
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }
  .post-card__meta {
    margin-top: 10px;
  }
  .post-card__excerpt {
    margin-top: 12px;
    font-size: 15px;
  }
}
</style>
