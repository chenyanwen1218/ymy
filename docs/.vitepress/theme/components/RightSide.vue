<script setup lang="ts">
/* 右下角的悬浮按钮：阅读模式、明暗切换、目录（手机）、回到顶部 */
import Icon from './Icon.vue'
import { readMode, tocOpen, prefersReducedMotion } from '../composables/useUi'
import { useScrollState } from '../composables/useScrollState'
import { useThemeToggle } from '../composables/useThemeToggle'

defineProps<{ isPost: boolean }>()

const { y, progress } = useScrollState()
const { toggle } = useThemeToggle()

function toTop() {
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}
</script>

<template>
  <div class="blog-rightside">
    <button
      v-if="isPost"
      type="button"
      class="blog-rightside__btn"
      :class="{ 'is-on': readMode }"
      :aria-pressed="readMode"
      title="阅读模式"
      aria-label="阅读模式"
      @click="readMode = !readMode"
    >
      <Icon name="book" :size="18" />
    </button>
    <button
      type="button"
      class="blog-rightside__btn blog-theme-icon"
      title="切换浅色 / 深色"
      aria-label="切换浅色或深色模式"
      @click="toggle"
    >
      <Icon class="is-moon" name="moon" :size="18" />
      <Icon class="is-sun" name="sun" :size="18" />
    </button>
    <button
      v-if="isPost && !readMode"
      type="button"
      class="blog-rightside__btn is-toc"
      aria-controls="blog-post-toc"
      :aria-expanded="tocOpen"
      title="文章目录"
      aria-label="文章目录"
      @click="tocOpen = !tocOpen"
    >
      <Icon name="toc" :size="18" />
    </button>
    <button
      type="button"
      class="blog-rightside__btn is-top"
      :class="{ 'is-visible': y > 300 }"
      title="回到顶部"
      aria-label="回到顶部"
      @click="toTop"
    >
      <span v-if="progress > 0 && progress < 100" class="blog-rightside__pct">{{ progress }}</span>
      <Icon v-else name="arrow-up" :size="18" />
    </button>
  </div>
</template>

<style>
.blog-rightside {
  position: fixed;
  right: 16px;
  bottom: 40px;
  z-index: var(--blog-z-float);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.blog-rightside__btn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: var(--blog-radius-sm);
  border: 1px solid var(--blog-border-strong);
  background: color-mix(in srgb, var(--blog-card) 92%, transparent);
  color: var(--blog-text-2);
  box-shadow: var(--blog-shadow);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  transition: color 0.2s, border-color 0.2s, opacity 0.3s, transform 0.3s var(--blog-ease);
}
.blog-rightside__btn:hover,
.blog-rightside__btn.is-on {
  color: var(--blog-accent);
  border-color: var(--blog-border-glow);
}
.blog-rightside__btn.is-top {
  opacity: 0;
  transform: translateX(60px);
  pointer-events: none;
}
.blog-rightside__btn.is-top.is-visible {
  opacity: 1;
  transform: none;
  pointer-events: auto;
}
.blog-rightside__pct {
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.blog-rightside__btn.is-toc {
  display: none;
}
@media (max-width: 900px) {
  .blog-rightside {
    right: 12px;
    bottom: 24px;
  }
  .blog-rightside__btn {
    width: 44px;
    height: 44px;
  }
  .blog-rightside__btn.is-toc {
    display: grid;
  }
}
</style>
