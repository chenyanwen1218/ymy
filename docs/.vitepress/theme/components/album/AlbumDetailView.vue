<script setup lang="ts">
/*
 * 单个相册 /album/<网址名>：名字、介绍，下面是照片墙，点照片看大图。
 * 相册数据由 docs/album/[slug].paths.ts 放在这个页面的 params.album 里。
 * 博主模式下可以上传照片、改说明、换封面、删照片、删相册（owner/AlbumDetailOwner.vue，只在博主的浏览器里才下载）；
 * 改完以后网站要等重新部署（约一分钟），这之前页面先按这个标签页里记下的样子显示。
 */
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import CardHead from '../pages/CardHead.vue'
import Icon from '../Icon.vue'
import PhotoGrid from './PhotoGrid.vue'
import type { Album, AlbumPhoto } from './album'
import { deletedAlbums, imageUrl, sessionAlbums } from './store'
import { openLightbox } from './lightbox'
import { useOwner } from '../../composables/useOwner'

const AlbumDetailOwner = defineAsyncComponent(() => import('./owner/AlbumDetailOwner.vue'))
// 提示条放在这里而不是博主工具里：删掉相册以后博主工具就不显示了，提示条还要留着
const OwnerToast = defineAsyncComponent(() => import('./owner/OwnerToast.vue'))

const { params } = useData()
const owner = useOwner()

const slug = computed(() => String(params.value?.slug ?? ''))
const built = computed(() => (params.value?.album as Album | undefined) ?? null)
const deleted = computed(() => owner.isOwner.value && deletedAlbums.has(slug.value))
const album = computed<Album | null>(() => {
  if (deleted.value) return null
  return (owner.isOwner.value && sessionAlbums.get(slug.value)) || built.value
})

/** 博主点了哪张照片的「…」 */
const editing = ref<AlbumPhoto | null>(null)
const grid = ref<InstanceType<typeof PhotoGrid> | null>(null)
const opening = ref(false)
/** 正在看的大图。离开这一页时还开着就关掉（大图挂在 body 上，不跟着页面一起换掉） */
let lightbox: { destroy(): void } | null = null
onBeforeUnmount(() => lightbox?.destroy())

async function open(index: number) {
  const a = album.value
  if (!a || opening.value) return
  opening.value = true
  try {
    const pswp = await openLightbox(
      a.photos.map((p) => ({ src: imageUrl(p.src), thumb: imageUrl(p.thumb), width: p.width, height: p.height, caption: p.caption, date: p.date })),
      index,
      (i) => grid.value?.thumbAt(i)
    )
    lightbox = pswp
    pswp.on('destroy', () => {
      if (lightbox === pswp) lightbox = null
    })
  } catch {
    // 看大图的代码没下载下来（例如断网）：直接打开这张大图
    location.href = imageUrl(a.photos[index].src)
  } finally {
    opening.value = false
  }
}
</script>

<template>
  <section class="blog-card album-detail">
    <template v-if="album">
      <CardHead
        icon="images"
        :title="album.title"
        :meta="`${album.photos.length} 张`"
        link-text="全部相册"
        :link-href="withBase('/album')"
      />
      <p v-if="album.description" class="album-detail__desc">{{ album.description }}</p>
      <p v-if="album.date" class="blog-meta album-detail__meta">
        <span class="blog-meta__item">
          <Icon name="calendar" :size="14" />
          <span class="sr-only">相册日期</span>
          <time :datetime="album.date">{{ album.date }}</time>
        </span>
      </p>

      <AlbumDetailOwner v-if="owner.isOwner.value" :album="album" :editing="editing" @close-edit="editing = null" />

      <PhotoGrid
        v-if="album.photos.length"
        ref="grid"
        class="album-detail__grid"
        :photos="album.photos"
        :cover-id="album.cover"
        :editable="owner.isOwner.value"
        @open="open"
        @edit="editing = $event"
      />
      <div v-else class="album-detail__empty">
        <Icon name="image-plus" :size="30" />
        <p v-if="owner.isOwner.value">这个相册还是空的，点「上传照片」放几张进来吧。</p>
        <p v-else>这个相册还是空的，照片正在路上。</p>
      </div>
    </template>

    <div v-else class="album-detail__empty">
      <Icon name="trash" :size="28" />
      <p>{{ deleted ? '这个相册已经删掉了。网站更新以后，这个页面就没有了。' : '找不到这个相册。' }}</p>
      <a class="blog-btn is-ghost" :href="withBase('/album')">
        <Icon name="arrow-left" :size="16" />
        <span>回到全部相册</span>
      </a>
    </div>

    <OwnerToast v-if="owner.isOwner.value" />
  </section>
</template>

<style scoped>
.album-detail {
  padding: 28px 32px 32px;
}
.album-detail :deep(.head) {
  margin-bottom: 14px;
}
.album-detail__desc {
  margin: 0 0 6px;
  font-size: 15px;
  line-height: 1.75;
  color: var(--blog-text-2);
  overflow-wrap: anywhere;
  white-space: pre-line;
}
.album-detail__meta {
  margin: 0 0 18px;
}
.album-detail__grid {
  margin-top: 18px;
}
.album-detail__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 36px 12px 24px;
  text-align: center;
  font-size: 15px;
  color: var(--blog-text-3);
}
.album-detail__empty p {
  margin: 0;
}
.album-detail__empty > .blog-icon {
  color: var(--blog-accent);
}

@media (max-width: 640px) {
  .album-detail {
    padding: 22px 12px 18px;
  }
  .album-detail :deep(.head) {
    padding-inline: 4px;
  }
  .album-detail__desc,
  .album-detail__meta {
    padding-inline: 4px;
  }
}
</style>
