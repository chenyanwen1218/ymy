<script setup lang="ts">
/*
 * 「导入 PDF」弹窗：选一个 PDF（iPad 上也能从「文件」App 里选），每一页变成这本最后面的一页新页，
 * PDF 页面当背景，页签（跳页的链接）留着。导入的页先是这台设备上的草稿，点「发布」以后才上网站。
 * restore 为 true 时是「重新导入 PDF 补上背景」：只把这本里缺的背景图重新存进这台设备，别的什么都不改。
 * PDF 的页面是别人画的，只存在这台设备上，不发布。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import FileUp from 'lucide-vue-next/dist/esm/icons/file-up.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import NbDialog from './NbDialog.vue'
import type { InkImageResolver } from '../../../ink/types'
import { backgroundsPersistent, hasBackground, putBackground } from '../../../ink/pdf/backgrounds'
import type { ImportedPdf } from '../../../ink/pdf/import'
import type { Notebook } from '../notebook'
import type { PageView } from '../store'
import { getDraft, putDrafts } from './drafts'
import { PDF_MAX_PAGES, backgroundSrc, pdfFileProblem, planImport } from './importPages'
import { loadImportPdf } from './pdf'
import { backgroundHere, backgroundOf, checkBackgrounds, draftSeqStart, renderPreview, showDraft } from './state'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

const props = defineProps<{ notebook: Notebook; pages: PageView[]; resolveImage: InkImageResolver; restore?: boolean }>()
const emit = defineEmits<{ close: []; imported: [firstPage: string] }>()
const owner = useOwner()

type Phase = 'pick' | 'working' | 'done' | 'error'
const phase = ref<Phase>('pick')
const message = ref('')
const fileName = ref('')
const done = ref(0)
const total = ref(0)
const step = ref<'read' | 'save'>('read')
const input = ref<HTMLInputElement | null>(null)
let abort: AbortController | null = null
let firstPage = ''
/** 浏览器存不了背景图（IndexedDB 打不开，只放在内存里） */
const notPersistent = ref(false)

const working = computed(() => phase.value === 'working')
const percent = computed(() => (total.value ? Math.round((done.value / total.value) * 100) : 0))
const status = computed(() => {
  if (step.value === 'save') return '正在存进这台设备…'
  return total.value ? `正在读第 ${Math.min(total.value, done.value + 1)} 页，共 ${total.value} 页…` : `正在打开「${fileName.value}」…`
})
const lastN = computed(() => props.pages.length)
/** 这本里背景图不在这台设备上的页（还没查过的也算上） */
const missing = computed(() => props.pages.filter((p) => backgroundOf(p) && backgroundHere.get(backgroundOf(p)) !== true))

function choose() {
  if (input.value) {
    input.value.value = ''
    input.value.click()
  }
}

async function onPick() {
  const file = input.value?.files?.[0]
  if (!file) return
  fileName.value = file.name
  const problem = pdfFileProblem(file)
  if (problem) {
    message.value = problem
    phase.value = 'error'
    return
  }
  phase.value = 'working'
  step.value = 'read'
  done.value = 0
  total.value = 0
  abort = new AbortController()
  const signal = abort.signal
  try {
    const importPdf = await loadImportPdf(owner)
    const pdf = await importPdf(file, file.name.replace(/\.pdf$/i, ''), {
      signal,
      maxPages: PDF_MAX_PAGES,
      onProgress: (d, t) => {
        done.value = d
        total.value = t
      }
    })
    if (signal.aborted) throw new DOMException('取消了', 'AbortError')
    step.value = 'save'
    message.value = props.restore ? await restoreBackgrounds(pdf) : await addPages(pdf)
    notPersistent.value = !(await backgroundsPersistent().catch(() => true))
    phase.value = 'done'
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') {
      emit('close')
      return
    }
    message.value = errorText(e)
    phase.value = 'error'
  } finally {
    abort = null
  }
}

/** 存背景图：同一张只存一次，这台设备上已经有的不再存。返回新存了几张 */
async function saveBackgrounds(list: { key: string; page: ImportedPdf['pages'][number] }[]): Promise<number> {
  let saved = 0
  for (const { key, page } of list) {
    const src = backgroundSrc(key)
    if (await hasBackground(src)) continue
    await putBackground(key, page.background, { width: page.backgroundWidth, height: page.backgroundHeight, ext: page.backgroundExt })
    saved++
  }
  return saved
}

async function addPages(pdf: ImportedPdf): Promise<string> {
  if (!pdf.pages.length) throw new Error('这个 PDF 里一页都没有。')
  const slug = props.notebook.slug
  // 存草稿以前记下来：存好以后 pages 里就有新页了
  const from = props.pages.length + 1
  const plan = planImport(slug, pdf.pages, {
    after: props.pages.at(-1)?.id ?? '',
    seqStart: draftSeqStart(slug),
    taken: props.pages.map((p) => p.id)
  })
  // 先存背景图，再存草稿：草稿出现在页面上时背景已经在了
  await saveBackgrounds(plan.backgrounds)
  await putDrafts(plan.drafts)
  for (const d of plan.drafts) showDraft(d)
  for (const d of plan.drafts) renderPreview(d, props.resolveImage)
  await checkBackgrounds(plan.backgrounds.map((b) => backgroundSrc(b.key)))
  firstPage = plan.drafts[0].pageId
  return `导入了 ${plan.drafts.length} 页，用了 ${plan.backgrounds.length} 张背景图，排在第 ${from} ~ ${from + plan.drafts.length - 1} 页。现在只在这台设备上，写好以后点「发布」。`
}

async function restoreBackgrounds(pdf: ImportedPdf): Promise<string> {
  const wanted = new Set(missing.value.map(backgroundOf))
  const byKey = new Map(pdf.pages.map((p) => [backgroundSrc(p.backgroundKey), p]))
  const match = [...wanted].filter((src) => byKey.has(src))
  if (!match.length) {
    return '这个 PDF 和这本里的背景对不上（不是导入时的那个 PDF，或者 PDF 改过、导入的设置不一样），没有补上。'
  }
  const fixed = missing.value.filter((p) => byKey.has(backgroundOf(p)))
  const saved = await saveBackgrounds(match.map((src) => ({ key: src.slice('local:'.length), page: byKey.get(src)! })))
  await checkBackgrounds([...wanted])
  const pagesFixed = fixed.length
  // 草稿的预览图重新画一下，带上背景
  for (const p of fixed) {
    if (!p.draft) continue
    const d = await getDraft(`${props.notebook.slug}/${p.id}`).catch(() => undefined)
    if (d) renderPreview(d, props.resolveImage)
  }
  const left = wanted.size - match.length
  const tail = left ? `还有 ${left} 张这个 PDF 里没有（可能来自别的 PDF）。` : ''
  return saved
    ? `补上了 ${saved} 张背景图，${pagesFixed} 页又能看到背景了。${tail}`
    : `这些背景图这台设备上本来就有，不用补。${tail}`
}

function cancel() {
  abort?.abort()
}

function finish() {
  if (firstPage) emit('imported', firstPage)
  emit('close')
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!working.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  if (props.restore) checkBackgrounds(missing.value.map(backgroundOf))
})
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  abort?.abort()
})
</script>

<template>
  <NbDialog :title="restore ? '重新导入 PDF 补上背景' : '导入 PDF'" :width="500" :busy="working" @close="emit('close')">
    <input ref="input" class="nb-pdf__input" type="file" accept="application/pdf,.pdf" tabindex="-1" aria-hidden="true" @change="onPick" />

    <template v-if="phase === 'pick'">
      <template v-if="restore">
        <p class="ao-text">
          有的页的背景图只存在导入它的那台设备上，这台设备上没有，所以只显示纸的颜色。
          选导入时用的那个 PDF，把背景图重新存进这台设备。页上写的字、页的顺序都不会变。
        </p>
      </template>
      <template v-else>
        <p class="ao-text">PDF 的每一页变成这本里的一页新页，PDF 的页面当背景，页签、目录点一下还能跳到对应的页。</p>
        <dl class="nb-pdf__where">
          <dt>放在哪</dt>
          <dd>{{ pages.length ? `这本的最后面，第 ${lastN} 页后面` : '这本的第 1 页开始' }}</dd>
          <dt>多大</dt>
          <dd>最多 {{ PDF_MAX_PAGES }} 页、60 MB</dd>
        </dl>
      </template>
      <p class="ao-note ao-gap">PDF 里的画只存在这台设备上，不会发布到网站；发布出去的是你写的字，铺在一张颜色相近的纸上。</p>
      <p class="ao-note">Safari 很久（7 天左右）不打开这个网站，可能会清掉这些背景，清掉了可以重新导入同一个 PDF 补上。</p>
    </template>

    <div v-else-if="working" class="nb-publish__progress">
      <p class="ao-status" role="status">
        <LoaderCircle class="ao-spin" :size="16" aria-hidden="true" />
        <span>{{ status }}</span>
      </p>
      <div class="ao-progress" role="progressbar" aria-label="导入进度" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
        <div class="ao-progress__bar" :style="{ width: `${Math.max(4, percent)}%` }" />
      </div>
      <p class="ao-note">页多的 PDF 要一会儿，导入的时候别关掉这个页面。</p>
    </div>

    <template v-else-if="phase === 'done'">
      <p class="ao-status nb-publish__done" role="status">
        <CircleCheck :size="18" aria-hidden="true" />
        <span>{{ message }}</span>
      </p>
      <p v-if="notPersistent" class="ao-error ao-gap" role="alert">这个浏览器存不了背景图（可能开着无痕模式），刷新页面后导入的背景会没掉。</p>
    </template>

    <p v-else class="ao-error" role="alert">{{ message }}</p>

    <template #footer>
      <template v-if="phase === 'working'">
        <button type="button" class="blog-btn is-ghost ao-btn" :disabled="step === 'save'" @click="cancel">取消导入</button>
      </template>
      <template v-else-if="phase === 'done'">
        <button type="button" class="blog-btn ao-btn" data-autofocus @click="finish">好的</button>
      </template>
      <template v-else>
        <button type="button" class="blog-btn is-ghost ao-btn" @click="emit('close')">{{ phase === 'error' ? '关闭' : '算了' }}</button>
        <button type="button" class="blog-btn ao-btn" data-autofocus @click="choose">
          <FileUp :size="16" aria-hidden="true" />
          <span>{{ phase === 'error' ? '换一个 PDF' : '选一个 PDF' }}</span>
        </button>
      </template>
    </template>
  </NbDialog>
</template>
