<script setup lang="ts">
/* 侧栏里「名称 + 篇数」的列表：分类卡片和归档卡片共用 */
defineProps<{
  items: { key: string; label: string; count: number; href: string }[]
}>()
</script>

<template>
  <ul class="side-terms">
    <li v-for="item in items" :key="item.key">
      <a class="side-terms__link" :href="item.href">
        <span class="side-terms__name">{{ item.label }}</span>
        <span class="side-terms__count">{{ item.count }}<span class="sr-only"> 篇</span></span>
      </a>
    </li>
  </ul>
</template>

<style scoped>
.side-terms {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 -10px;
}
.side-terms__link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 38px;
  padding: 0 10px;
  border-radius: var(--blog-radius-sm);
  font-size: 14px;
  line-height: 1.5;
  color: var(--blog-text-2);
  transition: background-color 0.2s, color 0.2s;
}
@media (pointer: coarse) {
  .side-terms__link {
    min-height: 44px;
  }
}
.side-terms__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.side-terms__count {
  flex: none;
  min-width: 26px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--blog-card-alt);
  font-size: 12px;
  line-height: 22px;
  text-align: center;
  color: var(--blog-text-3);
  font-variant-numeric: tabular-nums;
  transition: color 0.2s;
}
@media (hover: hover) {
  .side-terms__link:hover {
    background: var(--blog-accent-softer);
    color: var(--blog-accent);
  }
  .side-terms__link:hover .side-terms__count {
    color: var(--blog-accent);
  }
}
</style>
