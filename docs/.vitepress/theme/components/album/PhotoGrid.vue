<script setup lang="ts">
/*
 * 照片墙：每一行一样高、左右撑满（两端对齐），照片按原来的宽高比显示，不裁切。
 * 分行由 justify.ts 在渲染时算好（三种宽度各一种分法），写在每张照片的 style 里，样式按照片墙的宽度选用，
 * 所以构建出来的页面就已经排好，图片加载出来也不会跳。
 * 缩略图等滚到附近才加载。editable 为 true（博主模式）时每张照片右上角有一个「…」按钮。
 */
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'
import Icon from '../Icon.vue'
import { photoRatio, type AlbumPhoto } from './album'
import { TIER_TARGETS, planRows } from './justify'
import { imageUrl } from './store'
import { preloadLightbox } from './lightbox'

const props = defineProps<{
  photos: AlbumPhoto[]
  coverId?: string
  editable?: boolean
}>()

const emit = defineEmits<{
  open: [index: number]
  edit: [photo: AlbumPhoto]
}>()

const grid = ref<HTMLElement | null>(null)

/** 每张照片的 style：宽高比，和三档宽度下各自的排法 */
const styles = computed(() => {
  const ratios = props.photos.map(photoRatio)
  const plans = TIER_TARGETS.map((t) => planRows(ratios, t))
  return ratios.map((r, i) => {
    const s: Record<string, string | number> = { '--r': r }
    plans.forEach((plan, t) => {
      s[`--f${t}`] = plan[i].f
      s[`--k${t}`] = plan[i].k
      s[`--g${t}`] = plan[i].g
    })
    return s
  })
})

/** 第 i 张照片的缩略图（看大图时从这里放大出来） */
function thumbAt(i: number): HTMLElement | null {
  return grid.value?.querySelectorAll<HTMLElement>('.album-photo__img')[i] ?? null
}
defineExpose({ thumbAt })

function onClick(e: MouseEvent, i: number) {
  // 按着 Ctrl / ⌘ / Shift 或者用中键点：照常在新标签页打开大图
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  emit('open', i)
}
</script>

<template>
  <ul ref="grid" class="album-photos">
    <li v-for="(p, i) in photos" :key="p.id" class="album-photo" :style="styles[i]">
      <!-- 链接总是网站上的地址：刚上传的照片缩略图用浏览器里的临时地址（blob:），
           但链接不能用它，VitePress 会把 blob: 地址当成站内页面跳过去 -->
      <a
        class="album-photo__link"
        :href="withBase(p.src)"
        @click="onClick($event, i)"
        @pointerenter="preloadLightbox"
        @focus="preloadLightbox"
      >
        <img
          class="album-photo__img"
          :src="imageUrl(p.thumb)"
          :alt="p.caption || `第 ${i + 1} 张照片`"
          :width="p.width || undefined"
          :height="p.height || undefined"
          loading="lazy"
          decoding="async"
        />
        <span v-if="p.caption" class="album-photo__caption" aria-hidden="true">{{ p.caption }}</span>
      </a>
      <template v-if="editable">
        <span v-if="p.id === coverId" class="album-photo__badge">封面</span>
        <button
          type="button"
          class="album-photo__more"
          :aria-label="`编辑第 ${i + 1} 张照片`"
          title="编辑这张照片"
          @click="emit('edit', p)"
        >
          <Icon name="more" :size="18" />
        </button>
      </template>
    </li>
  </ul>
</template>

<style scoped>
.album-photos {
  --gap: 8px;
  /* 下面的 @container 按照片墙自己的宽度选排法 */
  container-type: inline-size;
  display: flex;
  flex-wrap: wrap;
  gap: var(--gap);
}
/* 宽度 = 这一行扣掉空隙后的宽度 × 占的比例；少算 0.1px，取整时不会被挤到下一行，剩下的由 flex-grow 补上 */
.album-photo {
  --f: var(--f0);
  --k: var(--k0);
  --g: var(--g0);
  position: relative;
  flex: var(--g) 0 calc((100% - (var(--k) - 1) * var(--gap)) * var(--f) - 0.1px);
  min-width: 0;
  overflow: hidden;
  /* 自成一层：圆角裁切放大的图片时不露直角，里面按钮的层级也只在这张照片里比 */
  isolation: isolate;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
}
@container (min-width: 440px) {
  .album-photo {
    --f: var(--f1);
    --k: var(--k1);
    --g: var(--g1);
  }
}
@container (min-width: 680px) {
  .album-photo {
    --f: var(--f2);
    --k: var(--k2);
    --g: var(--g2);
  }
}
/* 按宽高比撑出高度 */
.album-photo::before {
  content: '';
  display: block;
  padding-top: calc(100% / var(--r));
}
.album-photo__link {
  position: absolute;
  inset: 0;
  display: block;
  border-radius: inherit;
}
.album-photo__link:focus-visible {
  outline-offset: -3px;
}
.album-photo__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.6s var(--blog-ease);
}
@media (hover: hover) {
  .album-photo__link:hover .album-photo__img {
    transform: scale(1.03);
  }
}
.album-photo__caption {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 18px 10px 7px;
  background: linear-gradient(180deg, transparent, rgba(31, 13, 23, 0.62));
  color: #fff8fb;
  font-size: 13px;
  line-height: 1.45;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
.album-photo__badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--blog-accent);
  color: var(--blog-on-accent);
  font-size: 12px;
  line-height: 20px;
  pointer-events: none;
}
.album-photo__more {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  color: #fff8fb;
}
.album-photo__more::before {
  content: '';
  position: absolute;
  inset: 6px;
  z-index: -1;
  border-radius: 50%;
  background: rgba(31, 13, 23, 0.5);
  transition: background 0.2s;
}
.album-photo__more:hover::before {
  background: var(--blog-accent);
}
.album-photo__more:focus-visible {
  outline-offset: -4px;
  border-radius: 50%;
}

@media (max-width: 640px) {
  .album-photos {
    --gap: 6px;
  }
  .album-photo__caption {
    padding: 14px 8px 5px;
    font-size: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .album-photo__img {
    transition: none;
    transform: none !important;
  }
}
</style>
