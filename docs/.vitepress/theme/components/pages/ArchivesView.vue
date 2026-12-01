<script setup lang="ts">
/* 归档页 /archives：按年列出全部文章，每个月的第一篇带 id="archive-YYYY-MM" */
import CardHead from './CardHead.vue'
import PostTimeline from './PostTimeline.vue'
import { posts } from '../../composables/useBlog'
</script>

<template>
  <PostTimeline :posts="posts" anchors>
    <template #head>
      <CardHead icon="archive" title="文章总览" :meta="`${posts.length} 篇`" />
    </template>
    <template #empty>还没有文章。在 docs/posts 里写好第一篇，这里就会按时间列出来。</template>
  </PostTimeline>
</template>
