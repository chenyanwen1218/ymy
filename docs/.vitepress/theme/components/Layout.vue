<script setup lang="ts">
/**
 * 整体布局：导航 → 页头（横幅）→ 主栏 + 右侧栏 → 页脚，外加悬浮按钮、搜索、音乐和特效。
 * 页面类型由 front matter 的 layout 决定：home / archives / tags / categories / moments（即刻）/ album（相册首页）/
 * album-detail（单个相册）/ wishes（心愿清单）/ notebooks（手写笔记本首页）/ notebook（单本笔记本）/ handbook，
 * posts/ 目录下的是自己的文章，handbook/ 目录下的是「AI 手册」的转载文章，其余是普通页面（例如关于页）。
 * layout: writer 是网页写作台（docs/write.md），整页只显示写作台，不要导航、背景、音乐这些。
 */
import { computed, defineAsyncComponent, watch } from 'vue'
import { Content, useData, useRoute } from 'vitepress'
import type { PageKind, ThemeConfig } from '../types'
import { inkEditing, menuOpen, readMode, tocOpen } from '../composables/useUi'
import { setupBusuanzi } from '../composables/useBusuanzi'

import NavBar from './NavBar.vue'
import PageHeader from './PageHeader.vue'
import SiteFooter from './SiteFooter.vue'
import RightSide from './RightSide.vue'
import SearchHost from './SearchHost.vue'
import SiteBackground from './SiteBackground.vue'

import HomeBanner from './home/HomeBanner.vue'
import PostList from './home/PostList.vue'

import PostHeader from './post/PostHeader.vue'
import PostView from './post/PostView.vue'
import TocCard from './post/TocCard.vue'

import ArchivesView from './pages/ArchivesView.vue'
import TagsView from './pages/TagsView.vue'
import CategoriesView from './pages/CategoriesView.vue'
import NotFoundView from './pages/NotFoundView.vue'

import MomentsView from './moments/MomentsView.vue'
import AlbumIndexView from './album/AlbumIndexView.vue'
import AlbumDetailView from './album/AlbumDetailView.vue'
import WishesView from './wishes/WishesView.vue'
import NotebooksIndexView from './notebooks/NotebooksIndexView.vue'
import NotebookView from './notebooks/NotebookView.vue'

import HandbookIndex from './handbook/HandbookIndex.vue'
import HandbookHeader from './handbook/HandbookHeader.vue'
import HandbookArticle from './handbook/HandbookArticle.vue'
import HandbookChapterCard from './handbook/HandbookChapterCard.vue'

import AuthorCard from './aside/AuthorCard.vue'
import AnnouncementCard from './aside/AnnouncementCard.vue'
import RecentPostsCard from './aside/RecentPostsCard.vue'
import CategoriesCard from './aside/CategoriesCard.vue'
import TagCloudCard from './aside/TagCloudCard.vue'
import ArchivesCard from './aside/ArchivesCard.vue'
import SiteInfoCard from './aside/SiteInfoCard.vue'

// 只在浏览器里需要的部分按需加载
const MusicPlayer = defineAsyncComponent(() => import('./effects/MusicPlayer.vue'))
const CanvasNest = defineAsyncComponent(() => import('./effects/CanvasNest.vue'))
const SakuraPetals = defineAsyncComponent(() => import('./effects/SakuraPetals.vue'))
const ClickText = defineAsyncComponent(() => import('./effects/ClickText.vue'))
const Live2dWidget = defineAsyncComponent(() => import('./live2d/Live2dWidget.vue'))
// 写作台的编辑器很大，只在打开写作台时才下载
const WriterApp = defineAsyncComponent(() => import('../writer/WriterApp.vue'))

const { page, frontmatter, theme } = useData<ThemeConfig>()
const route = useRoute()

const SPECIAL = ['archives', 'tags', 'categories', 'moments', 'album', 'album-detail', 'wishes', 'notebooks', 'notebook', 'handbook'] as const

const kind = computed<PageKind>(() => {
  if (page.value.isNotFound) return 'notfound'
  const layout = frontmatter.value.layout
  if (layout === 'home') return 'home'
  if (layout === 'writer') return 'writer'
  if ((SPECIAL as readonly string[]).includes(layout)) return layout as PageKind
  if (page.value.relativePath.startsWith('posts/')) return 'post'
  if (page.value.relativePath.startsWith('handbook/')) return 'handbook-article'
  return 'page'
})
/** 有目录、阅读模式的页面：自己的文章和手册文章 */
/** 全站背景动画：花瓣（默认）、连线，或者不要 */
const background = computed(() => theme.value.effects?.background ?? 'petals')
const isArticle = computed(() => kind.value === 'post' || kind.value === 'handbook-article')

const title = computed(() => String(page.value.title || frontmatter.value.title || theme.value.title))
const showAside = computed(
  () => kind.value !== 'notfound' && frontmatter.value.aside !== false && !readMode.value
)

setupBusuanzi()

watch(
  () => route.path,
  () => {
    menuOpen.value = false
    tocOpen.value = false
    readMode.value = false
  }
)
</script>

<template>
  <ClientOnly v-if="kind === 'writer'">
    <WriterApp />
  </ClientOnly>
  <div
    v-else
    class="blog-app"
    :class="[`is-${kind}`, { 'read-mode': readMode, 'has-site-bg': !!theme.siteBackground, 'is-bg-light': theme.bannerTone === 'light' }]"
  >
    <SiteBackground v-if="theme.siteBackground" />
    <a class="blog-skip" href="#main">跳到正文</a>

    <!-- 手写编辑器开着时不画背景动画（编辑器盖满了屏幕，看不见），写字更跟手 -->
    <ClientOnly>
      <SakuraPetals v-if="background === 'petals' && !inkEditing" mode="ambient" />
      <CanvasNest v-else-if="background === 'lines' && !inkEditing" />
    </ClientOnly>

    <NavBar
      :over-banner="kind !== 'notfound'"
      :light-banner="theme.bannerTone === 'light' && (kind === 'home' || !!theme.siteBackground)"
    />

    <HomeBanner v-if="kind === 'home'" />
    <PostHeader v-else-if="kind === 'post'" />
    <HandbookHeader v-else-if="kind === 'handbook-article'" />
    <PageHeader v-else-if="kind !== 'notfound'" :title="title" :image="frontmatter.cover" />

    <div class="blog-layout" :class="{ 'no-aside': !showAside }">
      <main id="main" class="blog-main" tabindex="-1">
        <PostList v-if="kind === 'home'" />
        <PostView v-else-if="kind === 'post'" />
        <ArchivesView v-else-if="kind === 'archives'" />
        <TagsView v-else-if="kind === 'tags'" />
        <CategoriesView v-else-if="kind === 'categories'" />
        <MomentsView v-else-if="kind === 'moments'" />
        <AlbumIndexView v-else-if="kind === 'album'" />
        <AlbumDetailView v-else-if="kind === 'album-detail'" />
        <WishesView v-else-if="kind === 'wishes'" />
        <NotebooksIndexView v-else-if="kind === 'notebooks'" />
        <NotebookView v-else-if="kind === 'notebook'" />
        <HandbookIndex v-else-if="kind === 'handbook'" />
        <HandbookArticle v-else-if="kind === 'handbook-article'" />
        <NotFoundView v-else-if="kind === 'notfound'" />
        <article v-else class="blog-card blog-article">
          <Content class="vp-doc" />
        </article>
      </main>

      <aside v-if="showAside" class="blog-aside" aria-label="侧栏">
        <template v-if="kind === 'post'">
          <AuthorCard />
          <div class="blog-aside__sticky">
            <TocCard />
          </div>
        </template>
        <template v-else-if="kind === 'handbook-article'">
          <HandbookChapterCard />
          <div class="blog-aside__sticky">
            <TocCard />
          </div>
        </template>
        <template v-else>
          <AuthorCard />
          <AnnouncementCard />
          <RecentPostsCard />
          <CategoriesCard />
          <TagCloudCard />
          <ArchivesCard />
          <SiteInfoCard />
        </template>
      </aside>
    </div>

    <SiteFooter />
    <RightSide :is-post="isArticle" />
    <SearchHost />

    <ClientOnly>
      <MusicPlayer v-if="theme.music?.enable" />
      <ClickText v-if="theme.effects?.clickText" />
      <Live2dWidget v-if="theme.live2d?.enable" />
    </ClientOnly>
  </div>
</template>

<style>
.blog-main:focus {
  outline: none;
}
.read-mode .blog-layout {
  max-width: 920px;
}
</style>
