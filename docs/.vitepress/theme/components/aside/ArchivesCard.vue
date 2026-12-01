<script setup lang="ts">
/* 归档卡片：按月份列出篇数，最多 6 个月，多了显示「查看全部」 */
import WidgetTitle from './WidgetTitle.vue'
import TermList from './TermList.vue'
import { monthGroups, link } from '../../composables/useBlog'

const LIMIT = 6

function monthLabel(ym: string) {
  const [y, m] = ym.split('-')
  return `${y} 年 ${Number(m)} 月`
}

const items = monthGroups.slice(0, LIMIT).map((g) => ({
  key: g.name,
  label: monthLabel(g.name),
  count: g.count,
  href: link.archive(g.name)
}))
const more = monthGroups.length > LIMIT ? link.url('/archives') : undefined
</script>

<template>
  <section v-if="items.length" class="blog-card blog-widget">
    <WidgetTitle icon="archive" title="归档" :more="more" more-label="查看全部归档" />
    <TermList :items="items" />
  </section>
</template>
