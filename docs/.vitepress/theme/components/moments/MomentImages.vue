<script setup lang="ts">
/*
 * 一条即刻里的照片：1 张按原来的比例显示（太长太扁的会裁一点），2~4 张排两列，5~9 张排三列，都是方格。
 * 点一张打开大图，可以左右滑着看这一条里的其他照片。
 * 每张照片是一个链接：看大图的代码没下载下来时，点了直接打开这张照片；按住 Ctrl 点是在新标签页打开。
 */
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import type { MomentImage } from './types'

const props = defineProps<{
  images: MomentImage[]
  /** 刚发布、网站还没更新的：用浏览器里的照片 */
  local?: { full: string[]; thumb: string[] }
}>()

const root = ref<HTMLElement>()

const count = computed(() => props.images.length)
const cols = computed(() => (count.value === 1 ? 1 : count.value <= 4 ? 2 : 3))

/** 1 张时的宽高比，限制在 9:16 到 16:9 之间 */
const ratio = computed(() => {
  const img = props.images[0]
  const r = img && img.width > 0 && img.height > 0 ? img.width / img.height : 4 / 3
  return Math.min(16 / 9, Math.max(9 / 16, r)).toFixed(4)
})

const fullUrl = (i: number) => props.local?.full[i] ?? withBase(props.images[i].src)
const thumbUrl = (i: number) => props.local?.thumb[i] ?? withBase(props.images[i].thumb || props.images[i].src)

function label(i: number) {
  return count.value === 1 ? '查看大图' : `查看大图：第 ${i + 1} 张，共 ${count.value} 张`
}

async function open(i: number, e: MouseEvent) {
  // 按住 Ctrl、Shift 之类的键点，或者点的是中键：交给浏览器（在新标签页打开照片）
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  const cells = Array.from(root.value?.querySelectorAll<HTMLElement>('.mi__cell') ?? [])
  const items = props.images.map((img, k) => ({
    src: fullUrl(k),
    thumb: thumbUrl(k),
    width: img.width,
    height: img.height,
    element: cells[k],
    alt: `照片 ${k + 1}`
  }))
  try {
    const { openLightbox } = await import('./lightbox')
    openLightbox(items, i)
  } catch {
    // 看大图的代码没下载下来（比如网断了）：直接打开这张照片
    window.open(items[i].src, '_blank', 'noopener')
  }
}
</script>

<template>
  <div ref="root" class="mi" :class="`is-${cols}`" :style="cols === 1 ? { '--r': ratio } : undefined">
    <a
      v-for="(img, i) in images"
      :key="i"
      class="mi__cell"
      :href="fullUrl(i)"
      target="_blank"
      rel="noopener"
      :aria-label="label(i)"
      @click="open(i, $event)"
    >
      <img :src="thumbUrl(i)" alt="" :width="img.width" :height="img.height" loading="lazy" decoding="async" />
    </a>
  </div>
</template>

<style scoped>
.mi {
  --long: 340px;
  display: grid;
  gap: 4px;
  margin-top: 12px;
}
.mi.is-1 {
  /* 长边最长 340px：横图宽 340px，竖图高 340px */
  width: min(100%, calc(var(--long) * min(1, var(--r))));
}
.mi.is-1 .mi__cell {
  aspect-ratio: var(--r);
}
.mi.is-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: min(100%, 300px);
}
.mi.is-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: min(100%, 420px);
}
.mi__cell {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: 8px;
  background: var(--blog-card-alt);
  /* Safari：圆角裁切里的图片放大时不露出直角 */
  isolation: isolate;
}
.mi.is-1 .mi__cell {
  border-radius: var(--blog-radius-sm);
}
.mi__cell img {
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
  transition: transform 0.5s var(--blog-ease), filter 0.3s;
}
@media (hover: hover) {
  .mi__cell:hover img {
    transform: scale(1.04);
    filter: brightness(1.04);
  }
}
.mi__cell:focus-visible {
  outline-offset: 2px;
}
@media (max-width: 640px) {
  .mi {
    --long: 280px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mi__cell img {
    transition: none;
    transform: none !important;
  }
}
</style>
