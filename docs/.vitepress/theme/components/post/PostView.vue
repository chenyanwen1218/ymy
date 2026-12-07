<script setup lang="ts">
/* 文章页主栏：正文卡片（正文、标签、版权）→ 上一篇下一篇 → 相关推荐 → 评论 */
import { Content } from 'vitepress'
import Icon from '../Icon.vue'
import { link, useCurrentPost } from '../../composables/useBlog'
import { useImageZoom } from '../../composables/useImageZoom'
import { useInkFigures } from '../../composables/useInkFigures'
import PostCopyright from './PostCopyright.vue'
import PostNav from './PostNav.vue'
import RelatedPosts from './RelatedPosts.vue'
import PostComments from './PostComments.vue'

const post = useCurrentPost()

// 只给文章正文里的图片加放大，选择器和 TocCard 读标题用的是同一张卡片。
// 手写页（/ink/drawings/ 下的位图）不加：它们会换成手写展示，有自己的全屏放大
useImageZoom('.blog-post-article .vp-doc img:not([src*="/ink/drawings/"])')
useInkFigures()
</script>

<template>
  <div class="blog-post">
    <article class="blog-card blog-article blog-post-article">
      <Content class="vp-doc" />

      <footer v-if="post" class="blog-post-article__footer">
        <ul v-if="post.tags.length" class="blog-post-tags" aria-label="文章标签">
          <li v-for="tag in post.tags" :key="tag">
            <a class="blog-chip blog-post-tags__chip" :href="link.tag(tag)">
              <Icon name="tag" :size="13" />
              <span>{{ tag }}</span>
            </a>
          </li>
        </ul>
        <PostCopyright :post="post" />
      </footer>
    </article>

    <template v-if="post">
      <PostNav :post="post" />
      <RelatedPosts :post="post" />
      <PostComments :post="post" />
    </template>
  </div>
</template>

<style scoped>
.blog-post {
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
  min-width: 0;
}
.blog-post-article__footer {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 36px;
  padding-top: 24px;
  border-top: 1px solid var(--blog-border);
}
.blog-post-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.blog-post-tags > li {
  min-width: 0;
  max-width: 100%;
}
/* 标签文字不换行；特别长的标签在卡片边上省略，不撑破卡片 */
.blog-post-tags__chip {
  position: relative;
  max-width: 100%;
}
.blog-post-tags__chip > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 触屏上标签看起来不变大，但可点区域撑到 44px 高（行距留够，相邻两行不重叠） */
@media (max-width: 640px), (pointer: coarse) {
  .blog-post-tags {
    gap: 12px 10px;
  }
  .blog-post-tags__chip {
    min-height: 32px;
  }
  .blog-post-tags__chip::after {
    content: '';
    position: absolute;
    inset: -6px 0;
  }
}
@media (max-width: 640px) {
  .blog-post-article__footer {
    margin-top: 28px;
    padding-top: 20px;
  }
}
</style>
