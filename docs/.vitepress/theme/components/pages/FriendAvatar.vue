<script setup lang="ts">
/* 友链头像：外链图片加载失败时，换成一个圆形色块显示名字的第一个字 */
import { computed, onMounted, ref, watch } from 'vue'
import { link } from '../../composables/useBlog'

const props = defineProps<{ src?: string; name: string }>()

const failed = ref(!props.src)
const img = ref<HTMLImageElement | null>(null)
const initial = computed(() => (Array.from(props.name.trim())[0] ?? '?').toUpperCase())

watch(
  () => props.src,
  (src) => {
    failed.value = !src
  }
)

onMounted(() => {
  // 图片可能在页面脚本接管之前就已经加载失败（那时 @error 还没绑上），这里补查一次。
  // naturalWidth 为 0 也可能是没有写尺寸的 SVG，所以再用一个新请求确认（会走缓存）。
  const el = img.value
  if (!el || !el.complete || el.naturalWidth > 0) return
  const probe = new Image()
  probe.referrerPolicy = 'no-referrer'
  probe.onerror = () => {
    failed.value = true
  }
  probe.src = el.currentSrc || el.src
})
</script>

<template>
  <span class="avatar">
    <img
      v-if="!failed && src"
      ref="img"
      class="avatar-img"
      :src="link.asset(src)"
      alt=""
      width="56"
      height="56"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="failed = true"
    />
    <span v-else class="avatar-fallback" aria-hidden="true">{{ initial }}</span>
  </span>
</template>

<style scoped>
.avatar {
  flex: none;
  display: block;
  width: 56px;
  height: 56px;
  border-radius: 50%;
}
.avatar-img {
  width: 100%;
  height: 100%;
  max-width: none;
  border-radius: 50%;
  border: 1px solid var(--blog-border);
  background: var(--blog-card-alt);
  object-fit: cover;
}
.avatar-fallback {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
}
</style>
