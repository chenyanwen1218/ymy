<script setup lang="ts">
/* 编辑页还在加载（下载编辑器、读文章）时显示的灰条 */
defineProps<{ withBar?: boolean }>()
</script>

<template>
  <div class="wr-editor-skeleton" role="status" aria-label="正在加载">
    <div v-if="withBar" class="wr-editor-skeleton__bar" />
    <div class="wr-editor-skeleton__doc">
      <span class="wr-skel" style="width: 46%; height: 34px; margin-bottom: 28px" />
      <span class="wr-skel" style="width: 32%" />
      <span class="wr-skel" style="width: 40%" />
      <span class="wr-skel" style="width: 28%; margin-bottom: 32px" />
      <span class="wr-skel" style="width: 100%" />
      <span class="wr-skel" style="width: 94%" />
      <span class="wr-skel" style="width: 97%" />
      <span class="wr-skel" style="width: 62%" />
    </div>
  </div>
</template>

