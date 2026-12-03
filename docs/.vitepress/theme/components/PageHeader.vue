<script setup lang="ts">
/* 普通页面、归档、标签等页面顶部的横幅：背景图 + 页面标题 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import { coverFor, useBlogConfig, link } from '../composables/useBlog'

const props = defineProps<{ title: string; image?: string }>()
const theme = useBlogConfig()
const { page } = useData()

// 页面自己写了 cover 就用它；没写就从默认封面里按页面路径固定挑一张
const src = computed(() =>
  link.asset(props.image || coverFor(page.value.relativePath, theme.value.defaultCovers, theme.value.banner))
)
</script>

<template>
  <div class="blog-banner blog-page-header">
    <img v-if="!theme.siteBackground" class="blog-banner__img" :src="src" alt="" fetchpriority="high" decoding="async" />
    <div class="blog-banner__inner">
      <h1 class="blog-page-header__title">{{ title }}</h1>
    </div>
  </div>
</template>
