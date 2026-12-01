<script setup lang="ts">
/*
 * 标签云：文章越多的标签字越大（13px ~ 20px）、越粗、颜色越接近主题色。
 * 最多显示 30 个（取文章最多的），按名字排列；多了显示「查看全部」。
 */
import WidgetTitle from './WidgetTitle.vue'
import { tags, link } from '../../composables/useBlog'

const LIMIT = 30
/** 五档：字号、字重、主题色占比 */
const LEVELS = [
  { size: 13, weight: 400, mix: 0 },
  { size: 14.5, weight: 400, mix: 30 },
  { size: 16, weight: 500, mix: 55 },
  { size: 18, weight: 600, mix: 80 },
  { size: 20, weight: 600, mix: 100 }
]

const top = tags.slice(0, LIMIT)
const counts = top.map((t) => t.count)
const min = Math.min(...counts)
const max = Math.max(...counts)

function levelOf(count: number) {
  // 篇数都一样时没有主次可分，统一用偏小、颜色偏中性的一档，免得整片都是主题色
  if (max === min) return LEVELS[1]
  // 篇数差距大时用对数，避免一个热门标签把其他标签都挤成最小号
  const t = (Math.log(count) - Math.log(min)) / (Math.log(max) - Math.log(min))
  return LEVELS[Math.round(t * (LEVELS.length - 1))]
}

// 按码位排序（不用 localeCompare），保证构建时和浏览器里的顺序一致
const items = [...top]
  .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  .map((t) => {
    const lv = levelOf(t.count)
    return {
      name: t.name,
      count: t.count,
      href: link.tag(t.name),
      style: { fontSize: `${lv.size}px`, fontWeight: lv.weight, '--tag-mix': `${lv.mix}%` }
    }
  })

const more = tags.length > LIMIT ? link.url('/tags') : undefined
</script>

<template>
  <section v-if="items.length" class="blog-card blog-widget">
    <WidgetTitle icon="tags" title="标签" :more="more" more-label="查看全部标签" />
    <ul class="side-tags">
      <li v-for="t in items" :key="t.name">
        <a class="side-tags__link" :href="t.href" :style="t.style">
          {{ t.name }}<span class="sr-only">（{{ t.count }} 篇）</span>
        </a>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.side-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 4px;
  margin: 0 -8px;
}
.side-tags > li {
  display: flex;
  min-width: 0;
  max-width: 100%;
}
/* 一行显示；特别长的标签名超出卡片宽度时末尾用省略号，不撑破卡片 */
.side-tags__link {
  position: relative;
  display: block;
  min-width: 0;
  padding: 0 8px;
  border-radius: var(--blog-radius-sm);
  line-height: 34px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: color-mix(in srgb, var(--blog-accent) var(--tag-mix, 0%), var(--blog-text-2));
  transition: background-color 0.2s, color 0.2s;
}
@media (pointer: coarse) {
  .side-tags__link {
    line-height: 44px;
  }
}
@media (hover: hover) {
  .side-tags__link:hover {
    background: var(--blog-accent-soft);
    color: var(--blog-accent);
  }
}
</style>
