<script setup lang="ts">
/*
 * 即刻页 /moments。内容在 MomentsFeed.vue 里，单独打包：
 * 全部即刻的数据只在打开这一页时才下载，不会跟着每个页面都下载一遍（即刻越写越多也不拖慢首页）。
 * 服务端渲染时会等它加载好，页面打开就有内容；在站内点链接过来时，加载要是慢，先显示「正在加载」。
 */
import { defineAsyncComponent, h } from 'vue'

const box = (text: string) => () =>
  h('section', { class: 'blog-card', style: 'padding: 28px 32px; color: var(--blog-text-3)' }, text)

const MomentsFeed = defineAsyncComponent({
  loader: () => import('./MomentsFeed.vue'),
  loadingComponent: box('正在加载即刻……'),
  // 网站刚更新过时，打开很久的页面找不到旧的文件，也会走到这里
  errorComponent: box('即刻没有加载出来（可能是网络不太好，或者网站刚更新过），刷新页面试试。'),
  delay: 300
})
</script>

<template>
  <MomentsFeed />
</template>
