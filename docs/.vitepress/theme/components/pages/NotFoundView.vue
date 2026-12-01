<script setup lang="ts">
/* 404 页：居中的一张卡片，两个按钮，下面列出最新 3 篇文章 */
import Icon from '../Icon.vue'
import { posts, link } from '../../composables/useBlog'

const latest = posts.slice(0, 3)
</script>

<template>
  <section class="blog-card notfound">
    <h1 class="code">
      <span aria-hidden="true">404</span>
      <span class="sr-only">404：页面不存在</span>
    </h1>
    <p class="msg">这个页面不存在，可能已经被移动或删除了。</p>

    <div class="actions">
      <a class="blog-btn action" :href="link.url('/')">
        <Icon name="home" :size="16" />
        <span>回到首页</span>
      </a>
      <a class="blog-btn is-ghost action" :href="link.url('/archives')">
        <Icon name="archive" :size="16" />
        <span>看看归档</span>
      </a>
    </div>

    <div v-if="latest.length" class="latest">
      <h2 class="latest-title">
        <Icon name="file" :size="16" />
        <span>最新文章</span>
      </h2>
      <ul class="latest-list">
        <li v-for="p in latest" :key="p.url">
          <a class="latest-link" :href="link.post(p)">
            <span class="latest-name">{{ p.title }}</span>
            <time class="latest-date" :datetime="p.date.slice(0, 10)">{{ p.date.slice(0, 10) }}</time>
          </a>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.notfound {
  max-width: 560px;
  margin: 24px auto 0;
  padding: 44px 40px 36px;
  text-align: center;
}
.code {
  margin: 0;
  font-size: clamp(72px, 18vw, 112px);
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
  color: var(--blog-text);
}
.msg {
  margin: 14px 0 0;
  font-size: 16px;
  line-height: 1.7;
  color: var(--blog-text-2);
  overflow-wrap: anywhere;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 28px;
}

.latest {
  margin-top: 36px;
  padding-top: 24px;
  border-top: 1px solid var(--blog-border);
  text-align: left;
}
.latest-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
  color: var(--blog-text);
}
.latest-title .blog-icon {
  color: var(--blog-accent);
}
.latest-link {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  min-height: 44px;
  padding: 10px 8px;
  margin: 0 -8px;
  border-radius: var(--blog-radius-sm);
  transition: background-color 0.2s;
}
.latest-link:hover {
  background: var(--blog-accent-softer);
}
.latest-name {
  min-width: 0;
  font-size: 15px;
  line-height: 1.55;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
.latest-link:hover .latest-name {
  color: var(--blog-accent);
}
.latest-date {
  flex: none;
  font-family: var(--blog-font-mono);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--blog-text-3);
}

@media (max-width: 900px) {
  .action {
    min-height: 44px;
  }
}
@media (max-width: 640px) {
  .notfound {
    margin-top: 8px;
    padding: 32px 18px 24px;
  }
}
@media (max-width: 400px) {
  .latest-link {
    flex-direction: column;
  }
}
</style>
