<script setup lang="ts">
/*
 * 首页分页：上一页、页码、下一页。
 * 宽的时候显示首页、末页和当前页前后各一页，中间隔开的用省略号；
 * 窄的时候（手机）只显示首页、当前页、末页，上一页/下一页只留箭头。
 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { link } from '../../composables/useBlog'

const props = defineProps<{ current: number; total: number }>()

interface PageItem {
  key: string
  /** null 表示省略号 */
  page: number | null
}

/**
 * radius：当前页前后各显示几页；fill：中间只隔一页时直接显示那一页而不是省略号；
 * showAll：总页数不超过这个数时全部显示。
 */
function build(cur: number, total: number, radius: number, fill: boolean, showAll: number): PageItem[] {
  if (total <= showAll) return Array.from({ length: total }, (_, i) => ({ key: `p${i + 1}`, page: i + 1 }))
  const keep = new Set([1, total])
  for (let p = cur - radius; p <= cur + radius; p++) if (p >= 1 && p <= total) keep.add(p)
  const pages = [...keep].sort((a, b) => a - b)
  const items: PageItem[] = []
  let prev = 0
  for (const p of pages) {
    if (prev && p - prev > 1) {
      if (fill && p - prev === 2) items.push({ key: `p${prev + 1}`, page: prev + 1 })
      else items.push({ key: `gap${prev}`, page: null })
    }
    items.push({ key: `p${p}`, page: p })
    prev = p
  }
  return items
}

const lists = computed(() => [
  { kind: 'is-wide', items: build(props.current, props.total, 1, true, 7) },
  { kind: 'is-narrow', items: build(props.current, props.total, 0, false, 4) }
])
</script>

<template>
  <nav class="home-pager" aria-label="文章分页">
    <div class="home-pager__inner">
      <a
        v-if="current > 1"
        class="home-pager__btn home-pager__step"
        :href="link.page(current - 1)"
        rel="prev"
        aria-label="上一页"
      >
        <Icon name="chevron-left" :size="18" />
        <span class="home-pager__step-text">上一页</span>
      </a>
      <span v-else class="home-pager__btn home-pager__step is-disabled" aria-hidden="true">
        <Icon name="chevron-left" :size="18" />
        <span class="home-pager__step-text">上一页</span>
      </span>

      <ol v-for="list in lists" :key="list.kind" class="home-pager__list" :class="list.kind">
        <li v-for="item in list.items" :key="item.key">
          <span v-if="item.page === null" class="home-pager__gap">…</span>
          <a
            v-else
            class="home-pager__btn home-pager__num"
            :class="{ 'is-current': item.page === current }"
            :href="link.page(item.page)"
            :aria-label="`第 ${item.page} 页`"
            :aria-current="item.page === current ? 'page' : undefined"
          >
            {{ item.page }}
          </a>
        </li>
      </ol>

      <a
        v-if="current < total"
        class="home-pager__btn home-pager__step"
        :href="link.page(current + 1)"
        rel="next"
        aria-label="下一页"
      >
        <span class="home-pager__step-text">下一页</span>
        <Icon name="chevron-right" :size="18" />
      </a>
      <span v-else class="home-pager__btn home-pager__step is-disabled" aria-hidden="true">
        <span class="home-pager__step-text">下一页</span>
        <Icon name="chevron-right" :size="18" />
      </span>
    </div>
  </nav>
</template>

<style scoped>
.home-pager {
  container-type: inline-size;
  margin-top: 8px;
}
.home-pager__inner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.home-pager__list {
  display: flex;
  align-items: center;
  gap: 4px;
}
.home-pager__list.is-wide {
  display: none;
}

.home-pager__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 40px;
  height: 40px;
  padding: 0 6px;
  border: 1px solid var(--blog-border);
  border-radius: 999px;
  background: var(--blog-card);
  color: var(--blog-text-2);
  font-size: 14px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  transition: color 0.2s, border-color 0.2s, background-color 0.2s;
}
@media (pointer: coarse) {
  .home-pager__btn {
    min-width: 44px;
    height: 44px;
  }
}
@media (hover: hover) {
  a.home-pager__btn:hover {
    color: var(--blog-accent);
    border-color: var(--blog-accent);
  }
}
a.home-pager__btn:active {
  transform: translateY(1px);
}
.home-pager__num.is-current,
.home-pager__num.is-current:hover {
  background: var(--blog-accent);
  border-color: var(--blog-accent);
  color: var(--blog-on-accent);
}
.home-pager__step.is-disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.home-pager__step-text {
  display: none;
}
.home-pager__gap {
  display: inline-block;
  min-width: 20px;
  text-align: center;
  color: var(--blog-text-3);
  user-select: none;
}

/* 够宽时显示当前页前后的页码 */
@container (min-width: 480px) {
  .home-pager__list.is-wide {
    display: flex;
  }
  .home-pager__list.is-narrow {
    display: none;
  }
  .home-pager__inner {
    gap: 6px;
  }
}
/* 再宽一些，上一页/下一页带上文字 */
@container (min-width: 600px) {
  .home-pager__step {
    padding: 0 14px;
  }
  .home-pager__step-text {
    display: inline;
  }
  .home-pager__inner {
    gap: 8px;
  }
}
</style>
