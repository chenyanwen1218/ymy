<script setup lang="ts">
/* 手册文章页顶部的横幅：标题、「转载」标记、所属分组、字数、阅读时长、阅读量 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import Icon from '../Icon.vue'
import { coverFor, formatCount, link, useBlogConfig } from '../../composables/useBlog'
import { useCurrentHandbookItem } from '../../composables/useHandbook'
import { useBusuanzi } from '../../composables/useBusuanzi'

const { page } = useData()
const theme = useBlogConfig()
const item = useCurrentHandbookItem()
const { pagePv, failed } = useBusuanzi()

const title = computed(() => item.value?.title || page.value.title)
const group = computed(() => [item.value?.part, item.value?.chapter].filter(Boolean).join(' · '))
// 每篇手册文章从默认封面里按地址固定挑一张做顶图
const cover = computed(() => link.asset(coverFor(item.value?.url ?? page.value.relativePath, theme.value.defaultCovers, theme.value.banner)))
const showPv = computed(() => theme.value.busuanzi && !failed.value)
</script>

<template>
  <div class="blog-banner blog-post-header hb-header">
    <img v-if="!theme.siteBackground" class="blog-banner__img" :src="cover" alt="" fetchpriority="high" decoding="async" />
    <div class="blog-banner__inner hb-header__inner">
      <h1 class="blog-page-header__title hb-header__title">{{ title }}</h1>

      <div v-if="item" class="blog-meta hb-header__meta">
        <span class="hb-header__badge">转载</span>
        <a class="blog-meta__item hb-header__link" :href="link.url('/handbook')">
          <Icon name="book" :size="15" />
          <span>AI 手册</span>
        </a>
        <span v-if="group" class="blog-meta__item hb-header__group">{{ group }}</span>
      </div>
      <div v-if="item" class="blog-meta hb-header__meta">
        <span class="blog-meta__item" :title="`共 ${item.words} 字`">
          <Icon name="file" :size="15" />
          <span>{{ formatCount(item.words) }} 字</span>
        </span>
        <span class="blog-meta__item">
          <Icon name="clock" :size="15" />
          <span><span class="sr-only">阅读时长</span>约 {{ item.readingTime }} 分钟</span>
        </span>
        <span v-if="showPv" class="blog-meta__item">
          <Icon name="eye" :size="15" />
          <span>阅读量 {{ pagePv ?? '…' }}</span>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hb-header {
  min-height: 400px;
  padding: calc(var(--blog-nav-h) + 28px) 0 44px;
}
.hb-header__inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.hb-header__title {
  max-width: 920px;
  margin-bottom: 10px;
}
.hb-header__meta {
  justify-content: center;
  gap: 6px 18px;
  font-size: 14px;
  color: var(--blog-on-image-2);
}
.hb-header__badge {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  padding: 0 10px;
  border: 1px solid var(--blog-on-image-2);
  border-radius: 999px;
  font-size: 13px;
  line-height: 1;
  color: var(--blog-on-image);
  white-space: nowrap;
}
.hb-header__group {
  white-space: normal;
  overflow-wrap: anywhere;
}
.hb-header__link {
  position: relative;
  color: var(--blog-on-image);
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 3px;
  transition: text-decoration-color 0.2s;
}
.hb-header__link:hover {
  color: var(--blog-on-image);
  text-decoration-color: currentColor;
}
.hb-header__link:focus-visible {
  outline-color: var(--blog-on-image);
  border-radius: 2px;
}

@media (max-width: 640px) {
  .hb-header {
    min-height: 300px;
    padding: calc(var(--blog-nav-h) + 20px) 0 32px;
  }
  .hb-header__title {
    font-size: clamp(22px, 6.4vw, 28px);
    margin-bottom: 6px;
  }
  .hb-header__meta {
    gap: 4px 14px;
    font-size: 13px;
  }
}
@media (max-width: 640px), (pointer: coarse) {
  .hb-header__link::after {
    content: '';
    position: absolute;
    inset: -12px -4px;
  }
}
</style>
