<script setup lang="ts">
/*
 * 在网页上显示一页手写（访客看的）。现在是占位版本：只显示位图。
 * 「手写展示」模块会换掉它，用法不变，笔记本和文章里都按这个来接：
 *
 *   <InkViewer
 *     svg="/ink/drawings/k3j9x2ab.svg"       // 不带网站前缀
 *     preview="/ink/drawings/k3j9x2ab.jpg"   // 位图，SVG 加载出来之前（或加载失败时）先显示它
 *     :width="1414" :height="1000"           // 页面大小（页面单位），用来先占好位置，不跳
 *     alt="手写：闭包的笔记"
 *   />
 *
 * 换掉以后：滚到附近才加载 SVG，放进页面里显示（矢量，放大也清楚）；
 * 胶带点一下揭开、再点一下盖回去；可以点开全屏放大看。
 */
import { computed } from 'vue'
import { withBase } from 'vitepress'

const props = defineProps<{
  svg: string
  preview: string
  width: number
  height: number
  alt?: string
}>()

const src = computed(() => withBase(props.preview))
</script>

<template>
  <img
    class="ink-viewer"
    :src="src"
    :width="width"
    :height="height"
    :alt="alt || '手写'"
    loading="lazy"
    decoding="async"
    style="display: block; width: 100%; height: auto"
  />
</template>
