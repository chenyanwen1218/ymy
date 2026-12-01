<script setup lang="ts">
/* giscus 评论区：只在配置了 repo 和 repoId、且这篇文章没有关掉评论时显示；明暗跟随站点 */
import { computed } from 'vue'
import { useData, useRoute } from 'vitepress'
import Giscus from '@giscus/vue'
import Icon from '../Icon.vue'
import { useBlogConfig } from '../../composables/useBlog'
import type { PostData } from '../../types'

const props = defineProps<{ post: PostData }>()
const theme = useBlogConfig()
const { isDark } = useData()
const route = useRoute()

const enabled = computed(() => props.post.comments !== false)
const configured = computed(() => Boolean(theme.value.comments?.repo && theme.value.comments?.repoId))
/** 没配置时只在本地预览（npm run dev）里提示，正式构建整块不显示 */
const showHint = import.meta.env.DEV

const giscus = computed(() => {
  const c = theme.value.comments
  return {
    repo: c.repo as `${string}/${string}`,
    repoId: c.repoId,
    category: c.category,
    categoryId: c.categoryId,
    mapping: c.mapping ?? 'pathname',
    lang: c.lang ?? 'zh-CN',
    reactionsEnabled: c.reactionsEnabled === false ? '0' : '1',
    inputPosition: c.inputPosition ?? 'top'
  } as const
})
</script>

<template>
  <section
    v-if="enabled && (configured || showHint)"
    id="blog-comments"
    class="blog-card blog-post-section"
    aria-labelledby="blog-comments-title"
  >
    <h2 id="blog-comments-title" class="blog-post-section__title">
      <Icon name="comment" :size="18" />
      <span>评论</span>
    </h2>
    <ClientOnly v-if="configured">
      <!-- 用路由做 key：换文章时重新加载对应的讨论 -->
      <Giscus :key="route.path" v-bind="giscus" :theme="isDark ? 'dark' : 'light'" loading="lazy" />
    </ClientOnly>
    <p v-else class="blog-post-comments__hint">评论还没配置：在 blog.config.ts 的 comments 里填写 giscus 参数</p>
  </section>
</template>

<style scoped>
.blog-post-comments__hint {
  margin: 0;
  padding: 14px 16px;
  border: 1px dashed var(--blog-border-strong);
  border-radius: var(--blog-radius-sm);
  font-size: 14px;
  line-height: 1.7;
  color: var(--blog-text-3);
}
</style>
