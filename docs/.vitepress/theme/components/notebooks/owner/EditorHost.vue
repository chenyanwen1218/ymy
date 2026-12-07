<script setup lang="ts">
/*
 * 全屏写一页：外面是 InkEditor，顶栏最右边放这里的按钮：自动保存的状态、上一页、页码（点开是页面列表）、下一页、
 * 在这页后面加一页、发布。换页时换 pageKey，编辑器清掉撤销记录、把新的一页放进屏幕。
 *
 * 每改一笔，停下来半秒就存进浏览器（drafts.ts），换页、关掉、切到别的应用时马上存；
 * 改回和网站上一模一样时删掉草稿。打开一页的顺序：浏览器里的草稿 → 这个标签页里刚发布的 → 仓库里的 → 网站上的。
 * 开着编辑器时按手机、平板的返回键只关掉编辑器，不离开这一页。
 * 导入 PDF 的页上有页签（能点的区域）：用手指点一下，先存好这一页，再跳到它指的那一页，和在页面列表里点一样。
 */
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import FilePlus from 'lucide-vue-next/dist/esm/icons/file-plus.js'
import Upload from 'lucide-vue-next/dist/esm/icons/upload.js'
import CloudCheck from 'lucide-vue-next/dist/esm/icons/cloud-check.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import CircleAlert from 'lucide-vue-next/dist/esm/icons/circle-alert.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import type { InkDoc, InkImageResolver } from '../../../ink/types'
import { normalizeDoc } from '../../../ink/core/doc'
import { installOwnerStyles } from './styles'
import { deleteDrafts, getDraft, putDraft, type PageDraft } from './drafts'
import { storeImage } from './images'
import {
  addPage,
  backgroundHere,
  backgroundOf,
  canonical,
  checkBackgrounds,
  editorRequest,
  hideDraft,
  parseDraft,
  publishedPages,
  publishRequest,
  renderPreview,
  showDraft
} from './state'
import { showToast } from './toast'
import { loadPublishedJson as loadJson } from './pdf'
import type { Notebook, NotebookPage } from '../notebook'
import { draftKey, draftPages, fileUrl, type PageView } from '../store'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

installOwnerStyles()

const loadError = ref('')
/** 编辑器的代码下载好了（下载好以前先盖着一层「正在打开」） */
const editorLoaded = ref(false)
const loadEditor = () => import('../../../ink/editor/InkEditor.vue')
const InkEditor = defineAsyncComponent({
  loader: loadEditor,
  onError(err, retry, fail, attempts) {
    if (attempts < 2) return retry()
    loadError.value = '编辑器没下载下来，检查一下网络再试。'
    fail()
  }
})

const props = defineProps<{ notebook: Notebook; pages: PageView[]; resolveImage: InkImageResolver }>()
const owner = useOwner()
const slug = computed(() => props.notebook.slug)

/** 正在写的页 */
const pageId = ref('')
/** 想打开的页（打开失败时「再试一次」打开它） */
const wanted = ref('')
const doc = shallowRef<InkDoc | null>(null)
const loading = ref(false)

const index = computed(() => props.pages.findIndex((p) => p.id === pageId.value))
const n = computed(() => index.value + 1)
const total = computed(() => props.pages.length)
const draftCount = computed(() => props.pages.filter((p) => p.draft).length)
const title = computed(() => (n.value ? `第 ${n.value} 页` : ''))

/* ---------- 这一页的草稿信息 ---------- */
let isNew = false
let after = ''
let seq = 0
let base = ''
let createdAt = 0
/** 网站上这一页的 JSON（规整过的）；草稿改回和它一样时删掉草稿。新页是 '' */
let baseJson = ''
let lastSavedJson = ''

type SaveState = 'saved' | 'pending' | 'error'
const saveState = ref<SaveState>('saved')
const saveText = computed(() =>
  saveState.value === 'saved' ? '已经存在这台设备上' : saveState.value === 'pending' ? '正在自动保存…' : '自动保存失败'
)

let timer: ReturnType<typeof setTimeout> | undefined
let chain: Promise<void> = Promise.resolve()

function publishedPage(id: string): NotebookPage | null {
  return props.notebook.pages.find((p) => p.id === id) ?? null
}

/** 网站上这一页的 JSON：这个标签页里刚发布的 → 仓库里的 → 网站上的 */
const loadPublishedJson = (p: NotebookPage) => loadJson(owner, p)

async function loadPage(id: string): Promise<boolean> {
  loading.value = true
  loadError.value = ''
  wanted.value = id
  try {
    const key = draftKey(slug.value, id)
    const draft = await getDraft(key)
    const published = publishedPage(id)
    let next: InkDoc
    if (draft) {
      next = parseDraft(draft)
      ;({ isNew, after, seq, base, createdAt } = draft)
      baseJson = ''
      // 后台读一下网站上的版本：改回原样时就不用留草稿了
      if (published && !draft.isNew) {
        loadPublishedJson(published)
          .then((text) => {
            if (pageId.value === id) baseJson = canonical(JSON.parse(text))
          })
          .catch(() => {})
      }
    } else if (published) {
      next = normalizeDoc(JSON.parse(await loadPublishedJson(published)))
      isNew = false
      after = ''
      seq = 0
      base = published.updated
      createdAt = Date.now()
      baseJson = canonical(next)
    } else {
      throw new Error('这一页不见了（可能刚删掉）。')
    }
    lastSavedJson = JSON.stringify(next)
    doc.value = next
    pageId.value = id
    saveState.value = 'saved'
    return true
  } catch (e) {
    loadError.value = `打开这一页时出错了：${errorText(e)}`
    return false
  } finally {
    loading.value = false
  }
}

/** 马上把这一页存进浏览器（等前面的存完再存，不会乱序） */
function flush(): Promise<void> {
  clearTimeout(timer)
  timer = undefined
  const d = doc.value
  const id = pageId.value
  if (!d || !id) return chain
  const ctx = { isNew, after, seq, base, createdAt, baseJson }
  chain = chain.then(async () => {
    const json = JSON.stringify(d)
    if (json === lastSavedJson) {
      if (pageId.value === id) saveState.value = 'saved'
      return
    }
    const key = draftKey(slug.value, id)
    try {
      // 改回了和网站上一模一样（例如撤销到底）：不用留草稿
      if (!ctx.isNew && ctx.baseJson && canonical(d) === ctx.baseJson) {
        await deleteDrafts([key])
        hideDraft(key)
      } else {
        const rec: PageDraft = {
          key,
          slug: slug.value,
          pageId: id,
          json,
          isNew: ctx.isNew,
          after: ctx.after,
          seq: ctx.seq,
          base: ctx.base,
          createdAt: ctx.createdAt,
          updatedAt: Date.now()
        }
        await putDraft(rec)
        showDraft(rec, d)
      }
      lastSavedJson = json
      if (pageId.value === id && doc.value === d) saveState.value = 'saved'
    } catch (e) {
      saveState.value = 'error'
      showToast(errorText(e), true)
    }
  })
  return chain
}

function onChange(next: InkDoc) {
  doc.value = next
  saveState.value = 'pending'
  clearTimeout(timer)
  timer = setTimeout(flush, 500)
}

/** 离开一页时把它的草稿画成预览图，笔记本页面上显示 */
async function refreshPreview(id: string) {
  const d = await getDraft(draftKey(slug.value, id)).catch(() => undefined)
  if (d) renderPreview(d, props.resolveImage)
}

/** 离开一页：空白的新页不留，别的把草稿画成预览图 */
async function leave(id: string) {
  if (!id) return
  if (!(await dropIfEmptyNew(id))) refreshPreview(id)
}

async function go(id: string) {
  if (!id || id === pageId.value || loading.value) return
  const leaving = pageId.value
  await flush()
  if (await loadPage(id)) leave(leaving)
}

const prev = () => go(props.pages[index.value - 1]?.id ?? '')
const next = () => go(props.pages[index.value + 1]?.id ?? '')

const adding = ref(false)
async function addAfterCurrent() {
  if (adding.value) return
  adding.value = true
  listOpen.value = false
  try {
    await flush()
    const id = await addPage(props.notebook, pageId.value, props.resolveImage)
    await nextTick()
    await go(id)
  } catch (e) {
    showToast(errorText(e), true)
  } finally {
    adding.value = false
  }
}

async function openPublish() {
  listOpen.value = false
  await flush()
  publishRequest.value = slug.value
}

/* 在编辑器里发布了这一页：它成了网站上的最新版本，之后再改都在这个版本上算 */
watch(
  () => publishedPages.get(draftKey(slug.value, pageId.value)),
  (pub) => {
    if (!pub) return
    isNew = false
    after = ''
    seq = 0
    base = pub.updated
    baseJson = canonical(JSON.parse(pub.json))
    // 发布的就是这一份：没有新的改动要存
    if (doc.value && canonical(doc.value) === baseJson) {
      lastSavedJson = JSON.stringify(doc.value)
      saveState.value = 'saved'
    }
  }
)

/* ---------- 点了页上能点的区域（页签、目录） ---------- */
function onLink(link: { page?: string; url?: string }) {
  if (link.page) {
    if (props.pages.some((p) => p.id === link.page)) go(link.page)
    else showToast('这个页签指的那一页已经不在这本里了。')
    return
  }
  const url = link.url ?? ''
  // 只开 http、https 的网址，先问一下，免得写字时手指碰到就跳走
  if (/^https?:\/\//i.test(url) && window.confirm(`在新标签页里打开这个网址吗？\n${url}`)) window.open(url, '_blank', 'noopener,noreferrer')
}

/* ---------- 页面列表 ---------- */
const listOpen = ref(false)
const listToggle = ref<HTMLButtonElement | null>(null)
const listPanel = ref<HTMLElement | null>(null)

async function toggleList() {
  listOpen.value = !listOpen.value
  if (!listOpen.value) return
  checkBackgrounds(props.pages.map(backgroundOf))
  await nextTick()
  listPanel.value?.querySelector<HTMLElement>('[aria-current="true"]')?.focus()
}
function closeList(refocus = true) {
  listOpen.value = false
  if (refocus) listToggle.value?.focus()
}
function onListKey(e: KeyboardEvent) {
  // 不让 Esc 传到编辑器（编辑器按 Esc 会关掉）
  e.stopPropagation()
  if (e.key === 'Escape') closeList()
}
function pick(id: string) {
  closeList(false)
  go(id)
}
function thumbOf(p: PageView) {
  if (p.draft?.preview) return p.draft.preview
  return p.page ? fileUrl(p.page.thumb, p.page.updated) : ''
}

/* ---------- 关掉 ---------- */
const MARK = 'blogInkEditor'
let pushed = false
let closing = false

/** 新加的页一笔都没写就关掉了：不留这一页 */
async function dropIfEmptyNew(id: string) {
  const key = draftKey(slug.value, id)
  const d = await getDraft(key).catch(() => undefined)
  if (!d?.isNew) return false
  try {
    const page = parseDraft(d)
    // 导入 PDF 的页一笔没写也要留着（它有背景图和页签）
    if (page.items.length || page.paper.image || page.links?.length) return false
  } catch {
    return false
  }
  await deleteDrafts([key]).catch(() => {})
  hideDraft(key)
  return true
}

async function close() {
  if (closing) return
  closing = true
  const id = pageId.value
  await flush()
  await leave(id)
  window.removeEventListener('popstate', onPop)
  if (pushed && (history.state as Record<string, unknown> | null)?.[MARK]) {
    pushed = false
    history.back()
  }
  editorRequest.value = null
  if (draftCount.value) showToast('写的内容已经存在这台设备上了。点「发布」以后，网站上才看得到。')
}

/** 按了返回键：加的那一条历史已经退掉了，只关编辑器 */
function onPop() {
  pushed = false
  close()
}

function onHidden() {
  if (document.visibilityState === 'hidden') flush()
}

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
  if (e.key === 'PageDown') {
    e.preventDefault()
    next()
  } else if (e.key === 'PageUp') {
    e.preventDefault()
    prev()
  }
}

onMounted(async () => {
  try {
    const scrollPosition = window.scrollY
    history.replaceState({ ...((history.state as Record<string, unknown> | null) ?? {}), scrollPosition }, '')
    history.pushState({ [MARK]: true, scrollPosition }, '')
    pushed = true
  } catch {}
  window.addEventListener('popstate', onPop)
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', flush)
  window.addEventListener('keydown', onKey)
  loadEditor()
    .then(() => (editorLoaded.value = true))
    .catch(() => {
      /* 下载失败时 defineAsyncComponent 会再试，还不行就显示 loadError */
    })
  await loadPage(editorRequest.value?.pageId ?? '')
})

onBeforeUnmount(() => {
  flush()
  window.removeEventListener('popstate', onPop)
  document.removeEventListener('visibilitychange', onHidden)
  window.removeEventListener('pagehide', flush)
  window.removeEventListener('keydown', onKey)
  if (editorRequest.value?.slug === slug.value) editorRequest.value = null
})
</script>

<template>
  <!-- 编辑器下载下来、这一页读出来之前先盖一层，编辑器出来以后盖在它上面 -->
  <Teleport to="body">
    <div v-if="loadError || !doc || !editorLoaded" class="nb-editor-cover" :role="loadError ? 'alert' : 'status'">
      <template v-if="loadError">
        <CircleAlert :size="22" aria-hidden="true" />
        <p>{{ loadError }}</p>
        <div class="nb-editor-cover__actions">
          <button type="button" class="blog-btn is-ghost ao-btn" @click="close">关掉</button>
          <button v-if="wanted" type="button" class="blog-btn ao-btn" @click="loadPage(wanted)">再试一次</button>
        </div>
      </template>
      <template v-else>
        <LoaderCircle class="ao-spin" :size="22" aria-hidden="true" />
        <p>正在打开…</p>
      </template>
    </div>
  </Teleport>

  <!-- 放到 <body> 下面：铺满屏幕的编辑器不受笔记本卡片的样式影响 -->
  <Teleport to="body">
  <InkEditor
    v-if="doc && !loadError"
    :model-value="doc"
    :page-key="pageId"
    :resolve-image="resolveImage"
    :store-image="storeImage"
    :title="title"
    @update:model-value="onChange"
    @close="close"
    @link="onLink"
  >
    <template #bar-end>
      <div class="nb-ebar">
        <span class="nb-ebar__save" :class="`is-${saveState}`" :title="saveText">
          <component
            :is="saveState === 'saved' ? CloudCheck : saveState === 'pending' ? LoaderCircle : CircleAlert"
            :class="{ 'ao-spin': saveState === 'pending' }"
            :size="18"
            aria-hidden="true"
          />
          <span class="sr-only" role="status">{{ saveText }}</span>
        </span>
        <button type="button" class="nb-ebar__btn" :disabled="index <= 0 || loading" aria-label="上一页" title="上一页（PageUp）" @click="prev">
          <ChevronLeft :size="20" aria-hidden="true" />
        </button>
        <button
          ref="listToggle"
          type="button"
          class="nb-ebar__btn nb-ebar__pages"
          :aria-expanded="listOpen"
          aria-haspopup="true"
          :aria-label="`第 ${n} 页，共 ${total} 页，打开页面列表`"
          title="页面列表"
          @click="toggleList"
        >
          <LoaderCircle v-if="loading" class="ao-spin" :size="16" aria-hidden="true" />
          <span v-else aria-hidden="true">{{ n }} / {{ total }}</span>
        </button>
        <button type="button" class="nb-ebar__btn" :disabled="index >= total - 1 || loading" aria-label="下一页" title="下一页（PageDown）" @click="next">
          <ChevronRight :size="20" aria-hidden="true" />
        </button>
        <button type="button" class="nb-ebar__btn nb-ebar__add" :disabled="adding || loading" aria-label="在这页后面加一页" title="在这页后面加一页" @click="addAfterCurrent">
          <component :is="adding ? LoaderCircle : FilePlus" :class="{ 'ao-spin': adding }" :size="19" aria-hidden="true" />
        </button>
        <button type="button" class="blog-btn nb-ebar__publish" :aria-label="draftCount ? `发布，${draftCount} 页没发布` : '发布'" @click="openPublish">
          <Upload :size="16" aria-hidden="true" />
          <span class="nb-ebar__publish-text">发布</span>
          <span v-if="draftCount" class="nb-ebar__count" aria-hidden="true">{{ draftCount }}</span>
        </button>
      </div>
    </template>
  </InkEditor>
  </Teleport>

  <Teleport to="body">
    <div v-if="listOpen" class="nb-plist-mask" @pointerdown.self="closeList()">
      <div ref="listPanel" class="nb-plist" role="dialog" aria-label="页面列表" @keydown="onListKey">
        <div class="nb-plist__head">
          <strong>{{ notebook.title }}</strong>
          <button type="button" class="ao-icon-btn" aria-label="关掉页面列表" @click="closeList()">
            <X :size="18" aria-hidden="true" />
          </button>
        </div>
        <ol class="nb-plist__list">
          <li v-for="p in pages" :key="p.id">
            <button
              type="button"
              class="nb-plist__item"
              :class="{ 'is-current': p.id === pageId }"
              :aria-current="p.id === pageId ? 'true' : undefined"
              @click="pick(p.id)"
            >
              <span class="nb-plist__thumb" :style="{ aspectRatio: `${p.width} / ${p.height}` }">
                <img v-if="thumbOf(p)" :src="thumbOf(p)" alt="" loading="lazy" />
              </span>
              <span class="nb-plist__label">第 {{ p.n }} 页</span>
              <span v-if="p.draft" class="nb-plist__badge">{{ p.page ? '改过' : '新的' }}</span>
              <span v-if="backgroundOf(p)" class="nb-plist__bg" :class="{ 'is-missing': backgroundHere.get(backgroundOf(p)) === false }">
                {{ backgroundHere.get(backgroundOf(p)) === false ? '背景不在这台设备上' : '背景在这台设备上' }}
              </span>
            </button>
          </li>
        </ol>
        <button type="button" class="ao-link-btn nb-plist__add" :disabled="adding" @click="addAfterCurrent">
          <FilePlus :size="16" aria-hidden="true" />
          <span>在第 {{ n }} 页后面加一页</span>
        </button>
      </div>
    </div>
  </Teleport>
</template>
