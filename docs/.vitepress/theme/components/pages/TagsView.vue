<script setup lang="ts">
/**
 * /tags：标签云，字号随文章数在 14px 到 22px 之间变化。
 * /tags/<slug>：这个标签下的文章时间线（params 由 docs/tags/[slug].paths.ts 提供）。
 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import CardHead from './CardHead.vue'
import PostTimeline from './PostTimeline.vue'
import { tags, postsByTagSlug, link } from '../../composables/useBlog'

const { params } = useData()
const slug = computed(() => (params.value?.slug ? String(params.value.slug) : ''))
const name = computed(() => String(params.value?.name ?? slug.value))
const list = computed(() => (slug.value ? postsByTagSlug(slug.value) : []))

const counts = tags.map((t) => t.count)
const min = Math.min(...counts)
const max = Math.max(...counts)

/** 按文章数取对数后线性映射到 14px ~ 22px，避免一两个大标签把其余的都压成最小号 */
function sizeOf(count: number) {
  if (max <= min) return 15
  const t = (Math.log(count) - Math.log(min)) / (Math.log(max) - Math.log(min))
  return Math.round((14 + t * 8) * 2) / 2
}
</script>

<template>
  <PostTimeline v-if="slug" :posts="list">
    <template #head>
      <CardHead
        icon="tag"
        :title="`标签：${name}`"
        :meta="`${list.length} 篇`"
        link-text="全部标签"
        :link-href="link.url('/tags')"
      />
    </template>
    <template #empty>这个标签下还没有文章。</template>
  </PostTimeline>

  <section v-else class="blog-card cloud-card">
    <CardHead icon="tags" title="标签" :meta="`${tags.length} 个`" />
    <ul v-if="tags.length" class="cloud">
      <li v-for="t in tags" :key="t.name" class="cloud-item">
        <a class="blog-chip chip" :href="link.tag(t.name)" :style="{ fontSize: `${sizeOf(t.count)}px` }">
          <span class="chip-name">{{ t.name }}</span>
          <span class="chip-count">{{ t.count }}<span class="sr-only"> 篇</span></span>
        </a>
      </li>
    </ul>
    <p v-else class="empty">还没有标签。在文章开头的 tags 里写上标签，这里就会显示出来。</p>
  </section>
</template>

<style scoped>
.cloud-card {
  padding: 28px 32px 32px;
}
.cloud {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 10px;
}
.cloud-item {
  max-width: 100%;
}
.chip {
  max-width: 100%;
  min-height: 36px;
  gap: 0.4em;
  padding: 0.25em 0.85em;
  line-height: 1.35;
}
.chip-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chip-count {
  flex: none;
  font-size: max(12px, 0.62em);
  font-variant-numeric: tabular-nums;
  color: var(--blog-text-3);
  transition: color 0.2s;
}
.chip:hover .chip-count {
  color: inherit;
}
.empty {
  margin: 0;
  padding: 24px 0 12px;
  text-align: center;
  font-size: 15px;
  color: var(--blog-text-3);
}

@media (max-width: 900px) {
  .chip {
    min-height: 44px;
  }
}
@media (max-width: 640px) {
  .cloud-card {
    padding: 22px 16px 24px;
  }
}
</style>
