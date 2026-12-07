<script setup lang="ts">
/*
 * 每一页下面的博主工具：「写这一页」（打开全屏的手写编辑器）、往前挪、往后挪、放弃修改、删掉这一页。
 * 网站上的页挪动、删掉马上提交；还没发布的新页只在这台设备上，挪动、删掉不用提交。
 * 导入 PDF 的页标着「背景在这台设备上」；背景图不在这台设备上时（换了设备、浏览器清掉了）提示一下，可以重新导入 PDF 补上。
 */
import { computed, defineAsyncComponent, nextTick, ref } from 'vue'
import PenLine from 'lucide-vue-next/dist/esm/icons/pen-line.js'
import ArrowUp from 'lucide-vue-next/dist/esm/icons/arrow-up.js'
import ArrowDown from 'lucide-vue-next/dist/esm/icons/arrow-down.js'
import Undo2 from 'lucide-vue-next/dist/esm/icons/undo-2.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import HardDrive from 'lucide-vue-next/dist/esm/icons/hard-drive.js'
import ImageOff from 'lucide-vue-next/dist/esm/icons/image-off.js'
import NbDialog from './NbDialog.vue'
import { installOwnerStyles } from './styles'
import { afterCommitHint, deletePage, reorderPages } from './actions'
import { backgroundHere, backgroundOf, busy, discardDrafts, openEditor, reanchorDrafts } from './state'
import { cleanupBackgrounds } from './pdf'
import { createImageResolver } from './images'
import { showToast } from './toast'
import type { Notebook } from '../notebook'
import { draftKey, type PageView } from '../store'
import { errorText } from '../../../writer/composables/utils'
import { prefersReducedMotion } from '../../../composables/useUi'
import { useOwner } from '../../../composables/useOwner'

installOwnerStyles()

const ImportPdfDialog = defineAsyncComponent(() => import('./ImportPdfDialog.vue'))

const props = defineProps<{ notebook: Notebook; pages: PageView[]; view: PageView }>()
const owner = useOwner()

const index = computed(() => props.pages.findIndex((p) => p.id === props.view.id))
const isFirst = computed(() => index.value <= 0)
const isLast = computed(() => index.value >= props.pages.length - 1)
const moving = ref<'up' | 'down' | null>(null)

/* ---------- 背景图（导入的 PDF 页面） ---------- */
const background = computed(() => backgroundOf(props.view))
/** true 在这台设备上，false 不在，undefined 还没查 */
const backgroundState = computed(() => (background.value ? backgroundHere.get(background.value) : undefined))
const restoring = ref(false)
const resolveImage = createImageResolver(owner)

function write() {
  openEditor(props.notebook.slug, props.view.id)
}

async function move(delta: -1 | 1, e: MouseEvent) {
  if (busy.value) return
  const button = e.currentTarget as HTMLElement
  const ids = props.pages.map((p) => p.id)
  const i = index.value
  const j = i + delta
  if (i < 0 || j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  const published = new Set(props.notebook.pages.map((p) => p.id))
  const publishedOrder = ids.filter((id) => published.has(id))
  busy.value = true
  moving.value = delta < 0 ? 'up' : 'down'
  try {
    // 网站上的页顺序变了才提交；只是新页换了位置的话，这台设备上记一下就好
    if (publishedOrder.join() !== props.notebook.pages.map((p) => p.id).join()) {
      await reorderPages(owner, props.notebook, publishedOrder)
      showToast(`挪好了。${afterCommitHint(owner)}`)
    }
    await reanchorDrafts(props.notebook.slug, ids, published)
    await nextTick()
    // 这一页挪走了，跟着它滚过去，按钮还在手边
    button.scrollIntoView({ block: 'center', behavior: prefersReducedMotion.value ? 'auto' : 'smooth' })
    button.focus({ preventScroll: true })
  } catch (err) {
    showToast(errorText(err), true)
  } finally {
    busy.value = false
    moving.value = null
  }
}

/* ---------- 删掉、放弃修改 ---------- */
const confirm = ref<'delete' | 'discard' | null>(null)
const working = ref(false)
const error = ref('')

function ask(kind: 'delete' | 'discard') {
  error.value = ''
  confirm.value = kind
}

async function remove() {
  if (working.value) return
  working.value = true
  busy.value = true
  error.value = ''
  const { view, notebook } = props
  try {
    const order = props.pages.map((p) => p.id).filter((id) => id !== view.id)
    const published = new Set(notebook.pages.map((p) => p.id))
    if (view.page) await deletePage(owner, notebook, view.id)
    const bg = background.value
    if (view.draft) await discardDrafts([draftKey(notebook.slug, view.id)])
    published.delete(view.id)
    await reanchorDrafts(notebook.slug, order, published)
    // 背景图没有别的页再用了，就从这台设备上删掉
    if (bg) cleanupBackgrounds(owner, [bg])
    confirm.value = null
    showToast(view.page ? `第 ${view.n} 页删掉了。${afterCommitHint(owner)}` : '这一页删掉了。')
  } catch (e) {
    error.value = errorText(e)
  } finally {
    working.value = false
    busy.value = false
  }
}

async function discard() {
  try {
    await discardDrafts([draftKey(props.notebook.slug, props.view.id)])
    confirm.value = null
    showToast(`第 ${props.view.n} 页回到了网站上的样子。`)
  } catch (e) {
    error.value = errorText(e)
  }
}
</script>

<template>
  <span v-if="background && backgroundState === true" class="nb-bgchip" title="这页的 PDF 背景只存在这台设备上，不会发布到网站">
    <HardDrive :size="13" aria-hidden="true" />
    <span>背景在这台设备上</span>
  </span>
  <div v-if="background && backgroundState === false" class="nb-bgmiss" role="note">
    <ImageOff :size="15" aria-hidden="true" />
    <span>这页的背景只存在导入它的设备上</span>
    <button type="button" class="ao-link-btn" :disabled="busy" @click="restoring = true">重新导入 PDF 补上背景</button>
  </div>
  <div class="nb-tools">
    <button type="button" class="blog-btn ao-btn nb-tools__write" @click="write">
      <PenLine :size="16" aria-hidden="true" />
      <span>{{ view.draft ? '接着写' : '写这一页' }}</span>
    </button>
    <button
      type="button"
      class="ao-icon-btn nb-tools__icon"
      :disabled="isFirst || busy"
      :aria-label="`把第 ${view.n} 页往前挪`"
      title="往前挪"
      @click="move(-1, $event)"
    >
      <component :is="moving === 'up' ? LoaderCircle : ArrowUp" :class="{ 'ao-spin': moving === 'up' }" :size="18" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="ao-icon-btn nb-tools__icon"
      :disabled="isLast || busy"
      :aria-label="`把第 ${view.n} 页往后挪`"
      title="往后挪"
      @click="move(1, $event)"
    >
      <component :is="moving === 'down' ? LoaderCircle : ArrowDown" :class="{ 'ao-spin': moving === 'down' }" :size="18" aria-hidden="true" />
    </button>
    <button
      v-if="view.draft && view.page"
      type="button"
      class="ao-icon-btn nb-tools__icon"
      :disabled="busy"
      :aria-label="`放弃第 ${view.n} 页没发布的修改`"
      title="放弃修改"
      @click="ask('discard')"
    >
      <Undo2 :size="18" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="ao-icon-btn nb-tools__icon nb-tools__danger"
      :disabled="busy"
      :aria-label="`删掉第 ${view.n} 页`"
      title="删掉这一页"
      @click="ask('delete')"
    >
      <Trash2 :size="18" aria-hidden="true" />
    </button>
  </div>

  <NbDialog v-if="confirm === 'delete'" :title="`删掉第 ${view.n} 页`" :busy="working" @close="confirm = null">
    <p v-if="view.page" class="ao-text">
      确定删掉第 {{ view.n }} 页吗？网站上就看不到这一页了（仓库的提交记录里还能找回来）。<template v-if="view.draft">这台设备上没发布的修改也会一起丢掉。</template>
    </p>
    <p v-else class="ao-text">这一页还没发布，只在这台设备上。删掉以后找不回来。</p>
    <p v-if="error" class="ao-error ao-gap" role="alert">{{ error }}</p>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="working" data-autofocus @click="confirm = null">算了</button>
      <button type="button" class="blog-btn ao-btn ao-btn--danger" :disabled="working" @click="remove">
        <component :is="working ? LoaderCircle : Trash2" :class="{ 'ao-spin': working }" :size="16" aria-hidden="true" />
        <span>{{ working ? '正在删除…' : '删掉这一页' }}</span>
      </button>
    </template>
  </NbDialog>

  <ImportPdfDialog v-if="restoring" restore :notebook="notebook" :pages="pages" :resolve-image="resolveImage" @close="restoring = false" />

  <NbDialog v-if="confirm === 'discard'" title="放弃修改" @close="confirm = null">
    <p class="ao-text">放弃第 {{ view.n }} 页在这台设备上没发布的修改吗？这一页会回到网站上的样子，放弃以后找不回来。</p>
    <p v-if="error" class="ao-error ao-gap" role="alert">{{ error }}</p>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" data-autofocus @click="confirm = null">算了</button>
      <button type="button" class="blog-btn ao-btn ao-btn--danger" @click="discard">
        <Undo2 :size="16" aria-hidden="true" />
        <span>放弃修改</span>
      </button>
    </template>
  </NbDialog>
</template>
