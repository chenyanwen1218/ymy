<script setup lang="ts">
/*
 * 编辑页：#/edit/<网址名>（仓库里已有的文章）和 #/new/<id>（新文章）。布局照飞书文档：
 * 顶栏（返回、保存状态、预览、发布）→ 封面 → 大标题 → 文章属性 → 正文。
 * 标题、属性、正文改动后 800ms 自动存到本机；点「发布」把文章和图片一次提交到仓库。
 * 快捷键：Ctrl+S 马上保存到本机，Ctrl+Enter 打开发布确认（确认框里再按一次就是发布）。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useData, withBase } from 'vitepress'
import {
  CircleAlert,
  FileQuestion,
  FileText,
  ImageOff,
  ImagePlus,
  RefreshCw,
  Trash2,
  TriangleAlert
} from 'lucide-vue-next'
import type { ThemeConfig } from '../../types'
import type { CommitResult, LocalDraft } from '../types'
import { emptyMeta, parsePost } from '../lib/frontmatter'
import { deleteDraft, deleteImages, getDraft, storageMode } from '../lib/drafts'
import { publishDraft } from '../lib/publish'
import { SLUG_PATTERN, postUrl, slugToPath } from '../lib/paths'
import BlockEditor from '../editor/BlockEditor.vue'
import { useSession } from '../composables/useSession'
import { backToList, hashOf, replace, type WriterRoute } from '../composables/useHashRoute'
import { useAutosave } from '../composables/useAutosave'
import { usePendingImages } from '../composables/usePendingImages'
import { invalidatePosts, knownCategories, knownTags, loadPosts, postIndex } from '../composables/usePostIndex'
import { announcePublished } from '../composables/useDeployWatch'
import { showToast } from '../composables/useToast'
import { inkEditing } from '../../composables/useUi'
import { defaultSlug, draftSnapshot, errorCode, errorText, friendlyTime, plainCopy } from '../composables/utils'
import EditorTopBar from './EditorTopBar.vue'
import type { SaveStatus } from './EditorTopBar.vue'
import EditorSkeleton from './EditorSkeleton.vue'
import PropertyPanel from './PropertyPanel.vue'
import CoverPicker from './CoverPicker.vue'
import PublishDialog from './PublishDialog.vue'
import type { PublishProblem } from './PublishDialog.vue'
import BaseDialog from './BaseDialog.vue'

/** BlockEditor 的 ready 事件给的东西 */
interface EditorApi {
  focus: () => void
  getMarkdown: () => string
}

const props = defineProps<{ route: WriterRoute }>()
/** 只看打开时的地址：新文章发布后地址会从 #/new/<id> 换成 #/edit/<网址名>，但还是这个页面 */
const opened = props.route

const { theme } = useData<ThemeConfig>()
const { backend, target } = useSession()
const images = usePendingImages(backend)

type Phase = 'loading' | 'ask' | 'ready' | 'missing' | 'error'
const phase = ref<Phase>('loading')
const loadError = ref('')
/** 读文章出错时，再试一次有没有用（网络问题有用；文章开头的信息写错了就没用） */
const loadRetryable = ref(true)
/** 再试一次可能就好的错误：网络、请求太多、GitHub 暂时出问题 */
const RETRYABLE = new Set(['network', 'rate_limited', 'unknown'])
const draft = ref<LocalDraft | null>(null)
/** 网站上的版本（新文章是刚建好时）的内容快照，用来判断有没有没发布的修改 */
const baseSnap = ref('')
const autosave = useAutosave(draft, baseSnap)

/** 打开时发现本机有这篇的稿子：等用户选「继续编辑」还是「丢弃」 */
const localFound = shallowRef<LocalDraft | null>(null)
/** 那份稿子开始编辑之后，仓库里的这篇也被改过 */
const remoteMovedOn = ref(false)
let remoteDraft: LocalDraft | null = null

let editorApi: EditorApi | null = null
const titleEl = ref<HTMLTextAreaElement>()
/** 浏览器存不了稿子（例如无痕模式下 IndexedDB 用不了），刷新就没了 */
const memoryOnly = ref(false)

const isNew = computed(() => !!draft.value?.key.startsWith('new:'))
/** 这篇文章在仓库里的路径（新文章按现在填的网址算） */
const postPath = computed(() => {
  const d = draft.value
  if (!d) return opened.name === 'edit' ? slugToPath(opened.slug) : ''
  return isNew.value ? slugToPath(d.slug) : d.key
})

// ---------- 打开文章 ----------

function freshDraft(key: string): LocalDraft {
  const now = new Date()
  const taken = new Set([
    ...(postIndex.posts ?? []).map((p) => p.slug),
    ...postIndex.drafts.filter((d) => d.key !== key).map((d) => d.slug)
  ])
  return {
    key,
    slug: defaultSlug(now, (s) => taken.has(s)),
    baseSha: null,
    post: { meta: emptyMeta(now), extra: {}, body: '' },
    imageIds: [],
    updatedAt: 0
  }
}

/** 开始编辑一份稿子。base：网站上的版本的快照；stored：本机存着的内容的快照（默认就是这份稿子） */
async function start(d: LocalDraft, base: string, stored = draftSnapshot(d)) {
  await images.load(d.imageIds)
  draft.value = plainCopy(d)
  baseSnap.value = base
  autosave.reset(stored)
  phase.value = 'ready'
  await nextTick()
  fitTitle()
  if (!d.post.meta.title) titleEl.value?.focus()
}

async function init() {
  phase.value = 'loading'
  loadError.value = ''
  try {
    if (opened.name === 'new') {
      const key = `new:${opened.id}`
      // 读不到本机的稿子（浏览器存储出问题）也能写新文章
      const saved = await getDraft(key).catch(() => undefined)
      // 新文章的本地稿子：没有「网站上的版本」，base 用空字符串，总是算有未发布的修改
      if (saved) return await start(saved, '')
      const fresh = freshDraft(key)
      return await start(fresh, draftSnapshot(fresh))
    }
    if (opened.name !== 'edit') return
    const path = slugToPath(opened.slug)
    const [file, saved] = await Promise.all([backend.readFile(path), getDraft(path).catch(() => undefined)])
    // front matter 写错时 parsePost 抛 invalid，下面的 catch 会显示原因（怎么改）
    remoteDraft = file
      ? { key: path, slug: opened.slug, baseSha: file.sha, post: parsePost(file.text), imageIds: [], updatedAt: 0 }
      : null
    if (!remoteDraft && !saved) {
      phase.value = 'missing'
      return
    }
    if (remoteDraft && saved) {
      localFound.value = saved
      remoteMovedOn.value = !!saved.baseSha && saved.baseSha !== remoteDraft.baseSha
      phase.value = 'ask'
      return
    }
    if (saved) return await start(saved, '')
    await start(remoteDraft!, draftSnapshot(remoteDraft!))
  } catch (err) {
    loadError.value = errorText(err)
    const code = errorCode(err)
    loadRetryable.value = !code || RETRYABLE.has(code)
    phase.value = 'error'
  }
}

async function continueLocal() {
  const saved = localFound.value
  if (!saved) return
  localFound.value = null
  phase.value = 'loading'
  await start(saved, remoteDraft ? draftSnapshot(remoteDraft) : '')
}

async function discardLocal() {
  const saved = localFound.value
  if (!saved || !remoteDraft) return
  localFound.value = null
  phase.value = 'loading'
  await Promise.allSettled([deleteDraft(saved.key), saved.imageIds.length ? deleteImages(saved.imageIds) : null])
  await start(remoteDraft, draftSnapshot(remoteDraft))
}

// ---------- 标题 ----------

function fitTitle() {
  const el = titleEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

function onTitleInput(e: Event) {
  const el = e.target as HTMLTextAreaElement
  const value = el.value.replace(/[\r\n]+/g, ' ')
  if (value !== el.value) el.value = value
  if (draft.value) draft.value.post.meta.title = value
  fitTitle()
}

function onTitleKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && !(e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    editorApi?.focus()
  }
}

// ---------- 正文 ----------

function onEditorReady(api: EditorApi) {
  editorApi = api
}

function onBodyInput(value: string) {
  if (draft.value) draft.value.post.body = value
}

/**
 * 保存、发布、离开之前，从编辑器拿最新的正文：编辑器每 300ms 才通过 v-model 发一次，
 * 最后打的几个字可能还没发出来。getMarkdown() 不等节流，立刻返回当前正文；
 * 编辑器没改过的块按原文写回，没动正文时拿到的就是原来的正文
 */
function syncBody() {
  const d = draft.value
  if (!d || !editorApi) return
  try {
    const md = editorApi.getMarkdown()
    if (typeof md === 'string' && md !== d.post.body) d.post.body = md
  } catch {
    // 拿不到就用 v-model 里的
  }
}

function focusBody() {
  editorApi?.focus()
}

function addImageId(id: string) {
  const d = draft.value
  if (d && !d.imageIds.includes(id)) d.imageIds.push(id)
}

/** 给编辑器：文章里写的图片地址 → 能显示的地址 */
function resolveImage(src: string) {
  return images.resolve(src, postPath.value)
}

/** 给编辑器：粘贴、拖进来的图片先存到本机，发布时一起上传。失败时编辑器自己会提示原因 */
async function uploadImage(file: File) {
  const img = await images.upload(file)
  addImageId(img.id)
  return { src: img.src }
}

// ---------- 封面 ----------

const defaultCovers = computed(() => theme.value.defaultCovers ?? [])
const coverBroken = ref(false)
const coverUrl = computed(() => {
  const c = draft.value?.post.meta.cover
  if (!c) return ''
  return defaultCovers.value.includes(c) ? withBase(c) : images.resolve(c, postPath.value)
})
watch(coverUrl, () => (coverBroken.value = false))

function setCover(src?: string) {
  const d = draft.value
  if (!d) return
  const meta = { ...d.post.meta }
  if (src) meta.cover = src
  else delete meta.cover
  d.post.meta = meta
  dialog.value = null
}

async function uploadCover(file: File) {
  const img = await images.upload(file)
  addImageId(img.id)
  return img.src
}

// ---------- 保存状态 ----------

const status = computed<SaveStatus>(() => {
  const s = autosave.state.value
  if (s === 'pending' || s === 'saving') return { kind: 'busy', text: '正在保存…', short: '保存中' }
  if (s === 'error') return { kind: 'error', text: '保存失败', short: '保存失败', title: autosave.error.value }
  if (s === 'saved' && memoryOnly.value) {
    // 只存在内存里，不能说「已保存到本机」
    return { kind: 'dirty', text: '有未发布的修改（刷新会丢）', short: '未发布', title: '这个浏览器不能保存稿子' }
  }
  if (s === 'saved') {
    return { kind: 'ok', text: '已保存到本机', short: '已保存', title: '还没有发布。点「发布」后才会提交到仓库' }
  }
  if (autosave.hasChanges.value) {
    return { kind: 'dirty', text: '有未发布的修改', short: '未发布', title: '修改保存在这个浏览器里，还没有发布' }
  }
  return { kind: 'idle', text: '', short: '' }
})

async function saveNow() {
  syncBody()
  await autosave.flush()
  if (autosave.state.value === 'error') showToast(`没有保存成功：${autosave.error.value}`, { kind: 'error' })
  else if (autosave.hasChanges.value) autosave.state.value = 'saved'
  else showToast('没有要保存的修改')
}

// ---------- 发布 ----------

const dialog = ref<null | 'publish' | 'cover'>(null)
const publishing = ref(false)
const problem = ref<PublishProblem | null>(null)

const publishLabel = computed(() => (isNew.value ? '发布' : '更新'))
const nothingToUpdate = computed(() => !isNew.value && !autosave.hasChanges.value)

/** 发布时数据层说网址不行（例如刚被别处占用），只对当时的网址有效，改了网址就不再提示 */
const slugProblem = ref<{ slug: string; message: string } | null>(null)

const slugError = computed(() => {
  const d = draft.value
  if (!d || !isNew.value) return ''
  if (!d.slug) return '请填写网址'
  if (!SLUG_PATTERN.test(d.slug)) {
    return '只能用小写英文字母、数字和短横线，子文件夹用 / 分开，例如 my-note 或 notes/my-note'
  }
  if (postIndex.posts?.some((p) => p.slug === d.slug)) return '这个网址已经有文章了，换一个'
  if (slugProblem.value?.slug === d.slug) return slugProblem.value.message
  return ''
})

const blockers = computed(() => {
  const list: string[] = []
  if (!draft.value?.post.meta.title.trim()) list.push('还没有填标题')
  if (slugError.value) list.push(`网址：${slugError.value}（在「更多属性」里改）`)
  return list
})

const imageCount = computed(() => {
  const d = draft.value
  return d ? images.referenced(d.imageIds, d.post.body, d.post.meta.cover).length : 0
})

/** 冲突时「看看网站上的版本」：提交到 main 时看网站；试用分支网站上没有，看 GitHub 上的文件 */
const remoteLink = computed(() => {
  const slug = draft.value?.slug ?? ''
  if (backend.mode === 'mock' || target.deploys) return { url: postUrl(target.siteUrl, slug), label: '看看网站上的版本' }
  const branch = target.branch.split('/').map(encodeURIComponent).join('/')
  return {
    url: `https://github.com/${target.owner}/${target.repo}/blob/${branch}/${encodeURI(postPath.value)}`,
    label: '看看仓库里现在的版本'
  }
})

function openPublish() {
  if (phase.value !== 'ready' || !draft.value || publishing.value) return
  syncBody()
  if (nothingToUpdate.value) {
    showToast('没有要更新的修改')
    return
  }
  problem.value = null
  dialog.value = 'publish'
}

/**
 * 发布失败的原因，按 WriterError 的 code 分：
 * - 已有文章 conflict：这篇被别处改过（让用户选怎么办），或者只是分支有了别的提交、这篇没变（再发布一次就行）
 * - 已有文章 not_found：这篇在别处被删掉了，可以按稿子重新发布
 * - invalid（网址被占用、没写标题等）：在对应的地方提示，重试没用
 * - network、rate_limited：可以重试
 */
async function describeFailure(
  err: unknown,
  wasNew: boolean,
  path: string,
  baseSha: string | null
): Promise<PublishProblem> {
  const code = errorCode(err)
  if (!wasNew && (code === 'conflict' || code === 'not_found')) {
    let latest: { sha: string } | null | undefined
    try {
      latest = await backend.readFile(path)
    } catch {
      // 查不到就按被别处改过处理，让用户自己选
    }
    if (latest === null) {
      return { kind: 'conflict', deleted: true, message: '这篇文章在你开始编辑之后被别处删掉了' }
    }
    if (latest && latest.sha === baseSha) {
      return { kind: 'error', retryable: true, message: '仓库刚被别处更新过（这篇文章没有变），再发布一次就好。' }
    }
    if (code === 'conflict' || latest) return { kind: 'conflict', message: '这篇文章在你开始编辑之后被别处改过' }
  }
  if (code === 'invalid' && wasNew && /网址/.test(errorText(err))) {
    // 网址被占用、不合格：在「更多属性」的网址那里提示，并且把它展开
    slugProblem.value = { slug: draft.value?.slug ?? '', message: errorText(err) }
    void loadPosts(backend, { force: true })
  }
  return { kind: 'error', retryable: !code || RETRYABLE.has(code), message: errorText(err) }
}

async function doPublish(override = false) {
  const d = draft.value
  if (!d || publishing.value || blockers.value.length) return
  const wasNew = isNew.value
  const path = postPath.value
  publishing.value = true
  problem.value = null
  try {
    syncBody()
    if (override) {
      // 用我的版本覆盖：拿仓库里最新的 sha 当作开始编辑时的版本。
      // 别处已经删掉了这篇时 baseSha 变成 null，数据层会把它当成新文章发布到同一个地址
      const latest = await backend.readFile(path)
      d.baseSha = latest?.sha ?? null
    }
    // 先存一份到本机，发布失败也不会丢
    await autosave.flush()
    // 发布的是这一刻的内容；发布过程中接着写的，发布完还算没发布的修改
    const startIds = [...d.imageIds]
    const payload = plainCopy(d)
    payload.imageIds = images.referenced(d.imageIds, d.post.body, d.post.meta.cover)
    const result = await publishDraft(backend, payload)
    await afterPublish(result, wasNew, path, payload, startIds)
  } catch (err) {
    problem.value = await describeFailure(err, wasNew, path, d.baseSha)
  } finally {
    publishing.value = false
  }
}

/**
 * 发布成功后：这篇变成仓库里已有的文章，网站上的版本就是刚发布的内容。
 * published：发布出去的那份稿子；startIds：发布开始时稿子里的图片（用到的已经上传，没用到的不要了）
 */
async function afterPublish(
  result: CommitResult,
  wasNew: boolean,
  path: string,
  published: LocalDraft,
  startIds: string[]
) {
  const d = draft.value!
  const oldKey = d.key
  // 下次更新时用来检查别处有没有改过
  let sha = published.baseSha
  try {
    const file = await backend.readFile(path)
    if (file) sha = file.sha
  } catch {
    // 读不到就先用原来的；下次更新时如果冲突，可以选「用我的版本覆盖」
  }
  await autosave.settle()
  await Promise.allSettled([deleteDraft(oldKey), startIds.length ? deleteImages(startIds) : null])
  d.key = path
  d.slug = published.slug
  d.baseSha = sha
  d.imageIds = d.imageIds.filter((id) => !startIds.includes(id))
  const snap = draftSnapshot({ ...published, key: path, baseSha: sha, imageIds: [] })
  baseSnap.value = snap
  autosave.reset(snap)
  // 发布过程中又改了的，存成这篇文章的新稿子
  if (draftSnapshot(d) !== snap) void autosave.flush()
  dialog.value = null
  problem.value = null
  if (wasNew) replace(hashOf({ name: 'edit', slug: published.slug }), { keepView: true })
  invalidatePosts()
  void loadPosts(backend, { force: true })
  announcePublished(backend, result.oid, published.slug, wasNew ? '已发布' : '已更新')
}

// ---------- 其他按钮 ----------

function goBack() {
  syncBody()
  void autosave.flush()
  backToList()
}

function openPreview() {
  if (draft.value) window.open(postUrl(target.siteUrl, draft.value.slug), '_blank', 'noopener')
}

// ---------- 快捷键、离开页面 ----------

function onKeydown(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
  const key = e.key.toLowerCase()
  // 手写编辑器开着（盖满了屏幕）：快捷键都交给它，不然发布框会在它后面打开、看不见。
  // Ctrl+S 还是拦下来，不弹出浏览器的「保存网页」
  if (inkEditing.value) {
    if (key === 's') e.preventDefault()
    return
  }
  if (key === 's') {
    // 编辑页里 Ctrl+S 总是拦下来，不弹出浏览器的「保存网页」
    e.preventDefault()
    e.stopPropagation()
    if (phase.value === 'ready' && !dialog.value) void saveNow()
  } else if (key === 'enter' && phase.value === 'ready') {
    // 在捕获阶段拦下来，编辑器就不会把它当成换行
    e.preventDefault()
    e.stopPropagation()
    if (dialog.value === 'publish') {
      if (problem.value?.kind !== 'conflict') void doPublish()
    } else if (!dialog.value) openPublish()
  }
}

/**
 * 关掉或刷新页面时提醒：有还没存到本机的改动、正在发布，
 * 或者浏览器存不了稿子（只存在内存里，关掉就没了）而还有没发布的修改
 */
function onBeforeUnload(e: BeforeUnloadEvent) {
  syncBody()
  const lost = memoryOnly.value && autosave.hasChanges.value
  if (autosave.unsaved.value || publishing.value || lost) {
    void autosave.flush()
    e.preventDefault()
    e.returnValue = ''
  }
}

function onVisibility() {
  if (document.visibilityState === 'hidden') {
    syncBody()
    void autosave.flush()
  }
}

watch(
  () => draft.value?.post.meta.title,
  (title) => {
    document.title = `${title?.trim() || (opened.name === 'new' ? '新文章' : '无标题')} - 写作台`
  },
  { immediate: true }
)

onMounted(() => {
  window.addEventListener('keydown', onKeydown, true)
  window.addEventListener('beforeunload', onBeforeUnload)
  window.addEventListener('resize', fitTitle)
  document.addEventListener('visibilitychange', onVisibility)
  // 标签、分类的提示和新文章网址的检查要用到文章列表
  void loadPosts(backend)
  void init()
  storageMode()
    .then((mode) => (memoryOnly.value = mode === 'memory'))
    .catch(() => {})
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('beforeunload', onBeforeUnload)
  window.removeEventListener('resize', fitTitle)
  document.removeEventListener('visibilitychange', onVisibility)
  syncBody()
  void autosave.flush()
  autosave.dispose()
  images.dispose()
})
</script>

<template>
  <div class="wr-editor-page">
    <EditorTopBar
      :ready="phase === 'ready'"
      :status="status"
      :publish-label="publishLabel"
      :publishing="publishing"
      :publish-disabled="nothingToUpdate"
      :publish-title="nothingToUpdate ? '没有要更新的修改' : '快捷键 Ctrl + Enter'"
      :can-preview="!isNew"
      @back="goBack"
      @preview="openPreview"
      @publish="openPublish"
    />

    <template v-if="phase === 'ready' && draft">
      <p v-if="draft.post.meta.draft" class="wr-draft-banner">
        <FileText :size="15" aria-hidden="true" />
        <span>草稿：发布后不会出现在网站上</span>
      </p>
      <p v-if="memoryOnly" class="wr-draft-banner is-warn" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span>这个浏览器不能保存稿子（可能开着无痕模式），刷新或关掉页面后，没发布的内容会丢。</span>
      </p>

      <main class="wr-doc">
        <div v-if="draft.post.meta.cover" class="wr-cover">
          <img v-if="!coverBroken" class="wr-cover__img" :src="coverUrl" alt="封面" @error="coverBroken = true" />
          <div v-else class="wr-cover__broken">
            <ImageOff :size="18" aria-hidden="true" />
            <span>封面图片加载不出来</span>
          </div>
          <div class="wr-cover__actions">
            <button type="button" class="wr-btn wr-btn--secondary wr-cover__btn" @click="dialog = 'cover'">
              <RefreshCw :size="14" aria-hidden="true" />更换封面
            </button>
            <button type="button" class="wr-btn wr-btn--secondary wr-cover__btn" @click="setCover()">
              <Trash2 :size="14" aria-hidden="true" />移除
            </button>
          </div>
        </div>

        <div class="wr-head" :class="{ 'has-cover': !!draft.post.meta.cover }">
          <div v-if="!draft.post.meta.cover" class="wr-head__tools">
            <button type="button" class="wr-add-cover" @click="dialog = 'cover'">
              <ImagePlus :size="16" aria-hidden="true" />添加封面
            </button>
          </div>
          <textarea
            ref="titleEl"
            class="wr-title"
            rows="1"
            maxlength="200"
            :value="draft.post.meta.title"
            placeholder="请输入标题"
            aria-label="标题"
            @input="onTitleInput"
            @keydown="onTitleKeydown"
          />
        </div>

        <PropertyPanel
          v-model:meta="draft.post.meta"
          v-model:slug="draft.slug"
          :is-new="isNew"
          :known-tags="knownTags"
          :known-categories="knownCategories"
          :slug-error="slugError"
        />

        <div class="wr-body" @click.self="focusBody">
          <BlockEditor
            :model-value="draft.post.body"
            :post-path="postPath"
            :resolve-image="resolveImage"
            :upload-image="uploadImage"
            placeholder="输入「/」插入内容"
            @update:model-value="onBodyInput"
            @ready="onEditorReady"
          />
        </div>
      </main>
    </template>

    <EditorSkeleton v-else-if="phase === 'loading' || phase === 'ask'" />

    <div v-else-if="phase === 'missing'" class="wr-editor-state">
      <FileQuestion class="wr-editor-state__icon" :size="32" aria-hidden="true" />
      <h1 class="wr-editor-state__title">找不到这篇文章</h1>
      <p class="wr-editor-state__msg">仓库里没有 {{ postPath }}，可能已经被删除，或者网址改过了。</p>
      <button type="button" class="wr-btn wr-btn--primary" @click="backToList">回到文章列表</button>
    </div>

    <div v-else-if="phase === 'error'" class="wr-editor-state" role="alert">
      <CircleAlert class="wr-editor-state__icon is-error" :size="32" aria-hidden="true" />
      <h1 class="wr-editor-state__title">{{ loadRetryable ? '文章没有读出来' : '这篇文章打不开' }}</h1>
      <p class="wr-editor-state__msg">{{ loadError }}</p>
      <div class="wr-editor-state__actions">
        <button v-if="loadRetryable" type="button" class="wr-btn wr-btn--primary" @click="init">重试</button>
        <button
          type="button"
          class="wr-btn"
          :class="loadRetryable ? 'wr-btn--secondary' : 'wr-btn--primary'"
          @click="backToList"
        >
          回到文章列表
        </button>
      </div>
    </div>

    <BaseDialog v-if="phase === 'ask' && localFound" title="有上次没发布的修改" :closable="false">
      <p class="wr-ask__text">
        {{ friendlyTime(localFound.updatedAt) }} 在这个浏览器里保存过这篇文章的修改，还没有发布。
      </p>
      <p v-if="remoteMovedOn" class="wr-ask__text is-warn">在那之后，仓库里的这篇文章也被改过。</p>
      <template #footer>
        <button type="button" class="wr-btn wr-btn--secondary" @click="discardLocal">丢弃，用网站上的版本</button>
        <button type="button" class="wr-btn wr-btn--primary" data-autofocus @click="continueLocal">继续编辑</button>
      </template>
    </BaseDialog>

    <CoverPicker
      v-if="dialog === 'cover' && draft"
      :covers="defaultCovers"
      :current="draft.post.meta.cover"
      :upload="uploadCover"
      @select="setCover"
      @close="dialog = null"
    />

    <PublishDialog
      v-if="dialog === 'publish' && draft"
      :title="draft.post.meta.title"
      :slug="draft.slug"
      :is-new="isNew"
      :image-count="imageCount"
      :target="target"
      :mock="backend.mode === 'mock'"
      :is-draft="draft.post.meta.draft"
      :blockers="blockers"
      :publishing="publishing"
      :problem="problem"
      :remote-url="remoteLink.url"
      :remote-label="remoteLink.label"
      @confirm="doPublish()"
      @override="doPublish(true)"
      @close="dialog = null"
    />
  </div>
</template>

