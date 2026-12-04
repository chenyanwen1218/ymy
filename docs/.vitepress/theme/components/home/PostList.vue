<script setup lang="ts">
/* 首页文章列表：第 1 页最上面一行最新的即刻，然后是这一页的文章卡片 + 分页；还没有文章时告诉用户怎么写第一篇 */
import Icon from '../Icon.vue'
import PostCard from './PostCard.vue'
import Pagination from './Pagination.vue'
import MomentsTicker from '../moments/MomentsTicker.vue'
import { useHomePagination } from '../../composables/useBlog'

const { current, total, list } = useHomePagination()

const example = `---
title: 我的第一篇笔记
date: 2026-11-30 10:00:00
---

正文从这里开始写。`
</script>

<template>
  <div class="home-posts">
    <MomentsTicker v-if="current === 1" />

    <template v-if="list.length">
      <PostCard v-for="(p, i) in list" :key="p.url" :post="p" :reverse="i % 2 === 1" />
    </template>

    <section v-else class="blog-card home-posts__empty">
      <span class="home-posts__empty-icon"><Icon name="file" :size="26" /></span>
      <h2 class="home-posts__empty-title">还没有文章</h2>
      <p class="home-posts__empty-text">
        在 <code>docs/posts/</code> 文件夹里新建一个 <code>.md</code> 文件，它就会出现在这里。文件开头写上标题和发布时间，例如：
      </p>
      <pre class="home-posts__empty-code"><code>{{ example }}</code></pre>
    </section>

    <Pagination v-if="total > 1" :current="current" :total="total" />
  </div>
</template>

<style scoped>
.home-posts {
  container: home-posts / inline-size;
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
}

.home-posts__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 44px 24px 40px;
  text-align: center;
}
.home-posts__empty-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
}
.home-posts__empty-title {
  margin-top: 16px;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--blog-text);
}
.home-posts__empty-text {
  max-width: 32em;
  margin-top: 8px;
  font-size: 15px;
  line-height: 1.8;
  color: var(--blog-text-2);
}
.home-posts__empty-text code {
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--blog-accent-softer);
  color: var(--blog-accent);
  font-family: var(--blog-font-mono);
  font-size: 0.875em;
  white-space: nowrap;
}
.home-posts__empty-code {
  width: 100%;
  max-width: 26em;
  margin: 16px 0 0;
  padding: 14px 18px;
  overflow-x: auto;
  border: 1px solid var(--blog-border);
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
  color: var(--blog-text-2);
  font-family: var(--blog-font-mono);
  font-size: 13px;
  line-height: 1.7;
  text-align: left;
}
</style>
