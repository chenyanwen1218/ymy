<script setup lang="ts">
/* 头像卡片：头像、作者名、一句介绍、文章/标签/分类数、Follow Me 按钮、社交图标 */
import { computed } from 'vue'
import Icon from '../Icon.vue'
import SocialLinks from './SocialLinks.vue'
import { useBlogConfig, siteStats, link } from '../../composables/useBlog'

const theme = useBlogConfig()

const stats = computed(() => [
  { label: '文章', value: siteStats.posts, href: link.url('/archives') },
  { label: '标签', value: siteStats.tags, href: link.url('/tags') },
  { label: '分类', value: siteStats.categories, href: link.url('/categories') }
])

const follow = computed(() => (theme.value.followLink ?? '').trim())
const followExternal = computed(() => /^(https?:)?\/\//i.test(follow.value))

const hasContent = computed(
  () => !!(theme.value.avatar || theme.value.author || theme.value.bio || follow.value || theme.value.social?.length)
)
</script>

<template>
  <section v-if="hasContent" class="blog-card blog-widget author-card" aria-label="博主信息">
    <img
      v-if="theme.avatar"
      class="author-card__avatar"
      :src="link.asset(theme.avatar)"
      alt=""
      width="96"
      height="96"
      decoding="async"
    />
    <p v-if="theme.author" class="author-card__name">{{ theme.author }}</p>
    <p v-if="theme.bio" class="author-card__bio">{{ theme.bio }}</p>

    <ul class="author-card__stats">
      <li v-for="s in stats" :key="s.label">
        <a class="author-card__stat" :href="s.href">
          <b class="author-card__num">{{ s.value }}</b>
          <span class="author-card__label">{{ s.label }}</span>
        </a>
      </li>
    </ul>

    <a
      v-if="follow"
      class="blog-btn author-card__follow"
      :href="link.url(follow)"
      :target="followExternal ? '_blank' : undefined"
      :rel="followExternal ? 'noopener' : undefined"
    >
      <Icon name="github" :size="16" />
      <span>Follow Me</span>
    </a>

    <SocialLinks class="author-card__social" variant="card" :size="18" />
  </section>
</template>

<style scoped>
.author-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 26px;
  text-align: center;
}
.author-card__avatar {
  width: 96px;
  height: 96px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--blog-card-alt);
  box-shadow: 0 0 0 4px var(--blog-card-alt);
  transition: transform 1.2s ease-in-out;
}
@media (hover: hover) {
  .author-card__avatar:hover {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .author-card__avatar:hover {
    transform: none;
  }
}
.author-card__name {
  max-width: 100%;
  margin-top: 14px;
  font-family: var(--blog-font-display);
  font-size: 21px;
  font-weight: 400;
  letter-spacing: 0.06em;
  line-height: 1.4;
  color: var(--blog-text);
  overflow-wrap: anywhere;
}
.author-card__bio {
  max-width: 100%;
  margin-top: 4px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--blog-text-2);
  overflow-wrap: anywhere;
}

/* 平板上侧栏排到正文下面、卡片变宽时，统计和按钮不跟着拉得太开 */
.author-card__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 100%;
  max-width: 320px;
  margin: 16px 0 18px;
}
.author-card__stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 52px;
  padding: 4px 0;
  border-radius: var(--blog-radius-sm);
  transition: background-color 0.2s;
}
.author-card__num {
  font-size: 19px;
  font-weight: 700;
  line-height: 1.3;
  color: var(--blog-text);
  font-variant-numeric: tabular-nums;
  transition: color 0.2s;
}
.author-card__label {
  font-size: 13px;
  line-height: 1.5;
  color: var(--blog-text-3);
}
@media (hover: hover) {
  .author-card__stat:hover {
    background: var(--blog-accent-softer);
  }
  .author-card__stat:hover .author-card__num {
    color: var(--blog-accent);
  }
}

.author-card__follow {
  width: 100%;
  max-width: 320px;
  min-height: 42px;
}
.author-card__follow:active {
  transform: translateY(1px);
}
@media (pointer: coarse) {
  .author-card__follow {
    min-height: 44px;
  }
}

.author-card__social {
  margin-top: 12px;
}
</style>
