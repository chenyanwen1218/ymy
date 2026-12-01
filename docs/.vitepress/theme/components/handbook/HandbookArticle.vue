<script setup lang="ts">
/* 手册文章页主栏：开头的出处说明 → 正文 → 上一篇下一篇 */
import { computed } from 'vue'
import { Content } from 'vitepress'
import Icon from '../Icon.vue'
import { link } from '../../composables/useBlog'
import { useImageZoom } from '../../composables/useImageZoom'
import { getHandbookNeighbors, licenseUrl, useCurrentHandbookItem } from '../../composables/useHandbook'

const item = useCurrentHandbookItem()
const nav = computed(() => (item.value ? getHandbookNeighbors(item.value) : {}))

// 和文章页用同一个类名，目录卡片和点图放大都按它找正文
useImageZoom('.blog-post-article .vp-doc img')
</script>

<template>
  <div class="hb-article">
    <article class="blog-card blog-article blog-post-article">
      <aside v-if="item" class="hb-source" aria-label="转载说明">
        <p>
          <Icon name="info" :size="15" />
          <span>
            本文转载自
            <a :href="item.source.url" target="_blank" rel="noopener">{{ item.source.name }}</a>，按
            <a :href="licenseUrl(item.source.license) || item.source.url" target="_blank" rel="license noopener">{{ item.source.license }}</a>
            许可协议转载。
          </span>
        </p>
        <p v-if="item.source.changes?.length" class="hb-source__changes">
          转载时的改动：{{ item.source.changes.join('；') }}。
        </p>
      </aside>

      <Content class="vp-doc" />
    </article>

    <nav v-if="nav.prev || nav.next" class="hb-nav" aria-label="上一篇和下一篇">
      <a v-if="nav.prev" class="blog-card is-hoverable hb-nav__item" :href="link.url(nav.prev.url)">
        <span class="hb-nav__label"><Icon name="arrow-left" :size="14" />上一篇</span>
        <span class="hb-nav__title">{{ nav.prev.title }}</span>
      </a>
      <a v-if="nav.next" class="blog-card is-hoverable hb-nav__item is-next" :href="link.url(nav.next.url)">
        <span class="hb-nav__label">下一篇<Icon name="arrow-right" :size="14" /></span>
        <span class="hb-nav__title">{{ nav.next.title }}</span>
      </a>
    </nav>
  </div>
</template>

<style scoped>
.hb-article {
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
  min-width: 0;
}

.hb-source {
  margin: 0 0 28px;
  padding: 12px 16px;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
  font-size: 14px;
  line-height: 1.75;
  color: var(--blog-text-2);
}
.hb-source p {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.hb-source .blog-icon {
  margin-top: 4px;
  color: var(--blog-accent);
}
.hb-source__changes {
  margin-top: 4px;
  padding-left: 23px;
  font-size: 13px;
  color: var(--blog-text-3);
}
.hb-source a {
  color: var(--blog-accent);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--blog-accent) 35%, transparent);
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}
.hb-source a:hover {
  color: var(--blog-accent-hover);
  text-decoration-color: currentColor;
}

.hb-nav {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--blog-gap);
}
.hb-nav__item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
  padding: 18px 22px;
}
.hb-nav__item.is-next {
  grid-column: 2;
  align-items: flex-end;
  text-align: right;
}
.hb-nav__label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--blog-text-3);
  white-space: nowrap;
}
.hb-nav__title {
  max-width: 100%;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.6;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
.hb-nav__item:hover .hb-nav__title {
  color: var(--blog-accent);
}

@media (max-width: 640px) {
  .hb-nav {
    grid-template-columns: minmax(0, 1fr);
  }
  .hb-nav__item.is-next {
    grid-column: auto;
  }
  .hb-source {
    margin-bottom: 22px;
  }
}
</style>
