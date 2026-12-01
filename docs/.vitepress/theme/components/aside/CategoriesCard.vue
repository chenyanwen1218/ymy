<script setup lang="ts">
/* 分类卡片：每行一个分类和篇数，最多 8 个，多了显示「查看全部」 */
import WidgetTitle from './WidgetTitle.vue'
import TermList from './TermList.vue'
import { categories, link } from '../../composables/useBlog'

const LIMIT = 8
const items = categories.slice(0, LIMIT).map((c) => ({
  key: c.name,
  label: c.name,
  count: c.count,
  href: link.category(c.name)
}))
const more = categories.length > LIMIT ? link.url('/categories') : undefined
</script>

<template>
  <section v-if="items.length" class="blog-card blog-widget">
    <WidgetTitle icon="folder-open" title="分类" :more="more" more-label="查看全部分类" />
    <TermList :items="items" />
  </section>
</template>
