<script setup lang="ts">
/* 公告卡片：内容是 blog.config.ts 的 announcement，可以用换行分段 */
import { computed } from 'vue'
import WidgetTitle from './WidgetTitle.vue'
import { useBlogConfig } from '../../composables/useBlog'

const theme = useBlogConfig()
const text = computed(() => String(theme.value.announcement ?? '').trim())
</script>

<template>
  <section v-if="text" class="blog-card blog-widget">
    <WidgetTitle icon="megaphone" title="公告" />
    <p class="side-notice">{{ text }}</p>
  </section>
</template>

<style scoped>
.side-notice {
  font-size: 14px;
  line-height: 1.75;
  color: var(--blog-text-2);
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>
