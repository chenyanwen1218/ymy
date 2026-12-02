<script setup lang="ts">
/* 独立页面卡片顶部的一行：图标 + 标题 · 数量，右边可选一个返回链接（如「全部标签」） */
import Icon from '../Icon.vue'

defineProps<{
  icon: string
  title: string
  /** 标题后面的数量，例如「2 篇」 */
  meta?: string
  linkText?: string
  linkHref?: string
}>()
</script>

<template>
  <div class="head">
    <h2 class="title">
      <Icon class="title-icon" :name="icon" :size="20" />
      <span class="title-text">{{ title }}</span>
      <template v-if="meta">
        <span class="sep" aria-hidden="true">·</span>
        <span class="meta">{{ meta }}</span>
      </template>
    </h2>
    <a v-if="linkText && linkHref" class="link" :href="linkHref">
      <Icon name="arrow-left" :size="15" />
      <span>{{ linkText }}</span>
    </a>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--blog-border);
}
.title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  min-width: 0;
  margin: 0;
  font-family: var(--blog-font-display);
  font-size: 21px;
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: 0.04em;
  color: var(--blog-text);
}
.title-icon {
  color: var(--blog-accent);
}
.title-text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.sep {
  color: var(--blog-text-3);
  font-weight: 400;
}
.meta {
  font-size: 15px;
  font-weight: 400;
  color: var(--blog-text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
  padding: 0 4px;
  border-radius: var(--blog-radius-sm);
  font-size: 14px;
  color: var(--blog-text-3);
  white-space: nowrap;
  transition: color 0.2s;
}
.link:hover {
  color: var(--blog-accent);
}
@media (max-width: 900px) {
  .link {
    min-height: 44px;
  }
}
</style>
