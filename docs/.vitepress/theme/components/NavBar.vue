<script setup lang="ts">
/* 顶部导航：在横幅上方时透明，往下滚变成实色；往下滚时收起，往上滚时出现。手机上是右侧抽屉菜单。 */
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute, withBase } from 'vitepress'
import Icon from './Icon.vue'
import { useBlogConfig, siteStats, link } from '../composables/useBlog'
import { menuOpen, openSearch } from '../composables/useUi'
import { useScrollState } from '../composables/useScrollState'
import { useThemeToggle } from '../composables/useThemeToggle'

/** lightBanner：下面是亮的横幅图，没滚动时导航用深色字 */
const props = defineProps<{ overBanner: boolean; lightBanner?: boolean }>()

const theme = useBlogConfig()
const route = useRoute()
const { y, direction } = useScrollState()
const { toggle } = useThemeToggle()

const solid = computed(() => !props.overBanner || y.value > 60)
const hidden = computed(() => direction.value === 'down' && y.value > 360 && !menuOpen.value)

function isActive(href: string) {
  if (/^(https?:|mailto:)/.test(href)) return false
  const path = decodeURI(route.path).replace(/\.html$/, '')
  const target = withBase(href).replace(/\/$/, '')
  if (href === '/') return path === withBase('/') || path.startsWith(withBase('/page/'))
  return path === target || path.startsWith(target + '/')
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && menuOpen.value) menuOpen.value = false
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

watch(menuOpen, (open) => {
  document.documentElement.style.overflow = open ? 'hidden' : ''
})
</script>

<template>
  <header class="blog-nav" :class="{ 'is-solid': solid, 'is-hidden': hidden, 'is-on-light': lightBanner && !solid }">
    <nav class="blog-nav__inner" aria-label="主导航">
      <a class="blog-nav__brand" :href="withBase('/')">{{ theme.title }}</a>

      <ul class="blog-nav__menu">
        <li v-for="item in theme.nav" :key="item.link">
          <a
            class="blog-nav__link"
            :class="{ 'is-active': isActive(item.link) }"
            :href="link.url(item.link)"
            :aria-current="isActive(item.link) ? 'page' : undefined"
          >
            <Icon v-if="item.icon" :name="item.icon" />
            <span>{{ item.text }}</span>
          </a>
        </li>
      </ul>

      <div class="blog-nav__actions">
        <button type="button" class="blog-nav__btn" aria-label="搜索文章" title="搜索（Ctrl + K）" @click="openSearch">
          <Icon name="search" :size="18" />
          <span class="blog-nav__btn-text">搜索</span>
        </button>
        <button
          type="button"
          class="blog-nav__btn is-menu"
          aria-label="打开菜单"
          aria-controls="blog-drawer"
          :aria-expanded="menuOpen"
          @click="menuOpen = true"
        >
          <Icon name="menu" :size="20" />
        </button>
      </div>
    </nav>
  </header>

  <div class="blog-drawer-mask" :class="{ 'is-open': menuOpen }" aria-hidden="true" @click="menuOpen = false" />
  <aside
    id="blog-drawer"
    class="blog-drawer"
    :class="{ 'is-open': menuOpen }"
    aria-label="菜单"
    :inert="!menuOpen"
  >
    <button type="button" class="blog-drawer__close" aria-label="关闭菜单" @click="menuOpen = false">
      <Icon name="close" :size="20" />
    </button>
    <img class="blog-drawer__avatar" :src="link.asset(theme.avatar)" alt="" width="84" height="84" />
    <p class="blog-drawer__name">{{ theme.author }}</p>
    <div class="blog-drawer__stats">
      <a :href="link.url('/archives')"><b>{{ siteStats.posts }}</b><span>文章</span></a>
      <a :href="link.url('/tags')"><b>{{ siteStats.tags }}</b><span>标签</span></a>
      <a :href="link.url('/categories')"><b>{{ siteStats.categories }}</b><span>分类</span></a>
    </div>
    <ul class="blog-drawer__menu">
      <li v-for="item in theme.nav" :key="item.link">
        <a :href="link.url(item.link)" :class="{ 'is-active': isActive(item.link) }">
          <Icon v-if="item.icon" :name="item.icon" :size="18" />
          <span>{{ item.text }}</span>
        </a>
      </li>
    </ul>
    <button type="button" class="blog-drawer__theme blog-theme-icon" @click="toggle">
      <Icon class="is-moon" name="moon" :size="18" />
      <Icon class="is-sun" name="sun" :size="18" />
      <span>切换浅色 / 深色</span>
    </button>
  </aside>
</template>

<style>
.blog-nav {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: var(--blog-z-nav);
  height: var(--blog-nav-h);
  color: var(--blog-on-image);
  transition: background-color 0.3s, color 0.3s, box-shadow 0.3s, transform 0.4s var(--blog-ease);
}
.blog-nav.is-solid {
  background: color-mix(in srgb, var(--blog-card) 90%, transparent);
  -webkit-backdrop-filter: saturate(1.4) blur(10px);
  backdrop-filter: saturate(1.4) blur(10px);
  color: var(--blog-text);
  box-shadow: 0 1px 0 var(--blog-border), 0 4px 16px var(--blog-shadow-color);
}
/* 在亮的横幅图上：字用页面的文字颜色，阴影换成一圈淡淡的底色 */
.blog-nav.is-on-light {
  color: var(--blog-text);
}
.blog-nav.is-on-light .blog-nav__brand,
.blog-nav.is-on-light .blog-nav__link,
.blog-nav.is-on-light .blog-nav__btn {
  text-shadow: 0 1px 10px color-mix(in srgb, var(--blog-bg) 85%, transparent);
}
.blog-nav.is-hidden {
  transform: translateY(-100%);
}
.blog-nav__inner {
  height: 100%;
  max-width: var(--blog-max-w);
  margin: 0 auto;
  padding: 0 16px;
  display: flex;
  align-items: center;
  gap: 16px;
}
.blog-nav__brand {
  margin-right: auto;
  min-width: 0;
  font-family: var(--blog-font-display);
  font-size: 21px;
  font-weight: 400;
  letter-spacing: 0.06em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.blog-nav:not(.is-solid) .blog-nav__brand,
.blog-nav:not(.is-solid) .blog-nav__link,
.blog-nav:not(.is-solid) .blog-nav__btn {
  text-shadow: 0 1px 6px var(--blog-mask);
}
.blog-nav__menu {
  display: flex;
  align-items: center;
  gap: 2px;
}
.blog-nav__link {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 40px;
  padding: 0 10px;
  font-size: 15px;
  white-space: nowrap;
}
.blog-nav__link::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 4px;
  height: 2px;
  border-radius: 1px;
  background: currentColor;
  transform: scaleX(0);
  transition: transform 0.3s var(--blog-ease);
}
.blog-nav__link:hover::after,
.blog-nav__link.is-active::after {
  transform: scaleX(1);
}
.blog-nav.is-solid .blog-nav__link:hover,
.blog-nav.is-solid .blog-nav__link.is-active {
  color: var(--blog-accent);
}
.blog-nav__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.blog-nav__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 40px;
  height: 40px;
  padding: 0 10px;
  border-radius: var(--blog-radius-sm);
  font-size: 15px;
  white-space: nowrap;
}
.blog-nav.is-solid .blog-nav__btn:hover {
  color: var(--blog-accent);
}
.blog-nav__btn.is-menu {
  display: none;
}

@media (max-width: 900px) {
  .blog-nav__menu,
  .blog-nav__btn-text {
    display: none;
  }
  .blog-nav__btn {
    min-width: 44px;
    height: 44px;
    padding: 0;
  }
  .blog-nav__btn.is-menu {
    display: inline-flex;
  }
}

/* 抽屉菜单 */
.blog-drawer-mask {
  position: fixed;
  inset: 0;
  z-index: var(--blog-z-drawer);
  background: var(--blog-mask);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.3s;
}
.blog-drawer-mask.is-open {
  opacity: 1;
  pointer-events: auto;
}
.blog-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: var(--blog-z-drawer);
  width: min(300px, 86vw);
  padding: 28px 20px 24px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--blog-card);
  color: var(--blog-text);
  box-shadow: -8px 0 32px var(--blog-shadow-color);
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: translateX(100%);
  visibility: hidden;
  transition: transform 0.4s var(--blog-ease), visibility 0s 0.4s;
}
.blog-drawer.is-open {
  transform: none;
  visibility: visible;
  transition: transform 0.4s var(--blog-ease), visibility 0s;
}
.blog-drawer__close {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  color: var(--blog-text-2);
}
.blog-drawer__avatar {
  width: 84px;
  height: 84px;
  border-radius: 50%;
  object-fit: cover;
  background: var(--blog-card-alt);
}
.blog-drawer__name {
  margin-top: 10px;
  font-family: var(--blog-font-display);
  font-size: 19px;
  font-weight: 400;
  letter-spacing: 0.04em;
}
.blog-drawer__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 100%;
  margin: 16px 0;
  padding: 10px 0;
  border-top: 1px solid var(--blog-border);
  border-bottom: 1px solid var(--blog-border);
  text-align: center;
}
.blog-drawer__stats a {
  display: flex;
  flex-direction: column;
  padding: 4px 0;
}
.blog-drawer__stats b {
  font-size: 18px;
}
.blog-drawer__stats span {
  font-size: 13px;
  color: var(--blog-text-3);
}
.blog-drawer__menu {
  width: 100%;
}
.blog-drawer__menu a {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 46px;
  padding: 0 14px;
  border-radius: var(--blog-radius-sm);
  font-size: 15px;
}
.blog-drawer__menu a:hover,
.blog-drawer__menu a.is-active {
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
}
.blog-drawer__theme {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 46px;
  margin-top: 12px;
  padding: 0 14px;
  border-radius: var(--blog-radius-sm);
  border: 1px solid var(--blog-border);
  font-size: 15px;
}
</style>
