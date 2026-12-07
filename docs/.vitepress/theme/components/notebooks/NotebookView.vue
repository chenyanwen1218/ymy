<script setup lang="ts">
/*
 * 一本手写笔记本 /notebooks/<网址名>：名字、介绍、日期，下面一页接一页往下排，旁边（手机和平板上是上面）是页面目录，
 * 点缩略图跳到那一页。每一页用 InkViewer 显示：滚到附近才加载，胶带点一下揭开；
 * 导入 PDF 的页上有页签（YAML 里的 links），点一下跳到它指的那一页，网址在新标签页里打开。
 * 数据由 docs/notebooks/[slug].paths.ts 放在这个页面的 params.notebook 里。
 * 博主模式下可以加页、写页、调顺序、删页、改信息、发布（owner/ 里的组件，只在博主的浏览器里才下载）；
 * 这台设备上没发布的页显示草稿的样子，标着「没发布」。
 */
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useData, withBase } from 'vitepress'
import CardHead from '../pages/CardHead.vue'
import Icon from '../Icon.vue'
import { showDate, type Notebook } from './notebook'
import { deletedNotebooks, draftsOf, fileUrl, mergePages, sessionNotebooks, viewerPath, type PageView } from './store'
import { prefersReducedMotion } from '../../composables/useUi'
import { useOwner } from '../../composables/useOwner'

// 显示手写页的组件只在笔记本页面上用到，单独下载，不放进每个页面都要下载的代码里
const InkViewer = defineAsyncComponent(() => import('../../ink/viewer/InkViewer.vue'))
const NotebookOwner = defineAsyncComponent(() => import('./owner/NotebookOwner.vue'))
const PageTools = defineAsyncComponent(() => import('./owner/PageTools.vue'))
// 提示条放在这里而不是博主工具里：删掉笔记本以后博主工具就不显示了，提示条还要留着
const NbToast = defineAsyncComponent(() => import('./owner/NbToast.vue'))

const { params } = useData()
const owner = useOwner()

const slug = computed(() => String(params.value?.slug ?? ''))
const built = computed(() => (params.value?.notebook as Notebook | undefined) ?? null)
const deleted = computed(() => owner.isOwner.value && deletedNotebooks.has(slug.value))
const notebook = computed<Notebook | null>(() => {
  if (deleted.value) return null
  return (owner.isOwner.value && sessionNotebooks.get(slug.value)) || built.value
})
const pages = computed<PageView[]>(() => {
  const nb = notebook.value
  if (!nb) return []
  return mergePages(nb.pages, owner.isOwner.value ? draftsOf(nb.slug) : [])
})

const created = computed(() => showDate(notebook.value?.created ?? ''))
const updated = computed(() => showDate(notebook.value?.updated ?? ''))

/** 缩略图：有草稿的先用草稿画成的图，还没画好时用网站上的 */
function thumbOf(p: PageView): string {
  if (p.draft?.preview) return p.draft.preview
  return p.page ? fileUrl(p.page.thumb, p.page.updated) : ''
}
function alt(p: PageView) {
  return `${notebook.value?.title ?? ''} 第 ${p.n} 页（手写）`
}
const ratio = (p: PageView) => `${p.width} / ${p.height}`

/* ---------- 页面目录：点缩略图跳过去，滚动时标出正在看的那一页 ---------- */

const current = ref(1)
const rail = ref<HTMLElement | null>(null)
const list = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null

function jump(e: MouseEvent, n: number) {
  if (document.getElementById(`page-${n}`)) e.preventDefault()
  scrollToPage(n)
}

function scrollToPage(n: number) {
  const el = document.getElementById(`page-${n}`)
  if (!el) return
  el.scrollIntoView({ behavior: prefersReducedMotion.value ? 'auto' : 'smooth', block: 'start' })
  history.replaceState(history.state, '', `#page-${n}`)
  current.value = n
  // 读屏软件和键盘：焦点移到那一页上
  el.focus({ preventScroll: true })
}

/* ---------- 页上能点的区域（导入的 PDF 里的页签） ---------- */

/** 给 InkViewer 的能点的区域：跳页的写上「跳到第 N 页」，指向这本里没有的页的不要 */
function linksOf(p: PageView) {
  const list = p.page?.links
  if (!list?.length) return undefined
  const numbers = new Map(pages.value.map((x) => [x.id, x.n]))
  const out = []
  for (const l of list) {
    const box = { x: l.x, y: l.y, width: l.width, height: l.height }
    if (l.page) {
      const n = numbers.get(l.page)
      if (n) out.push({ ...box, page: l.page, label: `跳到第 ${n} 页` })
    } else if (l.url) {
      out.push({ ...box, url: l.url, label: '打开链接' })
    }
  }
  return out.length ? out : undefined
}

function onLink(link: { page?: string; url?: string }) {
  if (link.page) {
    const n = pages.value.find((x) => x.id === link.page)?.n
    if (n) scrollToPage(n)
  } else if (link.url && /^https?:\/\//i.test(link.url)) {
    window.open(link.url, '_blank', 'noopener,noreferrer')
  }
}

/** 目录里正在看的那一页滚到看得见的地方（只滚目录本身，不动整个页面） */
function revealThumb(n: number) {
  const box = rail.value
  const item = box?.querySelector<HTMLElement>(`[data-n="${n}"]`)
  if (!box || !item) return
  const behavior = prefersReducedMotion.value ? 'auto' : 'smooth'
  if (box.scrollWidth > box.clientWidth + 1) {
    const left = item.offsetLeft - (box.clientWidth - item.offsetWidth) / 2
    box.scrollTo({ left, behavior })
  } else if (box.scrollHeight > box.clientHeight + 1) {
    const top = item.offsetTop - (box.clientHeight - item.offsetHeight) / 2
    box.scrollTo({ top, behavior })
  }
}

function observe() {
  observer?.disconnect()
  if (typeof IntersectionObserver === 'undefined' || !list.value) return
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        const n = Number((e.target as HTMLElement).dataset.n)
        if (n && n !== current.value) current.value = n
      }
    },
    // 屏幕中间那条线经过哪一页，哪一页就是正在看的
    { rootMargin: '-45% 0px -54% 0px' }
  )
  list.value.querySelectorAll<HTMLElement>('.nb-page').forEach((el) => observer!.observe(el))
}

watch(current, (n) => revealThumb(n))
watch(
  () => pages.value.map((p) => p.id).join(','),
  async () => {
    await nextTick()
    observe()
  }
)
onMounted(observe)
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <section class="blog-card nb-view">
    <template v-if="notebook">
      <CardHead
        icon="notebook-pen"
        :title="notebook.title"
        :meta="`${pages.length} 页`"
        link-text="全部笔记本"
        :link-href="withBase('/notebooks')"
      />
      <p v-if="notebook.description" class="nb-view__desc">{{ notebook.description }}</p>
      <p v-if="created || updated" class="blog-meta nb-view__meta">
        <span v-if="created" class="blog-meta__item">
          <Icon name="calendar" :size="14" />
          <span>创建于 <time :datetime="notebook.created">{{ created }}</time></span>
        </span>
        <span v-if="updated" class="blog-meta__item">
          <Icon name="history" :size="14" />
          <span>更新于 <time :datetime="notebook.updated">{{ updated }}</time></span>
        </span>
      </p>
      <p v-if="notebook.example" class="nb-view__example">
        <Icon name="sparkles" :size="16" />
        <span>
          这是一本示例笔记本，看看手写笔记大概的样子：第 1 页的答案贴着胶带，点一下就能揭开。
          <template v-if="owner.isOwner.value">不需要的话，点下面的「删除笔记本」删掉它。</template>
        </span>
      </p>

      <NotebookOwner v-if="owner.isOwner.value" :notebook="notebook" :built="built" :pages="pages" />

      <div v-if="pages.length" class="nb-body" :class="{ 'has-rail': pages.length > 1 }">
        <nav v-if="pages.length > 1" ref="rail" class="nb-rail" aria-label="页面目录">
          <ol class="nb-rail__list">
            <li v-for="p in pages" :key="p.id" :data-n="p.n">
              <a
                class="nb-thumb"
                :class="{ 'is-current': current === p.n, 'is-draft': !!p.draft }"
                :href="`#page-${p.n}`"
                :aria-current="current === p.n ? 'true' : undefined"
                @click="jump($event, p.n)"
              >
                <span class="nb-thumb__img" :style="{ aspectRatio: ratio(p) }">
                  <img v-if="thumbOf(p)" :src="thumbOf(p)" :alt="`第 ${p.n} 页`" loading="lazy" decoding="async" />
                  <span v-else class="sr-only">第 {{ p.n }} 页</span>
                </span>
                <span class="nb-thumb__n" aria-hidden="true">{{ p.n }}</span>
              </a>
            </li>
          </ol>
        </nav>

        <ol ref="list" class="nb-pages">
          <li
            v-for="p in pages"
            :id="`page-${p.n}`"
            :key="p.id"
            class="nb-page"
            :class="{ 'is-wide': p.width > p.height }"
            :data-n="p.n"
            tabindex="-1"
            :aria-label="`第 ${p.n} 页`"
          >
            <!-- 草稿的图先占好位置；网站上的页由 InkViewer 按 width、height 自己占位置 -->
            <div class="nb-page__sheet" :style="p.draft || !p.page ? { aspectRatio: ratio(p) } : undefined">
              <img v-if="p.draft?.preview" class="nb-page__draft" :src="p.draft.preview" :alt="`${alt(p)}，还没发布`" />
              <span v-else-if="p.draft && !p.page" class="nb-page__placeholder">{{ p.draft.empty ? '空白的一页' : '正在画草稿…' }}</span>
              <InkViewer
                v-else-if="p.page"
                :svg="viewerPath(p.page.svg, p.page.updated)"
                :preview="viewerPath(p.page.preview, p.page.updated)"
                :width="p.page.width"
                :height="p.page.height"
                :alt="alt(p)"
                :links="linksOf(p)"
                @link="onLink"
              />
            </div>
            <div class="nb-page__foot">
              <span class="nb-page__n">第 {{ p.n }} 页</span>
              <time v-if="p.page?.updated" class="nb-page__date" :datetime="p.page.updated.slice(0, 10)">{{ showDate(p.page.updated) }}</time>
              <span v-if="p.draft" class="nb-page__badge">{{ p.page ? '改过，还没发布' : '新的一页，还没发布' }}</span>
              <PageTools v-if="owner.isOwner.value" :notebook="notebook" :pages="pages" :view="p" />
            </div>
          </li>
        </ol>
      </div>

      <div v-else class="nb-view__empty">
        <Icon name="pencil" :size="28" />
        <p v-if="owner.isOwner.value">这本还是空的，点「加一页」开始写吧。</p>
        <p v-else>这本还是空的，博主正在写第一页。</p>
      </div>
    </template>

    <div v-else class="nb-view__empty">
      <Icon name="trash" :size="28" />
      <p>{{ deleted ? '这本笔记本已经删掉了。网站更新以后，这个页面就没有了。' : '找不到这本笔记本。' }}</p>
      <a class="blog-btn is-ghost" :href="withBase('/notebooks')">
        <Icon name="arrow-left" :size="16" />
        <span>回到全部笔记本</span>
      </a>
    </div>

    <NbToast v-if="owner.isOwner.value" />
  </section>
</template>

<style scoped>
.nb-view {
  padding: 28px 32px 36px;
}
.nb-view :deep(.head) {
  margin-bottom: 14px;
}
.nb-view__desc {
  margin: 0 0 6px;
  font-size: 15px;
  line-height: 1.75;
  color: var(--blog-text-2);
  overflow-wrap: anywhere;
  white-space: pre-line;
}
.nb-view__meta {
  margin: 0 0 16px;
}
.nb-view__example {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0 0 20px;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--blog-accent-softer);
  font-size: 14px;
  line-height: 1.7;
  color: var(--blog-text-2);
}
.nb-view__example > .blog-icon {
  flex: none;
  margin-top: 4px;
  color: var(--blog-accent);
}

/* ---------- 目录 + 页 ---------- */
.nb-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
}

.nb-rail {
  /* 手机和平板上：一行缩略图，左右滑 */
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: thin;
  margin: 0 -6px;
  padding: 4px 6px 8px;
}
.nb-rail__list {
  display: flex;
  gap: 12px;
  width: max-content;
}
.nb-thumb {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 44px;
  padding: 4px;
  border-radius: 10px;
  color: var(--blog-text-3);
  transition: background 0.2s, color 0.2s;
}
.nb-thumb__img {
  display: block;
  width: auto;
  height: 96px;
  overflow: hidden;
  border-radius: 4px;
  background: #fffefc;
  box-shadow: 0 0 0 1px var(--blog-border), 0 2px 6px var(--blog-shadow-color);
  transition: box-shadow 0.2s;
}
.nb-thumb__img img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.nb-thumb__n {
  font-size: 12px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.nb-thumb:hover {
  color: var(--blog-accent);
}
.nb-thumb.is-current {
  color: var(--blog-accent);
  background: var(--blog-accent-softer);
}
.nb-thumb.is-current .nb-thumb__img {
  box-shadow: 0 0 0 2px var(--blog-accent), 0 2px 8px var(--blog-shadow-color);
}
.nb-thumb.is-draft .nb-thumb__n::after {
  content: ' ·';
  color: var(--blog-accent);
}
.nb-thumb:focus-visible {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}

.nb-pages {
  display: flex;
  flex-direction: column;
  gap: 28px;
  min-width: 0;
}
.nb-page {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  scroll-margin-top: calc(var(--blog-nav-h) + 16px);
}
.nb-page.is-wide {
  max-width: 100%;
}
.nb-page:focus {
  outline: none;
}
.nb-page:focus-visible .nb-page__sheet {
  outline: 2px solid var(--blog-accent);
  outline-offset: 4px;
}
.nb-page__sheet {
  /* 这一页已经有纸的框了：手写页铺满纸宽，不按屏幕高度缩小（竖版的页才不会比纸窄一截） */
  --ink-width: 100%;
  position: relative;
  overflow: hidden;
  border-radius: 6px;
  background: #fffefc;
  box-shadow: 0 0 0 1px var(--blog-border), 0 2px 6px var(--blog-shadow-color), 0 12px 28px var(--blog-shadow-color);
}
/* 只定宽度，别的（显示方式、怎么占位置）交给 InkViewer 自己 */
.nb-page__sheet > :deep(*) {
  width: 100%;
}
.nb-page__draft {
  display: block;
  height: 100%;
  object-fit: contain;
}
.nb-page__placeholder {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 14px;
  color: #9a8590;
}
.nb-page__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  min-height: 44px;
  padding: 8px 4px 0;
  font-size: 13px;
  color: var(--blog-text-3);
}
.nb-page__n {
  font-family: var(--blog-font-display);
  font-size: 15px;
  letter-spacing: 0.04em;
  color: var(--blog-text-2);
}
.nb-page__date {
  font-variant-numeric: tabular-nums;
}
.nb-page__badge {
  padding: 1px 9px;
  border-radius: 999px;
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
  font-size: 12px;
  line-height: 1.7;
}

.nb-view__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 36px 12px 24px;
  text-align: center;
  font-size: 15px;
  color: var(--blog-text-3);
}
.nb-view__empty p {
  margin: 0;
}
.nb-view__empty > .blog-icon {
  color: var(--blog-accent);
}

/* 宽屏电脑：目录放在左边，跟着滚动 */
@media (min-width: 1024px) {
  .nb-body.has-rail {
    grid-template-columns: 112px minmax(0, 1fr);
    gap: 28px;
    align-items: start;
  }
  .nb-rail {
    position: sticky;
    top: calc(var(--blog-nav-h) + 16px);
    max-height: calc(100vh - var(--blog-nav-h) - 32px);
    margin: 0;
    padding: 4px 6px 4px 2px;
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
  }
  .nb-rail__list {
    flex-direction: column;
    width: auto;
  }
  .nb-thumb__img {
    width: 88px;
    height: auto;
  }
}

@media (max-width: 640px) {
  .nb-view {
    padding: 22px 12px 24px;
  }
  .nb-view :deep(.head),
  .nb-view__desc,
  .nb-view__meta {
    padding-inline: 4px;
  }
  .nb-thumb__img {
    height: 80px;
  }
  .nb-pages {
    gap: 22px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .nb-thumb,
  .nb-thumb__img {
    transition: none;
  }
}
</style>
