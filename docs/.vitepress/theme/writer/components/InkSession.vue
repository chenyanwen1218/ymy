<script setup lang="ts">
/*
 * 在写作台里画一页手写（editor/ink.ts 把它挂到编辑器上，用完就卸载）。
 * - 新建：先选页面形状（横版 A4、竖版 A4、宽屏），再全屏打开手写编辑器
 * - 接着改：先读出原来那一页的 JSON（还没发布的从本机读，发布了的从仓库读）
 * 点「完成」后：空白的一页什么都不插；画了东西就导出成整页的位图（文章里显示的就是它）、JSON 和 SVG，
 * 起一个新名字，存成一张待上传的图片，JSON、SVG 和手写页里插的、还没上传的图片作为它的 companions，发布时一起提交。
 * 手写编辑器放在 body 下面盖住整个页面，不受写作台样式的影响；选形状、保存中这些提示在写作台里面显示。
 * 画着的时候按返回键（iPad 上从左边缘往右滑）：只关掉手写，不离开写作台；画了东西的话先问一句要不要丢掉。
 */
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter, type Router } from 'vitepress'
import { LoaderCircle } from 'lucide-vue-next'
import InkEditor from '../../ink/editor/InkEditor.vue'
import { createDoc, isEmptyDoc, normalizeDoc, randomInkId } from '../../ink/core/doc'
import { exportInk } from '../../ink/core/export'
import {
  INK_DRAWINGS,
  INK_IMAGES,
  PAGE_SIZES,
  inkRepoPath,
  type InkDoc,
  type InkImageResolver,
  type InkImageStore,
  type PageSizeKind
} from '../../ink/types'
import type { PendingImage } from '../types'
import { WriterError } from '../types'
import { getImage } from '../lib/drafts'
import { drawingImageId, parseDrawingSrc } from '../lib/drawings'
import { useSession } from '../composables/useSession'
import { currentPendingImages } from '../composables/usePendingImages'
import { errorText } from '../composables/utils'
import { WR_CONTEXT } from '../editor/context'
import { bindBackButton } from '../../ink/viewer/history'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{
  mode: 'new' | 'edit'
  /** 接着改的那一页在文章里写的地址，例如 /ink/drawings/k3j9x2ab.webp */
  src?: string
}>()
const emit = defineEmits<{ done: [img: PendingImage | null] }>()

const { backend } = useSession()
const ctx = inject(WR_CONTEXT, null)
/** 按返回键关掉手写时，VitePress 不用重新加载写作台（见 ink/viewer/history.ts）；测试页里没有 */
let router: Router | undefined
try {
  router = useRouter()
} catch {
  router = undefined
}

type Phase = 'shape' | 'loading' | 'draw' | 'saving' | 'failed'
const phase = ref<Phase>(props.mode === 'new' ? 'shape' : 'loading')
const doc = shallowRef<InkDoc | null>(null)
const errorMsg = ref('')
const pageKey = ref(props.src ?? 'new')
/** 手写编辑器本身：按返回键时先让它把正在输入的文字存好 */
const editorRef = ref<InstanceType<typeof InkEditor> | null>(null)
/** 接着改时原来的内容，没改就不用重新导出 */
let originalJson = ''

const SHAPES: { kind: PageSizeKind; label: string; note: string }[] = [
  { kind: 'a4-landscape', label: '横版 A4', note: '插在文章里正合适' },
  { kind: 'a4-portrait', label: '竖版 A4', note: '像笔记本的一页' },
  { kind: 'wide', label: '宽屏', note: '16:9，适合画图' }
]
function pageStyle(kind: PageSizeKind) {
  const { width, height } = PAGE_SIZES[kind]
  return width >= height ? { width: '84px', aspectRatio: `${width} / ${height}` } : { height: '84px', aspectRatio: `${width} / ${height}` }
}

function choose(kind: PageSizeKind) {
  doc.value = createDoc(kind)
  pageKey.value = `new-${randomInkId()}`
  phase.value = 'draw'
}

/* ---------- 手写页里的图片 ---------- */

/** 这次在手写页里新插的图片：网站地址 → 图片（存在内存里，画完作为手写页的 companions 存到本机） */
const added = new Map<string, Blob>()
/** 接着改的那一页原来带着的、还没上传的图片：仓库里的路径 → 图片 */
const carried = new Map<string, Blob>()
/** 已经发布的图片取过一次就记下来（导出时还要再用一次） */
const fetched = new Map<string, Promise<Blob | null>>()
/** 没取到的图片（导出的位图里会是灰框） */
const missing = new Set<string>()

/** 还没上传的图片（这次插的、原来那一页带着的、这篇文章里别的手写页带着的） */
function pendingImage(src: string): Blob | undefined {
  const repoPath = inkRepoPath(src)
  return added.get(src) ?? carried.get(repoPath) ?? currentPendingImages()?.inkImage(repoPath)
}

/** 已经发布的图片：从仓库取（raw.githubusercontent.com 允许跨域；本地测试仓库给的是 data: 地址或开发服务器上的地址） */
async function fetchPublished(src: string): Promise<Blob | null> {
  const url = backend.rawUrl(inkRepoPath(src))
  if (!url) return null
  const tries = [url]
  // 刚发布的文件 raw 地址可能还没生效（有缓存），加个参数再试一次
  if (/^https?:/i.test(url)) tries.push(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`)
  for (const u of tries) {
    try {
      const res = await fetch(u)
      if (res.ok) return await res.blob()
    } catch {}
  }
  missing.add(src)
  return null
}

const resolveImage: InkImageResolver = (src) => {
  const local = pendingImage(src)
  if (local) return Promise.resolve(local)
  let p = fetched.get(src)
  if (!p) {
    p = fetchPublished(src)
    fetched.set(src, p)
  }
  return p
}

const storeImage: InkImageStore = async (blob) => {
  const type = blob.type.toLowerCase()
  const ext = type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp'
  const src = `${INK_IMAGES}/${randomInkId()}.${ext}`
  added.set(src, blob)
  return src
}

/* ---------- 接着改：读出原来那一页 ---------- */

async function loadExisting() {
  phase.value = 'loading'
  try {
    const ref = parseDrawingSrc(props.src ?? '')
    if (!ref) throw new WriterError('invalid', '这不是手写页，没法接着改。')
    const jsonPath = inkRepoPath(`${INK_DRAWINGS}/${ref.id}.json`)
    // 还没发布的（或者这次打开以来画过的）在本机，发布了的在仓库里
    const local = currentPendingImages()?.drawing(props.src!) ?? (await getImage(drawingImageId(ref.id)).catch(() => undefined))
    const companion = local?.companions?.find((c) => c.repoPath === jsonPath)
    let text: string | null
    if (companion) text = await companion.blob.text()
    else text = (await backend.readFile(jsonPath))?.text ?? null
    if (text === null) throw new WriterError('invalid', '仓库里找不到这一页手写的原始数据（JSON），没法接着改。')
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw new WriterError('invalid', '这一页手写的原始数据（JSON）坏了，打不开。')
    }
    let parsed: InkDoc
    try {
      parsed = normalizeDoc(raw)
    } catch (e) {
      throw new WriterError('invalid', (e as Error)?.message || '这一页手写打不开。')
    }
    const imagesDir = inkRepoPath(INK_IMAGES + '/')
    for (const c of local?.companions ?? []) if (c.repoPath.startsWith(imagesDir)) carried.set(c.repoPath, c.blob)
    originalJson = JSON.stringify(parsed)
    doc.value = parsed
    phase.value = 'draw'
  } catch (err) {
    errorMsg.value = errorText(err)
    phase.value = 'failed'
  }
}

/* ---------- 画完 ---------- */

const changed = computed(() => !!doc.value && !isEmptyDoc(doc.value) && JSON.stringify(doc.value) !== originalJson)

async function onEditorClose() {
  const d = doc.value
  if (!d || isEmptyDoc(d)) {
    if (d && props.mode === 'edit') ctx?.notify('这一页是空的，原来的手写没有改。要删掉它，选中图片后点右上角的删除。', 'info')
    emit('done', null)
    return
  }
  if (props.mode === 'edit' && JSON.stringify(d) === originalJson) {
    emit('done', null)
    return
  }
  await save(d)
}

async function save(d: InkDoc) {
  phase.value = 'saving'
  errorMsg.value = ''
  try {
    const pending = currentPendingImages()
    if (!pending) throw new WriterError('invalid', '这里不能插入手写。')
    const out = await exportInk(d, { resolveImage, title: '手写' })
    const id = randomInkId()
    const base = `${INK_DRAWINGS}/${id}`
    const src = `${base}.${out.preview.ext}`
    const companions: { repoPath: string; blob: Blob }[] = [
      { repoPath: inkRepoPath(`${base}.json`), blob: new Blob([out.json], { type: 'application/json' }) },
      { repoPath: inkRepoPath(`${base}.svg`), blob: new Blob([out.svg], { type: 'image/svg+xml' }) }
    ]
    // 手写页里插的图片不会出现在文章里，还没上传的跟着这一页一起上传
    for (const s of new Set(d.items.flatMap((it) => (it.type === 'image' ? [it.src] : [])))) {
      const blob = pendingImage(s)
      if (blob) companions.push({ repoPath: inkRepoPath(s), blob })
    }
    const img: PendingImage = { id: drawingImageId(id), blob: out.preview.blob, repoPath: inkRepoPath(src), src, createdAt: Date.now(), companions }
    await pending.addDrawing(img)
    const lost = [...missing].filter((s) => d.items.some((it) => it.type === 'image' && it.src === s)).length
    if (lost) ctx?.notify(`有 ${lost} 张图片没取到，写作台里的预览图上它们是灰框；发布后网站上显示的手写不受影响。`, 'info')
    emit('done', img)
  } catch (err) {
    errorMsg.value = errorText(err) || '没保存成功，再试一次。'
    phase.value = 'failed'
  }
}

/** 弹窗的叉、Esc：画了东西就回去接着画，没有就结束 */
function closeFailed() {
  if (doc.value) phase.value = 'draw'
  else emit('done', null)
}

/* ---------- 返回键 ---------- */

let unbindBack: ((goBack?: boolean) => void) | null = null
function bindBack() {
  unbindBack = bindBackButton(() => {
    unbindBack = null
    onBack()
  }, router)
}
/**
 * 手写编辑器打开时：在浏览历史里加一条（按返回键只关掉手写）；
 * 正文编辑器的焦点拿掉（选形状的弹窗关掉时会把焦点还给正文，不拿掉的话按键会打进后面的正文里）
 */
watch(
  () => phase.value === 'draw',
  (drawing) => {
    if (drawing) {
      if (!unbindBack) bindBack()
      const active = document.activeElement as HTMLElement | null
      if (active && active !== document.body && !active.closest('.ink-editor')) active.blur()
    } else if (unbindBack) {
      unbindBack()
      unbindBack = null
    }
  },
  { flush: 'post' }
)

/** 按了返回键：没画东西（或者没改）就直接关掉；画了的先问一句 */
function onBack() {
  if (phase.value !== 'draw') return
  // 正在输入的文字框先存进这一页，不然只打了字、没画别的时，会当成没改直接关掉，字就丢了
  editorRef.value?.flush()
  if (!changed.value || window.confirm(props.mode === 'edit' ? '不保存这次的修改，直接关掉手写吗？' : '不要这一页手写了吗？画的内容不会保存。')) {
    emit('done', null)
    return
  }
  // 留下来接着画：再加一条历史，下次按返回还是先到这里
  bindBack()
}

/** 画着的时候关掉或刷新页面：提醒一下（手写编辑器打开期间画的还没存到本机） */
function onBeforeUnload(e: BeforeUnloadEvent) {
  if ((phase.value === 'draw' || phase.value === 'saving' || phase.value === 'failed') && changed.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  if (props.mode === 'edit') void loadExisting()
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  unbindBack?.()
  unbindBack = null
})
</script>

<template>
  <div class="wr-ink-session">
    <BaseDialog v-if="phase === 'shape'" title="插入手写" :width="520" @close="emit('done', null)">
      <p class="wr-ink-shapes__hint">选一种页面，用 Apple Pencil、手指或鼠标在上面写。</p>
      <div class="wr-ink-shapes" role="group" aria-label="页面形状">
        <button
          v-for="s in SHAPES"
          :key="s.kind"
          type="button"
          class="wr-ink-shape"
          :data-autofocus="s.kind === 'a4-landscape' ? '' : undefined"
          @click="choose(s.kind)"
        >
          <span class="wr-ink-shape__frame" aria-hidden="true">
            <span class="wr-ink-shape__page" :style="pageStyle(s.kind)" />
          </span>
          <span class="wr-ink-shape__label">{{ s.label }}</span>
          <span class="wr-ink-shape__note">{{ s.note }}</span>
        </button>
      </div>
    </BaseDialog>

    <div v-else-if="phase === 'loading' || phase === 'saving'" class="wr-ink-busy" role="status" aria-live="polite">
      <div class="wr-ink-busy__card">
        <LoaderCircle class="wr-ink-busy__spin" :size="22" aria-hidden="true" />
        <span>{{ phase === 'loading' ? '正在打开手写…' : '正在保存手写…' }}</span>
      </div>
    </div>

    <BaseDialog v-else-if="phase === 'failed'" :title="doc ? '手写没保存成功' : '手写打不开'" @close="closeFailed">
      <p class="wr-ink-error" role="alert">{{ errorMsg }}</p>
      <template #footer>
        <template v-if="doc">
          <button type="button" class="wr-btn wr-btn--secondary" @click="emit('done', null)">
            {{ mode === 'edit' ? '不改了' : '不要这一页了' }}
          </button>
          <button type="button" class="wr-btn wr-btn--secondary" @click="save(doc)">再试一次</button>
          <button type="button" class="wr-btn wr-btn--primary" data-autofocus @click="phase = 'draw'">回去接着画</button>
        </template>
        <button v-else type="button" class="wr-btn wr-btn--primary" data-autofocus @click="emit('done', null)">知道了</button>
      </template>
    </BaseDialog>

    <Teleport to="body">
      <InkEditor
        v-if="phase === 'draw' && doc"
        ref="editorRef"
        v-model="doc"
        :page-key="pageKey"
        :resolve-image="resolveImage"
        :store-image="storeImage"
        title="手写"
        @close="onEditorClose"
      />
    </Teleport>
  </div>
</template>
