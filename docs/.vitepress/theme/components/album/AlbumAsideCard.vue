<script setup lang="ts">
/* 侧栏「相册」小卡片：最近的 6 张照片，排成两行小方块，点一下打开所在的相册。还没有照片时不显示 */
import { withBase } from 'vitepress'
import WidgetTitle from '../aside/WidgetTitle.vue'
import { data } from './albums.data'

const photos = data.latest
</script>

<template>
  <section v-if="photos.length" class="blog-card blog-widget">
    <WidgetTitle icon="images" title="相册" :more="withBase('/album')" more-label="查看全部相册" />
    <ul class="side-album">
      <li v-for="p in photos" :key="`${p.slug}/${p.id}`">
        <a class="side-album__link" :href="withBase(`/album/${p.slug}`)" :title="p.caption || p.album">
          <img :src="withBase(p.thumb)" :alt="p.caption || `相册「${p.album}」里的照片`" loading="lazy" decoding="async" />
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.side-album {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.side-album__link {
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 8px;
  background: var(--blog-card-alt);
}
.side-album__link img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.6s var(--blog-ease);
}
@media (hover: hover) {
  .side-album__link:hover img {
    transform: scale(1.06);
  }
}
@media (prefers-reduced-motion: reduce) {
  .side-album__link img {
    transition: none;
    transform: none !important;
  }
}
</style>
