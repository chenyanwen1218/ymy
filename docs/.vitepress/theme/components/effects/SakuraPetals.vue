<script setup lang="ts">
/*
 * 樱花花瓣。mode="banner"：放在首页横幅里；mode="ambient"：全站背景里零星飘落（手机上不显示）。
 * 只在浏览器里运行：使用的地方都包在 <ClientOnly> 里，并且按需加载。具体怎么画见 sakura.ts。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { createSakura, type SakuraMode } from './sakura'

const props = defineProps<{ mode: SakuraMode }>()

const el = ref<HTMLCanvasElement | null>(null)
let destroy: (() => void) | undefined

onMounted(() => {
  if (el.value) destroy = createSakura(el.value, props.mode)
})
onBeforeUnmount(() => destroy?.())
</script>

<template>
  <canvas ref="el" class="blog-fx-petals" :class="`is-${mode}`" aria-hidden="true" />
</template>

<style>
.blog-fx-petals {
  display: block;
  pointer-events: none;
}
/* 横幅：盖在图片和暗色遮罩上面、文字下面 */
.blog-fx-petals.is-banner {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
}
/* 全站背景：垫在所有内容下面，只在卡片之间的空隙里露出来 */
.blog-fx-petals.is-ambient {
  position: fixed;
  inset: 0;
  z-index: var(--blog-z-canvas);
  width: 100%;
  height: 100%;
}
@media (max-width: 767px), (pointer: coarse) {
  .blog-fx-petals.is-ambient {
    display: none;
  }
}
@media print {
  .blog-fx-petals {
    display: none;
  }
}
</style>
