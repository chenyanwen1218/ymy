<script setup lang="ts">
/**
 * /categories：分类列表，两列小卡片（手机上单列），整块可点。
 * /categories/<slug>：这个分类下的文章时间线（params 由 docs/categories/[slug].paths.ts 提供）。
 */
import { computed } from 'vue'
import { useData } from 'vitepress'
import Icon from '../Icon.vue'
import CardHead from './CardHead.vue'
import PostTimeline from './PostTimeline.vue'
import { categories, postsByCategorySlug, link } from '../../composables/useBlog'

const { params } = useData()
const slug = computed(() => (params.value?.slug ? String(params.value.slug) : ''))
const name = computed(() => String(params.value?.name ?? slug.value))
const list = computed(() => (slug.value ? postsByCategorySlug(slug.value) : []))
</script>

<template>
  <PostTimeline v-if="slug" :posts="list">
    <template #head>
      <CardHead
        icon="folder-open"
        :title="`分类：${name}`"
        :meta="`${list.length} 篇`"
        link-text="全部分类"
        :link-href="link.url('/categories')"
      />
    </template>
    <template #empty>这个分类下还没有文章。</template>
  </PostTimeline>

  <section v-else class="blog-card cats-card">
    <CardHead icon="folder" title="分类" :meta="`${categories.length} 个`" />
    <ul v-if="categories.length" class="cats">
      <li v-for="c in categories" :key="c.name" class="cats-item">
        <a class="cat" :href="link.category(c.name)">
          <span class="cat-icon">
            <Icon class="is-closed" name="folder" :size="18" />
            <Icon class="is-open" name="folder-open" :size="18" />
          </span>
          <span class="cat-name">{{ c.name }}</span>
          <span class="cat-count">{{ c.count }} 篇</span>
          <Icon class="cat-arrow" name="chevron-right" :size="16" />
        </a>
      </li>
    </ul>
    <p v-else class="empty">还没有分类。在文章开头的 categories 里写上分类，这里就会显示出来。</p>
  </section>
</template>

<style scoped>
.cats-card {
  padding: 28px 32px 32px;
}
.cats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.cats-item {
  min-width: 0;
}
.cat {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  padding: 10px 14px;
  border: 1px solid var(--blog-border);
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
  transition: border-color 0.2s, background-color 0.2s;
}
.cat:hover {
  border-color: var(--blog-border-strong);
  background: var(--blog-accent-softer);
}
.cat-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
}
.cat-icon .is-open,
.cat:hover .cat-icon .is-closed {
  display: none;
}
.cat:hover .cat-icon .is-open {
  display: inline-block;
}
.cat-name {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
  color: var(--blog-text);
  overflow-wrap: anywhere;
  transition: color 0.2s;
}
.cat-count {
  flex: none;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--blog-text-3);
}
.cat-arrow {
  color: var(--blog-text-3);
  transition: color 0.2s, transform 0.3s var(--blog-ease);
}
.cat:hover .cat-name,
.cat:hover .cat-arrow {
  color: var(--blog-accent);
}
.cat:hover .cat-arrow {
  transform: translateX(2px);
}
.empty {
  margin: 0;
  padding: 24px 0 12px;
  text-align: center;
  font-size: 15px;
  color: var(--blog-text-3);
}

@media (max-width: 640px) {
  .cats-card {
    padding: 22px 16px 24px;
  }
  .cats {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
