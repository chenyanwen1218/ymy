<script setup lang="ts">
/*
 * 「导出 PDF」弹窗：把这本的每一页（按现在的顺序，没发布的用这台设备上的草稿）连同背景图、笔迹做成一个 PDF，
 * 页签的链接也带上，在别的笔记软件里还能点着跳页。做好以后下载；iPad 上的 Safari 会弹出存储、分享的面板。
 * 导出的 PDF 只在这台设备上，不发布。背景图不在这台设备上的页，只有纸的颜色。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import FileDown from 'lucide-vue-next/dist/esm/icons/file-down.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import NbDialog from './NbDialog.vue'
import type { InkImageResolver } from '../../../ink/types'
import type { PdfPageInput } from '../../../ink/pdf/export'
import type { Notebook } from '../notebook'
import type { PageView } from '../store'
import { pdfFileName } from './importPages'
import { loadExportPdf, loadPageDoc } from './pdf'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

const props = defineProps<{ notebook: Notebook; pages: PageView[]; resolveImage: InkImageResolver }>()
const emit = defineEmits<{ close: [] }>()
const owner = useOwner()

type Phase = 'ready' | 'working' | 'done' | 'error'
const phase = ref<Phase>('ready')
const message = ref('')
const step = ref<'read' | 'draw'>('read')
const done = ref(0)
const total = ref(0)
let abort: AbortController | null = null
/** 做好的 PDF 的临时地址；没下载下来时可以再点一次 */
let url = ''
const name = computed(() => pdfFileName(props.notebook.title))

const working = computed(() => phase.value === 'working')
const percent = computed(() => {
  const part = total.value ? done.value / total.value : 0
  return Math.round(step.value === 'read' ? part * 20 : 20 + part * 80)
})
const status = computed(() =>
  step.value === 'read'
    ? `正在读第 ${Math.min(total.value, done.value + 1)} 页，共 ${total.value} 页…`
    : `正在画第 ${Math.min(total.value, done.value + 1)} 页，共 ${total.value} 页…`
)

function aborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('取消了', 'AbortError')
}

async function run() {
  if (working.value || !props.pages.length) return
  phase.value = 'working'
  abort = new AbortController()
  const signal = abort.signal
  const list = [...props.pages]
  try {
    step.value = 'read'
    done.value = 0
    total.value = list.length
    const exportPdf = await loadExportPdf(owner)
    const input: PdfPageInput[] = []
    for (const view of list) {
      aborted(signal)
      input.push({ id: view.id, doc: await loadPageDoc(owner, props.notebook.slug, view) })
      done.value++
    }
    step.value = 'draw'
    done.value = 0
    const blob = await exportPdf(input, props.resolveImage, {
      title: props.notebook.title,
      includeBackground: true,
      signal,
      onProgress: (d, t) => {
        done.value = d
        total.value = t
      }
    })
    aborted(signal)
    if (url) URL.revokeObjectURL(url)
    url = URL.createObjectURL(blob)
    download()
    message.value = `做好了「${name.value}」（${list.length} 页，${(blob.size / 1024 / 1024).toFixed(1)} MB）。没看到下载的话，点「再下载一次」。`
    phase.value = 'done'
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') {
      phase.value = 'ready'
      return
    }
    message.value = errorText(e)
    phase.value = 'error'
  } finally {
    abort = null
  }
}

/** 下载做好的 PDF：<a download> 点一下；浏览器不认 download 时（老的 iPad Safari）在新标签页里打开 */
function download() {
  if (!url) return
  const a = document.createElement('a')
  if ('download' in a) {
    a.href = url
    a.download = name.value
    a.rel = 'noopener'
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } else {
    window.open(url, '_blank', 'noopener')
  }
}

function cancel() {
  abort?.abort()
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!working.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  abort?.abort()
  // 下载、分享面板可能还在读它，过一会儿再收回
  const u = url
  if (u) setTimeout(() => URL.revokeObjectURL(u), 60_000)
})
</script>

<template>
  <NbDialog title="导出 PDF" :width="480" :busy="working" @close="emit('close')">
    <template v-if="phase === 'ready' || phase === 'error'">
      <p class="ao-text">
        把这本的 {{ pages.length }} 页按现在的顺序做成一个 PDF（「{{ name }}」）：PDF 背景、写的字都在上面，页签点一下还能跳页，可以放到别的笔记软件里用。
        还没发布的页用这台设备上的草稿。
      </p>
      <p class="ao-note ao-gap">PDF 只存在这台设备上，不会发布。背景图不在这台设备上的页，只有纸的颜色。</p>
      <p v-if="phase === 'error'" class="ao-error ao-gap" role="alert">{{ message }}</p>
    </template>

    <div v-else-if="working" class="nb-publish__progress">
      <p class="ao-status" role="status">
        <LoaderCircle class="ao-spin" :size="16" aria-hidden="true" />
        <span>{{ status }}</span>
      </p>
      <div class="ao-progress" role="progressbar" aria-label="导出进度" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
        <div class="ao-progress__bar" :style="{ width: `${Math.max(4, percent)}%` }" />
      </div>
    </div>

    <p v-else class="ao-status nb-publish__done" role="status">
      <CircleCheck :size="18" aria-hidden="true" />
      <span>{{ message }}</span>
    </p>

    <template #footer>
      <button v-if="working" type="button" class="blog-btn is-ghost ao-btn" @click="cancel">取消导出</button>
      <template v-else-if="phase === 'done'">
        <button type="button" class="blog-btn is-ghost ao-btn" @click="download">
          <FileDown :size="16" aria-hidden="true" />
          <span>再下载一次</span>
        </button>
        <button type="button" class="blog-btn ao-btn" data-autofocus @click="emit('close')">好的</button>
      </template>
      <template v-else>
        <button type="button" class="blog-btn is-ghost ao-btn" @click="emit('close')">{{ phase === 'error' ? '关闭' : '算了' }}</button>
        <button type="button" class="blog-btn ao-btn" data-autofocus :disabled="!pages.length" @click="run">
          <FileDown :size="16" aria-hidden="true" />
          <span>{{ phase === 'error' ? '再试一次' : '导出' }}</span>
        </button>
      </template>
    </template>
  </NbDialog>
</template>
