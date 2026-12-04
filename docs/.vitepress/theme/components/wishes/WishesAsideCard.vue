<script setup lang="ts">
/*
 * 侧栏的心愿清单小卡片：完成进度，和最近许下的 3 个还没做到的心愿，点一下跳到心愿清单里的那一个。
 * 清单是空的时候不显示。
 */
import { computed } from 'vue'
import { withBase } from 'vitepress'
import Icon from '../Icon.vue'
import WidgetTitle from '../aside/WidgetTitle.vue'
import { wishes } from './store'
import { categoryOf, progressOf, sortWishes } from './wishes'

const progress = computed(() => progressOf(wishes.value))
const next = computed(() => sortWishes(wishes.value).filter((w) => !w.done).slice(0, 3))
</script>

<template>
  <section v-if="progress.total" class="blog-card blog-widget">
    <WidgetTitle icon="gift" title="心愿清单" :more="withBase('/wishes')" more-label="查看全部心愿" />
    <p class="side-wish__count">
      已完成 <b>{{ progress.done }}</b> / {{ progress.total }}
    </p>
    <span class="side-wish__bar" aria-hidden="true"><span :style="{ width: `${progress.percent}%` }" /></span>
    <ul v-if="next.length" class="side-wish__list">
      <li v-for="w in next" :key="w.id">
        <a class="side-wish__link" :href="withBase(`/wishes#wish-${w.id}`)">
          <Icon :name="categoryOf(w.category).icon" :size="14" />
          <span class="side-wish__title">{{ w.title }}</span>
        </a>
      </li>
    </ul>
    <p v-else class="side-wish__all">全部实现啦，再许几个新的吧～</p>
  </section>
</template>

<style scoped>
.side-wish__count {
  margin: 0 0 8px;
  font-size: 14px;
  color: var(--blog-text-2);
}
.side-wish__count b {
  font-family: var(--blog-font-display);
  font-size: 18px;
  font-weight: 400;
  color: var(--blog-accent);
}
.side-wish__bar {
  display: block;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--blog-accent-soft);
}
.side-wish__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--blog-accent);
}
.side-wish__list {
  display: flex;
  flex-direction: column;
  margin-top: 10px;
}
.side-wish__link {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  font-size: 14px;
  color: var(--blog-text);
  transition: color 0.2s;
}
.side-wish__link .blog-icon {
  color: var(--blog-accent);
}
.side-wish__link:hover {
  color: var(--blog-accent);
}
.side-wish__title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.side-wish__all {
  margin: 12px 0 0;
  font-size: 14px;
  color: var(--blog-text-3);
}
@media (max-width: 900px) {
  .side-wish__link {
    min-height: 44px;
  }
}
</style>
