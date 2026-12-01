<script setup lang="ts">
/* 友链页 /links：说明卡片 + 友链卡片网格（来自 blog.config.ts 的 friends）+ links.md 的正文（申请友链） */
import { computed } from 'vue'
import { Content } from 'vitepress'
import Icon from '../Icon.vue'
import CardHead from './CardHead.vue'
import FriendAvatar from './FriendAvatar.vue'
import { useBlogConfig, link } from '../../composables/useBlog'

const theme = useBlogConfig()
const friends = computed(() => theme.value.friends ?? [])
</script>

<template>
  <div class="links">
    <section class="blog-card intro">
      <CardHead icon="users" title="友情链接" :meta="`${friends.length} 个`" />
      <p class="intro-text">这里是我常逛的网站和朋友们的博客。点开卡片会在新窗口打开。</p>
    </section>

    <ul v-if="friends.length" class="grid">
      <li v-for="f in friends" :key="f.link" class="grid-item">
        <a class="blog-card is-hoverable friend" :href="link.url(f.link)" target="_blank" rel="noopener">
          <FriendAvatar class="friend-avatar" :src="f.avatar" :name="f.name" />
          <span class="friend-info">
            <span class="friend-name">{{ f.name }}</span>
            <span v-if="f.descr" class="friend-descr">{{ f.descr }}</span>
          </span>
          <Icon class="friend-ext" name="external" :size="14" />
          <span class="sr-only">（在新窗口打开）</span>
        </a>
      </li>
    </ul>
    <p v-else class="blog-card empty">还没有添加友链。在 blog.config.ts 的 friends 里加一项，这里就会多一张卡片。</p>

    <article class="blog-card blog-article">
      <Content class="vp-doc" />
    </article>
  </div>
</template>

<style scoped>
.links {
  display: flex;
  flex-direction: column;
  gap: var(--blog-gap);
}

.intro {
  padding: 28px 32px 26px;
}
.intro-text {
  margin: 0;
  font-size: 15px;
  line-height: 1.8;
  color: var(--blog-text-2);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
  gap: 16px;
}
.grid-item {
  min-width: 0;
}
.friend {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  height: 100%;
  min-height: 92px;
  padding: 16px 34px 16px 18px;
}
.friend-avatar {
  transition: transform 0.9s cubic-bezier(0.65, 0, 0.35, 1);
}
.friend-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.friend-name {
  font-size: 16px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
.friend-descr {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  font-size: 13px;
  line-height: 1.6;
  color: var(--blog-text-3);
  overflow-wrap: anywhere;
}
.friend-ext {
  position: absolute;
  top: 14px;
  right: 14px;
  color: var(--blog-text-3);
  transition: color 0.2s;
}
.friend:hover .friend-name,
.friend:hover .friend-ext {
  color: var(--blog-accent);
}
@media (hover: hover) {
  .friend:hover .friend-avatar {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .friend:hover .friend-avatar {
    transform: none;
  }
}

.empty {
  margin: 0;
  padding: 28px 24px;
  text-align: center;
  font-size: 15px;
  color: var(--blog-text-3);
}

@media (max-width: 640px) {
  .intro {
    padding: 22px 16px 20px;
  }
}
</style>
