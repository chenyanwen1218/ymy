<script setup lang="ts">
/* 侧栏卡片的标题行：图标 + 标题，右边可选「查看全部」链接 */
import Icon from '../Icon.vue'

defineProps<{
  icon: string
  title: string
  /** 「查看全部」的链接（已经过 link.*），不传则不显示 */
  more?: string
  /** 读屏用的完整说法，例如「查看全部分类」 */
  moreLabel?: string
}>()
</script>

<template>
  <div class="blog-widget__title">
    <Icon :name="icon" :size="16" />
    <h2 class="side-title">{{ title }}</h2>
    <a v-if="more" class="blog-widget__more side-title__more" :href="more" :aria-label="moreLabel">查看全部</a>
  </div>
</template>

<style scoped>
.side-title {
  min-width: 0;
  margin: 0;
  font: inherit;
  color: inherit;
}
.side-title__more {
  position: relative;
  white-space: nowrap;
}
/* 文字很小，用一层透明区域把可点范围扩大到 44px 左右，不影响排版和焦点框 */
.side-title__more::after {
  content: '';
  position: absolute;
  inset: -13px -8px;
}
</style>
