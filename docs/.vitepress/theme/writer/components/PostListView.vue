<script setup lang="ts">
/* 文章列表（#/）：本地稿子在最上面，下面是仓库里的文章，按发布时间从新到旧。可以按标题搜索 */
import { computed, onMounted, ref } from 'vue'
import { useData } from 'vitepress'
import {
  CircleAlert,
  ExternalLink,
  FilePen,
  FilePlus,
  FileText,
  Folder,
  Info,
  RotateCw,
  Search,
  Trash2,
  X
} from 'lucide-vue-next'
import type { ThemeConfig } from '../../types'
import type { LocalDraft } from '../types'
import { deletePost } from '../lib/publish'
import { deleteDraft, deleteImages, storageMode } from '../lib/drafts'
import { pathToSlug, postUrl } from '../lib/paths'
import { useSession } from '../composables/useSession'
import { go, hashOf } from '../composables/useHashRoute'
import { loadDrafts, loadPosts, postIndex, type PostEntry } from '../composables/usePostIndex'
import { showToast } from '../composables/useToast'
import { errorText, friendlyTime, showDate } from '../composables/utils'
import DropdownMenu from './DropdownMenu.vue'
import type { MenuItem } from './DropdownMenu.vue'
import UserMenu from './UserMenu.vue'
import BaseDialog from './BaseDialog.vue'

const { theme } = useData<ThemeConfig>()
const session = useSession()
const { backend, target } = session
/** 令牌过期了或者没有权限：重试没用，要换一个令牌 */
const needsLogin = computed(() => ['unauthorized', 'forbidden'].includes(postIndex.errorCode))

const query = ref('')
const q = computed(() => query.value.trim().toLowerCase())

/** 浏览器存不了稿子（drafts 改存在内存里） */
const memoryOnly = ref(false)

onMounted(() => {
  void loadPosts(backend)
  void loadDrafts()
  storageMode()
    .then((mode) => (memoryOnly.value = mode === 'memory'))
    .catch(() => {})
})

function refresh() {
  void loadPosts(backend, { force: true })
  void loadDrafts()
}

const draftKeys = computed(() => new Set(postIndex.drafts.map((d) => d.key)))
const remotePaths = computed(() => new Set((postIndex.posts ?? []).map((p) => p.path)))

/** 本地有、仓库里还没有的稿子：新文章，或者仓库里已经被删掉的文章的修改 */
const localOnly = computed(() =>
  postIndex.drafts
    .filter((d) => d.key.startsWith('new:') || (postIndex.posts !== null && !remotePaths.value.has(d.key)))
    .sort((a, b) => b.updatedAt - a.updatedAt)
)

function hit(title: string) {
  return !q.value || title.toLowerCase().includes(q.value)
}
const shownLocal = computed(() => localOnly.value.filter((d) => hit(d.post.meta.title || '')))
const shownPosts = computed(() => (postIndex.posts ?? []).filter((p) => hit(p.meta.title || p.slug)))

function openPost(p: PostEntry) {
  go(hashOf({ name: 'edit', slug: p.slug }))
}
function openDraft(d: LocalDraft) {
  if (d.key.startsWith('new:')) go(hashOf({ name: 'new', id: d.key.slice(4) }))
  else go(hashOf({ name: 'edit', slug: pathToSlug(d.key) }))
}

const postMenu: MenuItem[] = [
  { key: 'open', label: '在网站上打开', icon: ExternalLink },
  { key: 'delete', label: '删除', icon: Trash2, danger: true }
]
const draftMenu: MenuItem[] = [{ key: 'delete', label: '删除稿子', icon: Trash2, danger: true }]

function onPostMenu(key: string, p: PostEntry) {
  if (key === 'open') window.open(postUrl(target.siteUrl, p.slug), '_blank', 'noopener')
  else if (key === 'delete') askDelete({ kind: 'post', post: p })
}
function onDraftMenu(key: string, d: LocalDraft) {
  if (key === 'delete') askDelete({ kind: 'draft', draft: d })
}

// ---------- 删除 ----------
type Pending = { kind: 'post'; post: PostEntry } | { kind: 'draft'; draft: LocalDraft }
const pending = ref<Pending | null>(null)
const deleting = ref(false)
const deleteError = ref('')
const pendingTitle = computed(() => {
  const p = pending.value
  if (!p) return ''
  return p.kind === 'post' ? p.post.meta.title || p.post.slug : p.draft.post.meta.title || '无标题'
})

function askDelete(p: Pending) {
  deleteError.value = ''
  pending.value = p
}

async function confirmDelete() {
  const p = pending.value
  if (!p) return
  deleting.value = true
  deleteError.value = ''
  try {
    if (p.kind === 'post') {
      await deletePost(backend, p.post.path, pendingTitle.value)
      const local = postIndex.drafts.find((d) => d.key === p.post.path)
      if (local) await Promise.allSettled([deleteDraft(local.key), deleteImages(local.imageIds)])
      if (postIndex.posts) postIndex.posts = postIndex.posts.filter((x) => x.path !== p.post.path)
      showToast(
        backend.mode === 'mock'
          ? `已从本地测试仓库删除「${pendingTitle.value}」`
          : target.deploys
            ? `已删除「${pendingTitle.value}」，网站一两分钟后更新`
            : `已删除「${pendingTitle.value}」（提交到 ${target.branch} 分支，网站上的文章不受影响）`,
        { kind: 'success', duration: 5000 }
      )
      void loadPosts(backend, { force: true })
    } else {
      await deleteDraft(p.draft.key)
      await deleteImages(p.draft.imageIds).catch(() => {})
      showToast('已删除稿子', { kind: 'success' })
    }
    pending.value = null
    void loadDrafts()
  } catch (err) {
    deleteError.value = errorText(err)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="wr-list-page">
    <header class="wr-listbar">
      <div class="wr-brand">
        <span class="wr-brand__site">{{ theme.title }}</span>
        <span class="wr-brand__app">写作台</span>
      </div>

      <label class="wr-search">
        <Search class="wr-search__icon" :size="16" aria-hidden="true" />
        <input
          v-model="query"
          class="wr-search__input"
          type="search"
          placeholder="搜索文章标题"
          aria-label="按标题搜索文章"
          enterkeyhint="search"
        />
        <button
          v-if="query"
          type="button"
          class="wr-search__clear"
          aria-label="清空搜索"
          title="清空搜索"
          @click="query = ''"
        >
          <X :size="14" aria-hidden="true" />
        </button>
      </label>

      <div class="wr-listbar__actions">
        <button
          type="button"
          class="wr-btn wr-btn--primary wr-new-btn"
          aria-label="新建文章"
          title="新建文章"
          @click="go('#/new')"
        >
          <FilePlus :size="16" aria-hidden="true" />
          <span class="wr-new-btn__label">新建文章</span>
        </button>
        <UserMenu />
      </div>
    </header>

    <main class="wr-list-main">
      <p v-if="backend.mode === 'mock'" class="wr-trial">
        <Info :size="16" aria-hidden="true" />
        <span>本地测试仓库：文章只存在这个浏览器里，发布不会提交到 GitHub，也不会更新网站</span>
      </p>
      <p v-else-if="!target.deploys" class="wr-trial">
        <Info :size="16" aria-hidden="true" />
        <span>试用中：发布的文章会提交到 {{ target.branch }} 分支，不会更新网站</span>
      </p>

      <section v-if="shownLocal.length" class="wr-section" aria-labelledby="wr-local-title">
        <div class="wr-section__head">
          <h2 id="wr-local-title" class="wr-section__title">
            本地稿子<span class="wr-section__count">{{ shownLocal.length }}</span>
          </h2>
          <span class="wr-section__note">只存在这个浏览器里，发布后才会出现在仓库</span>
        </div>
        <ul class="wr-card wr-rows">
          <li v-for="d in shownLocal" :key="d.key" class="wr-row">
            <button type="button" class="wr-row__main" @click="openDraft(d)">
              <FilePen class="wr-row__icon" :size="18" aria-hidden="true" />
              <span class="wr-row__title">
                <span class="wr-row__text" :class="{ 'is-empty': !d.post.meta.title }">{{
                  d.post.meta.title || '无标题'
                }}</span>
                <span class="wr-badge is-accent">未发布</span>
                <span v-if="d.post.meta.draft" class="wr-badge">草稿</span>
              </span>
              <span class="wr-row__terms">
                <span v-for="c in d.post.meta.categories" :key="'c' + c" class="wr-row__cat">
                  <Folder :size="13" aria-hidden="true" />{{ c }}
                </span>
                <span v-for="t in d.post.meta.tags" :key="'t' + t" class="wr-chip">{{ t }}</span>
              </span>
              <span class="wr-row__date">{{ friendlyTime(d.updatedAt) }} 保存</span>
            </button>
            <DropdownMenu
              class="wr-row__menu"
              :items="draftMenu"
              label="更多操作"
              @select="(key) => onDraftMenu(key, d)"
            />
          </li>
        </ul>
      </section>

      <section class="wr-section" aria-labelledby="wr-all-title">
        <div class="wr-section__head">
          <h2 id="wr-all-title" class="wr-section__title">
            全部文章<span v-if="postIndex.posts" class="wr-section__count">{{ postIndex.posts.length }}</span>
          </h2>
          <button
            type="button"
            class="wr-btn wr-btn--text wr-icon-btn wr-section__refresh"
            aria-label="刷新列表"
            title="刷新列表"
            :disabled="postIndex.loading"
            @click="refresh"
          >
            <RotateCw :size="15" :class="{ 'wr-spin': postIndex.loading && postIndex.posts }" aria-hidden="true" />
          </button>
        </div>

        <p v-if="memoryOnly" class="wr-inline-error" role="alert">
          <CircleAlert :size="16" aria-hidden="true" />
          <span>这个浏览器不能保存稿子（可能开着无痕模式），刷新或关掉页面后，没发布的内容会丢。</span>
        </p>
        <p v-if="postIndex.posts && postIndex.error" class="wr-inline-error" role="alert">
          <CircleAlert :size="16" aria-hidden="true" />
          <span>刷新失败：{{ postIndex.error }}</span>
          <button type="button" class="wr-btn wr-btn--text" @click="refresh">重试</button>
        </p>

        <div class="wr-card">
          <div class="wr-rows-head" aria-hidden="true">
            <span>标题</span>
            <span>分类和标签</span>
            <span>发布时间</span>
          </div>

          <ul v-if="!postIndex.posts && !postIndex.error" class="wr-rows" aria-label="正在加载">
            <li v-for="n in 6" :key="n" class="wr-row is-skeleton">
              <span class="wr-skel" :style="{ width: `${[52, 38, 61, 44, 57, 35][n - 1]}%` }" />
              <span class="wr-skel wr-skel--terms" />
              <span class="wr-skel wr-skel--date" />
            </li>
          </ul>

          <div v-else-if="!postIndex.posts" class="wr-state is-error" role="alert">
            <CircleAlert class="wr-state__icon" :size="28" aria-hidden="true" />
            <p class="wr-state__title">文章列表没有读出来</p>
            <p class="wr-state__msg">{{ postIndex.error }}</p>
            <div class="wr-state__actions">
              <button v-if="needsLogin" type="button" class="wr-btn wr-btn--primary" @click="session.logout()">
                重新登录
              </button>
              <button type="button" class="wr-btn wr-btn--secondary" @click="refresh">重试</button>
            </div>
          </div>

          <div v-else-if="postIndex.posts.length === 0" class="wr-state">
            <FileText class="wr-state__icon" :size="28" aria-hidden="true" />
            <p class="wr-state__title">仓库里还没有文章</p>
            <button type="button" class="wr-btn wr-btn--primary" @click="go('#/new')">
              <FilePlus :size="16" aria-hidden="true" />写第一篇
            </button>
          </div>

          <div v-else-if="shownPosts.length === 0" class="wr-state">
            <Search class="wr-state__icon" :size="28" aria-hidden="true" />
            <p class="wr-state__title">没有标题里带「{{ query.trim() }}」的文章</p>
          </div>

          <ul v-else class="wr-rows">
            <li v-for="p in shownPosts" :key="p.path" class="wr-row">
              <button type="button" class="wr-row__main" @click="openPost(p)">
                <FileText class="wr-row__icon" :size="18" aria-hidden="true" />
                <span class="wr-row__title">
                  <span class="wr-row__text">{{ p.meta.title || p.slug }}</span>
                  <span v-if="p.broken" class="wr-badge is-danger">开头信息有误</span>
                  <span v-if="p.meta.draft" class="wr-badge">草稿</span>
                  <span v-if="draftKeys.has(p.path)" class="wr-badge is-accent">未发布的修改</span>
                </span>
                <span class="wr-row__terms">
                  <span v-for="c in p.meta.categories" :key="'c' + c" class="wr-row__cat">
                    <Folder :size="13" aria-hidden="true" />{{ c }}
                  </span>
                  <span v-for="t in p.meta.tags" :key="'t' + t" class="wr-chip">{{ t }}</span>
                </span>
                <span class="wr-row__date">{{ showDate(p.meta.date) }}</span>
              </button>
              <DropdownMenu
                class="wr-row__menu"
                :items="postMenu"
                label="更多操作"
                @select="(key) => onPostMenu(key, p)"
              />
            </li>
          </ul>
        </div>
      </section>
    </main>

    <BaseDialog
      v-if="pending"
      :title="pending.kind === 'post' ? '删除这篇文章？' : '删除这份稿子？'"
      :busy="deleting"
      @close="pending = null"
    >
      <p v-if="pending.kind === 'post' && backend.mode === 'mock'" class="wr-dialog-text">
        「{{ pendingTitle }}」会从本地测试仓库里删除，博客的文件和网站都不受影响。
      </p>
      <p v-else-if="pending.kind === 'post'" class="wr-dialog-text">
        「{{ pendingTitle }}」会从仓库里删除（提交到 {{ target.branch }} 分支）。
        {{ target.deploys ? '网站更新后，这篇文章就打不开了。' : '试用中，网站上的文章不受影响。' }}
        <template v-if="draftKeys.has(pending.post.path)">本机上这篇没发布的修改也会一起删掉。</template>
      </p>
      <p v-else class="wr-dialog-text">「{{ pendingTitle }}」还没有发布，删除后就找不回来了。</p>
      <p v-if="deleteError" class="wr-dialog-error" role="alert">{{ deleteError }}</p>
      <template #footer>
        <button type="button" class="wr-btn wr-btn--secondary" :disabled="deleting" @click="pending = null">取消</button>
        <button type="button" class="wr-btn wr-btn--danger" :disabled="deleting" @click="confirmDelete">
          {{ deleting ? '正在删除…' : '删除' }}
        </button>
      </template>
    </BaseDialog>
  </div>
</template>

