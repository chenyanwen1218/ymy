<script setup lang="ts">
/*
 * 相册首页 /album：所有相册排成一面拍立得墙，新的在前。
 * 博主模式下多一个「新建相册」（owner/AlbumIndexOwner.vue，只在博主的浏览器里才下载）；
 * 刚建好、刚删掉的相册在网站更新之前先按这个标签页里记下的样子显示。
 */
import { computed, defineAsyncComponent } from 'vue'
import CardHead from '../pages/CardHead.vue'
import Icon from '../Icon.vue'
import AlbumCard from './AlbumCard.vue'
import { data } from './albums.data'
import { sortAlbums, summarize } from './album'
import { deletedAlbums, sessionAlbums } from './store'
import { useOwner } from '../../composables/useOwner'

const AlbumIndexOwner = defineAsyncComponent(() => import('./owner/AlbumIndexOwner.vue'))

const owner = useOwner()
const built = new Set(data.albums.map((a) => a.slug))

const albums = computed(() => {
  if (!owner.isOwner.value) return data.albums
  const map = new Map(data.albums.map((a) => [a.slug, a]))
  for (const [slug, album] of sessionAlbums) map.set(slug, summarize(album))
  for (const slug of deletedAlbums) map.delete(slug)
  return sortAlbums([...map.values()])
})
</script>

<template>
  <section class="blog-card album-index">
    <CardHead icon="images" title="相册" :meta="`${albums.length} 个`" />

    <AlbumIndexOwner v-if="owner.isOwner.value" :taken="albums.map((a) => a.slug)" />

    <ul v-if="albums.length" class="album-index__grid">
      <li v-for="a in albums" :key="a.slug">
        <AlbumCard :album="a" :pending="!built.has(a.slug)" />
      </li>
    </ul>

    <div v-else class="album-empty">
      <span class="album-empty__frame" aria-hidden="true">
        <Icon name="camera" :size="34" />
      </span>
      <p class="album-empty__title">还没有相册</p>
      <p v-if="owner.isOwner.value" class="album-empty__text">点上面的「新建相册」，放进第一组照片吧。</p>
      <p v-else class="album-empty__text">博主还没有放照片，过些日子再来看看吧。</p>
    </div>
  </section>
</template>

<style scoped>
.album-index {
  padding: 28px 32px 36px;
}
.album-index__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
  gap: 30px 26px;
}

/* 空的时候：一张空着的拍立得 */
.album-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 24px 0 12px;
  text-align: center;
}
.album-empty__frame {
  display: grid;
  place-items: center;
  width: 120px;
  height: 136px;
  padding-bottom: 16px;
  margin-bottom: 18px;
  border: 1px solid var(--blog-border-strong);
  border-radius: 6px;
  background:
    linear-gradient(var(--blog-accent-softer), var(--blog-accent-softer)) 10px 10px / calc(100% - 20px) calc(100% - 36px) no-repeat,
    var(--blog-card);
  color: var(--blog-accent);
  transform: rotate(-3deg);
  box-shadow: var(--blog-shadow);
}
.album-empty__title {
  margin: 0;
  font-family: var(--blog-font-display);
  font-size: 19px;
  letter-spacing: 0.04em;
  color: var(--blog-text);
}
.album-empty__text {
  margin: 6px 0 0;
  font-size: 14px;
  color: var(--blog-text-3);
}

@media (max-width: 640px) {
  .album-index {
    padding: 22px 14px 28px;
  }
  .album-index__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 22px 12px;
  }
}
</style>
