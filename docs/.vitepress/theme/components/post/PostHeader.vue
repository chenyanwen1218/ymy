<script setup lang="ts">
/* 文章页顶部横幅：封面图 + 标题 + 两行文章信息（日期、分类 / 字数、阅读时长、阅读量） */
import { computed } from 'vue'
import { useData } from 'vitepress'
import Icon from '../Icon.vue'
import { formatCount, link, useBlogConfig, useCurrentPost } from '../../composables/useBlog'
import { useBusuanzi } from '../../composables/useBusuanzi'

const { page } = useData()
const theme = useBlogConfig()
const post = useCurrentPost()
const { pagePv, failed } = useBusuanzi()

const title = computed(() => post.value?.title || page.value.title)
const cover = computed(() => link.asset(post.value?.cover || theme.value.banner))
/** 不蒜子：关掉或请求失败时整项隐藏；还没拿到数字时显示 “…” */
const showPv = computed(() => Boolean(theme.value.busuanzi) && !failed.value)

/** 'YYYY-MM-DD HH:mm' → <time datetime> 要的 'YYYY-MM-DDTHH:mm' */
const toDatetime = (d: string) => d.replace(' ', 'T')
const day = (d: string) => d.slice(0, 10)
</script>

<template>
  <div class="blog-banner blog-post-header">
    <img v-if="!theme.siteBackground" class="blog-banner__img" :src="cover" alt="" fetchpriority="high" decoding="async" />
    <div class="blog-banner__inner blog-post-header__inner">
      <h1 class="blog-page-header__title blog-post-header__title">{{ title }}</h1>

      <template v-if="post">
        <div class="blog-meta blog-post-header__meta">
          <span class="blog-meta__item">
            <Icon name="calendar" :size="15" />
            <span>发表于</span>
            <time :datetime="toDatetime(post.date)" :title="post.date">{{ day(post.date) }}</time>
          </span>
          <span v-if="post.updated" class="blog-meta__item">
            <Icon name="history" :size="15" />
            <span>更新于</span>
            <time :datetime="toDatetime(post.updated)" :title="post.updated">{{ day(post.updated) }}</time>
          </span>
          <span v-if="post.categories.length" class="blog-meta__item blog-post-header__cats">
            <Icon name="folder-open" :size="15" />
            <span class="sr-only">分类：</span>
            <template v-for="(name, i) in post.categories" :key="name">
              <span v-if="i" class="blog-post-header__sep" aria-hidden="true">·</span>
              <a class="blog-post-header__link" :href="link.category(name)">{{ name }}</a>
            </template>
          </span>
        </div>

        <div class="blog-meta blog-post-header__meta">
          <span class="blog-meta__item" :title="`共 ${post.words} 字`">
            <Icon name="file" :size="15" />
            <span>{{ formatCount(post.words) }} 字</span>
          </span>
          <span class="blog-meta__item">
            <Icon name="clock" :size="15" />
            <span><span class="sr-only">阅读时长</span>约 {{ post.readingTime }} 分钟</span>
          </span>
          <span v-if="showPv" class="blog-meta__item">
            <Icon name="eye" :size="15" />
            <span>阅读量 {{ pagePv ?? '…' }}</span>
          </span>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.blog-post-header {
  min-height: 400px;
  padding: calc(var(--blog-nav-h) + 28px) 0 44px;
}
.blog-post-header__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.blog-post-header__title {
  max-width: 920px;
  margin-bottom: 10px;
}
.blog-post-header__meta {
  justify-content: center;
  gap: 6px 18px;
  font-size: 14px;
  color: var(--blog-on-image-2);
}
.blog-post-header__meta .blog-icon {
  opacity: 0.9;
}
/* 分类多的时候整个分类换到下一行；只有一行都放不下的超长分类名才在名字中间断开 */
.blog-post-header__cats {
  flex-wrap: wrap;
  justify-content: center;
  white-space: normal;
}
.blog-post-header__link {
  position: relative;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--blog-on-image);
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color 0.2s;
}
/* 盖过 .blog-meta a:hover 的主题色：压在图片上要保持浅色 */
.blog-post-header__link:hover {
  color: var(--blog-on-image);
  text-decoration-color: currentColor;
}
/* 主题色的焦点框压在图片上看不清，换成浅色 */
.blog-post-header__link:focus-visible {
  outline-color: var(--blog-on-image);
  border-radius: 2px;
}

@media (max-width: 640px) {
  .blog-post-header {
    min-height: 300px;
    padding: calc(var(--blog-nav-h) + 20px) 0 32px;
  }
  .blog-post-header__title {
    font-size: clamp(22px, 6.4vw, 28px);
    margin-bottom: 6px;
  }
  .blog-post-header__meta {
    gap: 4px 14px;
    font-size: 13px;
  }
}

/* 触屏上把分类链接的可点区域撑到 44px 高 */
@media (max-width: 640px), (pointer: coarse) {
  .blog-post-header__link::after {
    content: '';
    position: absolute;
    inset: -12px -4px;
  }
}
</style>
