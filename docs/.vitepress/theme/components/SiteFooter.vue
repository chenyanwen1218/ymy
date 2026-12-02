<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useBlogConfig, link } from '../composables/useBlog'

const theme = useBlogConfig()

const sinceYear = computed(() => Number(theme.value.since?.slice(0, 4)) || null)
const currentYear = ref<number | null>(null)
const runDays = ref<number | null>(null)

onMounted(() => {
  const now = new Date()
  currentYear.value = now.getFullYear()
  const start = new Date(`${theme.value.since}T00:00:00`)
  if (!Number.isNaN(+start)) runDays.value = Math.max(1, Math.floor((+now - +start) / 86400000) + 1)
})

const years = computed(() => {
  const from = sinceYear.value
  const to = currentYear.value
  if (!from) return to ? String(to) : ''
  return to && to > from ? `${from} - ${to}` : String(from)
})
</script>

<template>
  <footer class="blog-footer blog-banner">
    <img class="blog-banner__img" :src="link.asset(theme.banner)" :style="theme.bannerPosition ? { objectPosition: theme.bannerPosition } : undefined" alt="" loading="lazy" decoding="async" />
    <div class="blog-banner__inner blog-footer__inner">
      <p>©{{ years }} By {{ theme.author }}</p>
      <p v-if="runDays">本站已运行 {{ runDays }} 天</p>
      <p>
        使用 <a href="https://vitepress.dev/zh/" target="_blank" rel="noopener">VitePress</a> 搭建
        <span aria-hidden="true">·</span>
        <a :href="link.url('/feed.xml')">RSS 订阅</a>
      </p>
    </div>
  </footer>
</template>

<style>
.blog-footer {
  padding: 36px 0 40px;
}
.blog-footer__inner {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--blog-on-image-2);
}
.blog-footer__inner a {
  color: var(--blog-on-image);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--blog-on-image) 40%, transparent);
  text-underline-offset: 3px;
}
.blog-footer__inner a:hover {
  text-decoration-color: currentColor;
}
</style>
