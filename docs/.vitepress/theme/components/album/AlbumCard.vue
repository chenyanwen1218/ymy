<script setup lang="ts">
/*
 * 相册首页的一张卡片：像一张贴着和纸胶带的拍立得，照片多的相册后面还叠着一两张。
 * 每张卡片按网址名固定歪一点点（每次打开都一样），鼠标移上去或用键盘选中时摆正、抬起来。
 * pending：博主刚建好、网站还没生成它的页面，这时不能点。
 */
import { computed } from 'vue'
import { withBase } from 'vitepress'
import Icon from '../Icon.vue'
import type { AlbumSummary } from './album'
import { imageUrl } from './store'

const props = defineProps<{ album: AlbumSummary; pending?: boolean }>()

/** 按网址名算出固定的角度：±0.8° 到 ±2.6° 之间 */
function tiltOf(key: string) {
  let h = 0x811c9dc5
  for (const ch of key) {
    h ^= ch.charCodeAt(0)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  const t = (h % 1000) / 999
  const sign = (h >>> 10) & 1 ? 1 : -1
  return Math.round(sign * (0.8 + t * 1.8) * 10) / 10
}

const style = computed(() => ({ '--tilt': `${tiltOf(props.album.slug)}deg` }))
const href = computed(() => withBase(`/album/${props.album.slug}`))
</script>

<template>
  <component
    :is="pending ? 'div' : 'a'"
    class="polaroid"
    :class="{ 'is-pending': pending }"
    :href="pending ? undefined : href"
    :style="style"
  >
    <span v-if="album.count > 2" class="polaroid__sheet is-back" aria-hidden="true" />
    <span v-if="album.count > 1" class="polaroid__sheet is-mid" aria-hidden="true" />
    <span class="polaroid__paper">
      <span class="polaroid__tape" aria-hidden="true" />
      <span class="polaroid__photo">
        <img
          v-if="album.cover"
          :src="imageUrl(album.cover.thumb)"
          alt=""
          :width="album.cover.width || undefined"
          :height="album.cover.height || undefined"
          loading="lazy"
          decoding="async"
        />
        <span v-else class="polaroid__blank" aria-hidden="true">
          <Icon name="camera" :size="30" />
        </span>
      </span>
      <span class="polaroid__title">{{ album.title }}</span>
      <span class="polaroid__meta">
        <span>{{ album.count }} 张</span>
        <template v-if="album.date">
          <span aria-hidden="true">·</span>
          <time :datetime="album.date">{{ album.date }}</time>
        </template>
      </span>
      <span v-if="pending" class="polaroid__pending">网站更新后（约一分钟）就能打开</span>
    </span>
  </component>
</template>

<style scoped>
.polaroid {
  --paper: #fffefe;
  --sheet-1: #fbf1f5;
  --sheet-2: #f6e6ed;
  --paper-shadow: 0 1px 3px rgba(120, 50, 80, 0.1), 0 10px 22px rgba(150, 60, 100, 0.12);
  position: relative;
  display: block;
  /* 留出叠在后面的那几张和胶带露出来的地方 */
  margin: 12px 6px 6px;
  border-radius: 4px;
  color: var(--blog-text);
}
.dark .polaroid {
  --paper: #3b2533;
  --sheet-1: #33202c;
  --sheet-2: #2b1925;
  --paper-shadow: 0 1px 3px rgba(10, 2, 6, 0.4), 0 10px 24px rgba(10, 2, 6, 0.36);
}
.polaroid__paper,
.polaroid__sheet {
  border-radius: 4px;
  box-shadow: var(--paper-shadow);
  transition: transform 0.45s var(--blog-ease), box-shadow 0.45s var(--blog-ease);
}
.polaroid__sheet {
  position: absolute;
  inset: 0;
}
.polaroid__sheet.is-mid {
  background: var(--sheet-1);
  transform: rotate(calc(var(--tilt) * -1.4)) translate(3px, 1px);
}
.polaroid__sheet.is-back {
  background: var(--sheet-2);
  transform: rotate(calc(var(--tilt) * 1.6 + 2deg)) translate(-4px, 3px);
}
.polaroid__paper {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 10px 12px;
  background: var(--paper);
  transform: rotate(var(--tilt));
}
.polaroid__tape {
  position: absolute;
  top: -9px;
  left: 50%;
  width: 62px;
  height: 20px;
  transform: translateX(-50%) rotate(calc(var(--tilt) * -1.5 - 2deg));
  background:
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.28) 0 4px, transparent 4px 8px),
    color-mix(in srgb, var(--blog-accent) 30%, rgba(255, 236, 242, 0.75));
  box-shadow: 0 1px 2px rgba(120, 50, 80, 0.12);
  opacity: 0.92;
}
.dark .polaroid__tape {
  background:
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0 4px, transparent 4px 8px),
    color-mix(in srgb, var(--blog-accent) 48%, transparent);
}
.polaroid__photo {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 2px;
  background: var(--blog-card-alt);
}
.polaroid__photo img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
}
.polaroid__blank {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: color-mix(in srgb, var(--blog-accent) 55%, transparent);
  background: linear-gradient(135deg, var(--blog-accent-softer), var(--blog-accent-soft));
}
.polaroid__title {
  margin-top: 8px;
  overflow: hidden;
  font-family: var(--blog-font-display);
  font-size: 17px;
  line-height: 1.45;
  letter-spacing: 0.03em;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.polaroid__meta {
  display: flex;
  justify-content: center;
  gap: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--blog-text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.polaroid__pending {
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
  color: var(--blog-accent);
}

/* 鼠标移上去、用键盘选中：摆正、抬起来，后面那几张散开一点 */
a.polaroid:focus-visible {
  outline: none;
}
a.polaroid:focus-visible .polaroid__paper {
  outline: 2px solid var(--blog-accent);
  outline-offset: 3px;
}
a.polaroid:focus-visible .polaroid__paper,
a.polaroid:hover .polaroid__paper {
  transform: rotate(0deg) translateY(-4px);
  box-shadow: var(--paper-shadow), 0 18px 36px rgba(150, 60, 100, 0.14);
}
a.polaroid:focus-visible .is-mid,
a.polaroid:hover .is-mid {
  transform: rotate(calc(var(--tilt) * -2.2)) translate(5px, 0);
}
a.polaroid:focus-visible .is-back,
a.polaroid:hover .is-back {
  transform: rotate(calc(var(--tilt) * 2.4 + 3deg)) translate(-7px, 3px);
}
a.polaroid:hover .polaroid__title {
  color: var(--blog-accent);
}
@media (prefers-reduced-motion: reduce) {
  .polaroid__paper,
  .polaroid__sheet {
    transition: none;
  }
}
</style>
