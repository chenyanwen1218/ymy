<script setup lang="ts">
/*
 * 一本笔记本页面上的博主工具：「加一页」「导入 PDF」「导出 PDF」「改信息」「删除笔记本」，没发布的页的提示条（继续写、发布、全部放弃），
 * 以及发布弹窗和全屏的手写编辑器（点某一页的「写这一页」时打开）。
 * 草稿存在这台设备的浏览器里，打开页面时读出来，没发布的页在下面的列表里显示草稿的样子。
 */
import { computed, defineAsyncComponent, onMounted, reactive, ref, watch } from 'vue'
import FilePlus from 'lucide-vue-next/dist/esm/icons/file-plus.js'
import Settings2 from 'lucide-vue-next/dist/esm/icons/settings-2.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import PenLine from 'lucide-vue-next/dist/esm/icons/pen-line.js'
import Upload from 'lucide-vue-next/dist/esm/icons/upload.js'
import Undo2 from 'lucide-vue-next/dist/esm/icons/undo-2.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import CircleAlert from 'lucide-vue-next/dist/esm/icons/circle-alert.js'
import FileUp from 'lucide-vue-next/dist/esm/icons/file-up.js'
import FileDown from 'lucide-vue-next/dist/esm/icons/file-down.js'
import NbDialog from './NbDialog.vue'
import NotebookForm from './NotebookForm.vue'
import PublishDialog from './PublishDialog.vue'
import { installOwnerStyles } from './styles'
import { afterCommitHint, deleteNotebook, updateNotebook, type NotebookInput } from './actions'
import { clone, readLatest } from './actions'
import { addPage, backgroundOf, busy, checkBackgrounds, discardDrafts, editorRequest, loadDrafts, openEditor, publishRequest, rememberDeployed, showRepoFiles } from './state'
import { createImageResolver } from './images'
import { listDrafts, storageMode } from './drafts'
import { cleanupImages } from './publish'
import { cleanupBackgrounds } from './pdf'
import { showToast } from './toast'
import type { Notebook } from '../notebook'
import { deletedNotebooks, sessionNotebooks, type PageView } from '../store'
import { errorCode, errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

installOwnerStyles()

// 编辑器的代码不小，点「写这一页」时才下载
const EditorHost = defineAsyncComponent(() => import('./EditorHost.vue'))
const ImportPdfDialog = defineAsyncComponent(() => import('./ImportPdfDialog.vue'))
const ExportPdfDialog = defineAsyncComponent(() => import('./ExportPdfDialog.vue'))

/** built：网站构建时的这一本（它列出的页，文件网站上已经有了） */
const props = defineProps<{ notebook: Notebook; built: Notebook | null; pages: PageView[] }>()
const owner = useOwner()
const resolveImage = createImageResolver(owner)

const drafts = computed(() => props.pages.filter((p) => p.draft))
const draftNumbers = computed(() => drafts.value.map((p) => p.n).join('、'))
/** 浏览器存不了草稿（例如无痕模式）：刷新就没了 */
const memoryOnly = ref(false)
const adding = ref(false)

/**
 * 网站可能还没更新到仓库里最新的样子（刚发布完就刷新了页面，或者在另一台设备上发布过）：
 * 读一下仓库里的数据文件，按它显示；网站上还没有的页，文件从仓库里读。读不到就还按网站上的显示。
 */
async function syncFromRepo() {
  const slug = props.notebook.slug
  rememberDeployed(props.built)
  const before = sessionNotebooks.get(slug)
  try {
    const snap = await readLatest(owner, slug, null)
    // 网站上还没有的页，先把文件地址准备好再显示它们，不会先闪一下「找不到图片」
    await showRepoFiles(owner, snap.nb)
    // 读的这会儿博主已经改过（例如马上删了一页）：用改完的，不用刚读到的
    if (sessionNotebooks.get(slug) !== before || busy.value) return
    if (JSON.stringify(snap.nb) !== JSON.stringify(props.notebook)) sessionNotebooks.set(slug, clone(snap.nb))
  } catch (e) {
    // 仓库里已经没有这本了（刚删掉，网站还没更新）。本地测试的模拟仓库一开始就是空的，分不出来，不算
    // 提交到的分支不更新网站（试用的分支）时，那个分支和网站本来就可能不一样，也不算
    if (errorCode(e) === 'not_found' && owner.mode.value === 'github' && owner.target.value.deploys && sessionNotebooks.get(slug) === before) {
      deletedNotebooks.add(slug)
    }
    /* 其他情况（连不上）：按网站上的显示 */
  }
}

// 导入 PDF 的页：查一下背景图在不在这台设备上（不在的页下面有提示）
watch(
  () => props.pages.map(backgroundOf).join(','),
  () => checkBackgrounds(props.pages.map(backgroundOf)),
  { immediate: true }
)

/* ---------- 导入、导出 PDF ---------- */
const importing = ref(false)
const exporting = ref(false)

/** 导入好了：滚到导入的第一页 */
function afterImport(firstPage: string) {
  const n = props.pages.find((p) => p.id === firstPage)?.n
  const el = n ? document.getElementById(`page-${n}`) : null
  el?.scrollIntoView({ block: 'start' })
}

// 删页、调顺序以后从仓库读来的数据里可能有网站上还没有的页（别的设备刚发布的）：它们的文件也从仓库读
watch(
  () => props.notebook.pages.map((p) => `${p.id}@${p.updated}`).join(','),
  () => showRepoFiles(owner, props.notebook)
)

onMounted(async () => {
  syncFromRepo()
  try {
    await loadDrafts(props.notebook.slug, resolveImage)
  } catch (e) {
    showToast(errorText(e), true)
  }
  memoryOnly.value = (await storageMode()) === 'memory'
})

async function addAtEnd() {
  if (adding.value) return
  adding.value = true
  try {
    const last = props.pages.at(-1)?.id ?? ''
    const id = await addPage(props.notebook, last, resolveImage)
    openEditor(props.notebook.slug, id)
  } catch (e) {
    showToast(errorText(e), true)
  } finally {
    adding.value = false
  }
}

function continueWriting() {
  const first = drafts.value[0]
  if (first) openEditor(props.notebook.slug, first.id)
}

function publish() {
  publishRequest.value = props.notebook.slug
}

/* ---------- 改信息 ---------- */
const editing = ref(false)
const saving = ref(false)
const editError = ref('')
const editTried = ref(false)
const form = reactive<NotebookInput & { slug: string }>({
  title: '',
  description: '',
  slug: '',
  cover: { color: '', style: 'plain' },
  paper: { kind: 'lined', color: '' },
  size: 'a4-portrait'
})
const titleError = computed(() => (form.title.trim() ? '' : '给笔记本起个名字吧'))

function startEdit() {
  const nb = props.notebook
  Object.assign(form, {
    title: nb.title,
    description: nb.description,
    slug: nb.slug,
    cover: { ...nb.cover },
    paper: { ...nb.paper },
    size: nb.size
  })
  editError.value = ''
  editTried.value = false
  editing.value = true
}

async function saveEdit() {
  if (saving.value) return
  editTried.value = true
  editError.value = ''
  if (titleError.value) return
  saving.value = true
  busy.value = true
  try {
    await updateNotebook(owner, props.notebook, form)
    editing.value = false
    showToast(`改好了。${afterCommitHint(owner)}`)
  } catch (e) {
    editError.value = errorText(e)
  } finally {
    saving.value = false
    busy.value = false
  }
}

/* ---------- 删除整本 ---------- */
const confirmDelete = ref(false)
const deleting = ref(false)
const deleteError = ref('')

async function removeNotebook() {
  if (deleting.value) return
  deleting.value = true
  busy.value = true
  deleteError.value = ''
  try {
    const { title, slug } = props.notebook
    await deleteNotebook(owner, props.notebook)
    const mine = await listDrafts(slug)
    const backgrounds = props.pages.map(backgroundOf)
    await discardDrafts(mine.map((d) => d.key))
    cleanupImages()
    cleanupBackgrounds(owner, backgrounds)
    confirmDelete.value = false
    showToast(`笔记本「${title}」删掉了。${afterCommitHint(owner)}`)
  } catch (e) {
    deleteError.value = errorText(e)
  } finally {
    deleting.value = false
    busy.value = false
  }
}

/* ---------- 放弃所有没发布的修改 ---------- */
const confirmDiscard = ref(false)

async function discardAll() {
  try {
    const mine = await listDrafts(props.notebook.slug)
    const backgrounds = props.pages.map(backgroundOf)
    await discardDrafts(mine.map((d) => d.key))
    cleanupImages()
    cleanupBackgrounds(owner, backgrounds)
    confirmDiscard.value = false
    showToast('没发布的修改都放弃了，页面回到网站上的样子。')
  } catch (e) {
    showToast(errorText(e), true)
  }
}

const editorOpen = computed(() => editorRequest.value?.slug === props.notebook.slug)
</script>

<template>
  <div class="ao-bar nb-owner-bar">
    <button type="button" class="blog-btn ao-btn" :disabled="adding" @click="addAtEnd">
      <component :is="adding ? LoaderCircle : FilePlus" :class="{ 'ao-spin': adding }" :size="16" aria-hidden="true" />
      <span>加一页</span>
    </button>
    <button type="button" class="blog-btn is-ghost ao-btn" :disabled="busy" @click="importing = true">
      <FileUp :size="16" aria-hidden="true" />
      <span>导入 PDF</span>
    </button>
    <button type="button" class="blog-btn is-ghost ao-btn" :disabled="busy || !pages.length" @click="exporting = true">
      <FileDown :size="16" aria-hidden="true" />
      <span>导出 PDF</span>
    </button>
    <button type="button" class="blog-btn is-ghost ao-btn" :disabled="busy" @click="startEdit">
      <Settings2 :size="16" aria-hidden="true" />
      <span>改信息</span>
    </button>
    <button type="button" class="blog-btn is-ghost ao-btn ao-btn--danger" :disabled="busy" @click="(deleteError = ''), (confirmDelete = true)">
      <Trash2 :size="16" aria-hidden="true" />
      <span>删除笔记本</span>
    </button>
    <p class="ao-bar__hint">
      博主模式：只有你能看到这些按钮。写的页先自动存在这台设备上，点「发布」以后才会出现在网站上，谁都能看到。
    </p>
    <p v-if="memoryOnly" class="ao-error nb-owner-bar__warn" role="alert">
      <CircleAlert :size="15" aria-hidden="true" />
      这个浏览器存不了草稿（可能开着无痕模式），刷新页面后没发布的页会丢，写完记得马上发布。
    </p>
  </div>

  <div v-if="drafts.length" class="nb-drafts" role="region" aria-label="没发布的页">
    <p class="nb-drafts__text">
      这台设备上有 <strong>{{ drafts.length }}</strong> 页还没发布：第 {{ draftNumbers }} 页。
    </p>
    <div class="nb-drafts__actions">
      <button type="button" class="blog-btn is-ghost ao-btn" @click="continueWriting">
        <PenLine :size="16" aria-hidden="true" />
        <span>继续写</span>
      </button>
      <button type="button" class="blog-btn ao-btn" :disabled="busy" @click="publish">
        <Upload :size="16" aria-hidden="true" />
        <span>发布 {{ drafts.length }} 页</span>
      </button>
      <button type="button" class="ao-link-btn" :disabled="busy" @click="confirmDiscard = true">
        <Undo2 :size="16" aria-hidden="true" />
        <span>全部放弃</span>
      </button>
    </div>
  </div>

  <NbDialog v-if="editing" title="改笔记本的信息" :width="600" :busy="saving" @close="editing = false">
    <NotebookForm
      :form="form"
      :with-slug="false"
      :title-error="titleError"
      :tried="editTried"
      form-id="nb-edit-notebook"
      @submit="saveEdit"
    />
    <p v-if="editError" class="ao-error ao-gap" role="alert">{{ editError }}</p>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="saving" @click="editing = false">取消</button>
      <button type="submit" form="nb-edit-notebook" class="blog-btn ao-btn" :disabled="saving">
        <component :is="saving ? LoaderCircle : Check" :class="{ 'ao-spin': saving }" :size="16" aria-hidden="true" />
        <span>{{ saving ? '正在保存…' : '保存' }}</span>
      </button>
    </template>
  </NbDialog>

  <NbDialog v-if="confirmDelete" title="删除笔记本" :busy="deleting" @close="confirmDelete = false">
    <p class="ao-text">
      确定删除「{{ notebook.title }}」吗？会删掉它的数据文件和 {{ notebook.pages.length }} 页手写，网站上就看不到了（仓库的提交记录里还能找回来）。
    </p>
    <p v-if="drafts.length" class="ao-text ao-gap">这台设备上还没发布的 {{ drafts.length }} 页也会一起丢掉。</p>
    <p v-if="deleteError" class="ao-error ao-gap" role="alert">{{ deleteError }}</p>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="deleting" data-autofocus @click="confirmDelete = false">算了</button>
      <button type="button" class="blog-btn ao-btn ao-btn--danger" :disabled="deleting" @click="removeNotebook">
        <component :is="deleting ? LoaderCircle : Trash2" :class="{ 'ao-spin': deleting }" :size="16" aria-hidden="true" />
        <span>{{ deleting ? '正在删除…' : '删除笔记本' }}</span>
      </button>
    </template>
  </NbDialog>

  <NbDialog v-if="confirmDiscard" title="放弃没发布的修改" @close="confirmDiscard = false">
    <p class="ao-text">
      放弃这台设备上第 {{ draftNumbers }} 页的修改吗？改过的页回到网站上的样子，新加的页会去掉。放弃以后找不回来。
    </p>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" data-autofocus @click="confirmDiscard = false">算了</button>
      <button type="button" class="blog-btn ao-btn ao-btn--danger" @click="discardAll">
        <Undo2 :size="16" aria-hidden="true" />
        <span>全部放弃</span>
      </button>
    </template>
  </NbDialog>

  <ImportPdfDialog v-if="importing" :notebook="notebook" :pages="pages" :resolve-image="resolveImage" @imported="afterImport" @close="importing = false" />
  <ExportPdfDialog v-if="exporting" :notebook="notebook" :pages="pages" :resolve-image="resolveImage" @close="exporting = false" />

  <PublishDialog v-if="publishRequest === notebook.slug" :notebook="notebook" :pages="pages" :resolve-image="resolveImage" @close="publishRequest = null" />

  <EditorHost v-if="editorOpen" :notebook="notebook" :pages="pages" :resolve-image="resolveImage" />
</template>
