<script setup lang="ts">
/* 一排社交图标：首页横幅（压在图片上）和头像卡片共用。外链在新窗口打开 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import { useBlogConfig, link } from '../../composables/useBlog'

withDefaults(defineProps<{ variant?: 'card' | 'banner'; size?: number }>(), {
  variant: 'card',
  size: 18
})

const theme = useBlogConfig()
const items = computed(() => (theme.value.social ?? []).filter((s) => s && s.link))

function isExternal(href: string) {
  return /^(https?:)?\/\//i.test(href)
}
</script>

<template>
  <ul v-if="items.length" class="side-social" :class="`is-${variant}`">
    <li v-for="item in items" :key="item.icon + item.link">
      <a
        class="side-social__link"
        :href="link.url(item.link)"
        :title="item.title || undefined"
        :aria-label="item.title || item.icon"
        :target="isExternal(item.link) ? '_blank' : undefined"
        :rel="isExternal(item.link) ? 'noopener' : undefined"
      >
        <Icon :name="item.icon" :size="size" />
      </a>
    </li>
  </ul>
</template>

<style scoped>
.side-social {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
}
.side-social__link {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 999px;
  transition: color 0.2s, background-color 0.2s, transform 0.3s var(--blog-ease);
}
.side-social__link:active {
  transform: translateY(1px);
}
@media (pointer: coarse) {
  .side-social__link {
    width: 44px;
    height: 44px;
  }
}

/* 头像卡片里 */
.side-social.is-card .side-social__link {
  color: var(--blog-text-2);
}
@media (hover: hover) {
  .side-social.is-card .side-social__link:hover {
    color: var(--blog-accent);
    background: var(--blog-accent-softer);
  }
}

/* 压在横幅图片上 */
.side-social.is-banner .side-social__link {
  width: 44px;
  height: 44px;
  color: var(--blog-on-image);
}
.side-social.is-banner .side-social__link :deep(.blog-icon) {
  filter: drop-shadow(0 1px 4px color-mix(in srgb, var(--blog-image-fallback) 70%, transparent));
}
.side-social.is-banner .side-social__link:focus-visible {
  outline-color: var(--blog-on-image);
}
@media (hover: hover) {
  .side-social.is-banner .side-social__link:hover {
    background: color-mix(in srgb, var(--blog-on-image) 16%, transparent);
    transform: translateY(-2px);
  }
}
</style>
