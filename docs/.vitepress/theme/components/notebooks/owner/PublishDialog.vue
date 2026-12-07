<script setup lang="ts">
/*
 * 发布弹窗：列出这本里还没发布的页，点「发布」后导出、分批提交，显示进度；发布好了马上换成新的样子，
 * 并告诉博主网站大约一分钟后更新。别的设备也发布过同一页时先问一下要不要盖掉。
 * 笔记本页面上和编辑器里的「发布」都打开它（盖在编辑器上面）。发布的时候离开页面会先问一下。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import Upload from 'lucide-vue-next/dist/esm/icons/upload.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import CircleAlert from 'lucide-vue-next/dist/esm/icons/circle-alert.js'
import NbDialog from './NbDialog.vue'
import { afterCommitHint, type Owner } from './actions'
import { listDrafts, type PageDraft } from './drafts'
import { cleanupImages, findStale, publishDrafts, type PublishProgress, type StalePage } from './publish'
import { busy } from './state'
import type { InkImageResolver } from '../../../ink/types'
import { showDate, type Notebook } from '../notebook'
import type { PageView } from '../store'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

const props = defineProps<{ notebook: Notebook; pages: PageView[]; resolveImage: InkImageResolver }>()
const emit = defineEmits<{ close: [] }>()
const owner: Owner = useOwner()

type Phase = 'loading' | 'ready' | 'checking' | 'stale' | 'working' | 'done' | 'error'
const phase = ref<Phase>('loading')
const drafts = shallowRef<PageDraft[]>([])
const stale = shallowRef<StalePage[]>([])
const progress = shallowRef<PublishProgress | null>(null)
const message = ref('')

const order = computed(() => props.pages.map((p) => p.id))
const numbers = computed(() => new Map(props.pages.map((p) => [p.id, p.n])))
const items = computed(() =>
  drafts.value
    .map((d) => ({ d, n: numbers.value.get(d.pageId) ?? 0, isNew: !props.notebook.pages.some((p) => p.id === d.pageId) }))
    .sort((a, b) => a.n - b.n)
)
const working = computed(() => phase.value === 'checking' || phase.value === 'working')

/** 本地测试分批提交：模拟仓库模式下地址带 ?nbbatch=字节数 时，每批只带这么多（模拟仓库只有 5 MB，传不了真的 8 MB） */
function testBatchBytes(): number | undefined {
  if (owner.mode.value !== 'mock') return undefined
  const n = Number(new URLSearchParams(location.search).get('nbbatch'))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

const percent = computed(() => {
  const p = progress.value
  if (!p) return 0
  const part = p.done / Math.max(1, p.total)
  return Math.round(p.phase === 'export' ? part * 40 : 40 + part * 60)
})
const status = computed(() => {
  const p = progress.value
  if (phase.value === 'checking') return '正在看看仓库里的最新版本…'
  if (!p) return ''
  if (p.phase === 'export') return `正在导出第 ${p.done} 页，共 ${p.total} 页…`
  return p.total > 1 ? `正在上传第 ${p.done} 批，共 ${p.total} 批…` : '正在上传…'
})

onMounted(async () => {
  try {
    drafts.value = await listDrafts(props.notebook.slug)
    phase.value = 'ready'
  } catch (e) {
    message.value = errorText(e)
    phase.value = 'error'
  }
})

async function check() {
  if (working.value || !drafts.value.length) return
  phase.value = 'checking'
  busy.value = true
  try {
    stale.value = await findStale(owner, props.notebook, drafts.value, numbers.value)
  } catch (e) {
    busy.value = false
    message.value = errorText(e)
    phase.value = 'error'
    return
  }
  if (stale.value.length) {
    busy.value = false
    phase.value = 'stale'
    return
  }
  await run()
}

async function run() {
  phase.value = 'working'
  busy.value = true
  progress.value = null
  const list = drafts.value
  const result = await publishDrafts(owner, props.notebook, list, order.value, props.resolveImage, (p) => (progress.value = p), {
    batchBytes: testBatchBytes()
  })
  busy.value = false
  const done = result.published.length
  if (result.error) {
    drafts.value = list.filter((d) => !result.published.includes(d.pageId))
    const msg = errorText(result.error)
    message.value = done ? `已经发布了 ${done} 页，剩下 ${drafts.value.length} 页没发上去：${msg}` : msg
    phase.value = 'error'
    return
  }
  drafts.value = []
  message.value = `发布好了 ${done} 页，已经显示在这一页上。${afterCommitHint(owner)}`
  phase.value = 'done'
  cleanupImages()
}

// 发布好了：焦点放到「好的」上，按一下回车就关掉
const doneBtn = ref<HTMLButtonElement | null>(null)
watch(phase, async (p) => {
  if (p !== 'done') return
  await nextTick()
  doneBtn.value?.focus()
})

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!working.value) return
  e.preventDefault()
  e.returnValue = ''
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
</script>

<template>
  <NbDialog title="发布" :width="480" :busy="working" @close="emit('close')">
    <template v-if="phase === 'done'">
      <p class="ao-status nb-publish__done" role="status">
        <CircleCheck :size="18" aria-hidden="true" />
        <span>{{ message }}</span>
      </p>
    </template>

    <template v-else>
      <p v-if="phase === 'loading'" class="ao-status">
        <LoaderCircle class="ao-spin" :size="16" aria-hidden="true" />
        <span>正在读这台设备上的草稿…</span>
      </p>
      <template v-else-if="items.length">
        <p class="ao-text">这台设备上有 {{ items.length }} 页还没发布：</p>
        <ul class="nb-publish__list">
          <li v-for="it in items" :key="it.d.key">
            <span class="nb-publish__n">第 {{ it.n }} 页</span>
            <span class="nb-publish__kind">{{ it.isNew ? '新的一页' : '改过' }}</span>
          </li>
        </ul>
      </template>
      <p v-else-if="phase !== 'error'" class="ao-text">这本没有要发布的页，都已经是最新的了。</p>

      <div v-if="working" class="nb-publish__progress">
        <p class="ao-status" role="status">
          <LoaderCircle class="ao-spin" :size="16" aria-hidden="true" />
          <span>{{ status }}</span>
        </p>
        <div class="ao-progress" role="progressbar" aria-label="发布进度" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
          <div class="ao-progress__bar" :style="{ width: `${Math.max(4, percent)}%` }" />
        </div>
      </div>

      <div v-if="phase === 'stale'" class="ao-error nb-publish__stale" role="alert">
        <CircleAlert :size="16" aria-hidden="true" />
        <span>
          <template v-for="(s, i) in stale" :key="s.n">{{ i ? '、' : '' }}第 {{ s.n }} 页</template>
          在别的设备上也发布过（{{ showDate(stale[0].updated) }} {{ stale[0].updated.slice(11, 16) }}），这台设备上的草稿是在那之前的版本上改的。
          继续发布会用这台设备上的版本盖掉那边的。
        </span>
      </div>

      <p v-if="phase === 'error'" class="ao-error" role="alert">{{ message }}</p>

      <p class="ao-note ao-gap">发布以后，这些页会公开在网站上，谁都能看到（网站的仓库也是公开的）。</p>
    </template>

    <template #footer>
      <template v-if="phase === 'done'">
        <button ref="doneBtn" type="button" class="blog-btn ao-btn" @click="emit('close')">好的</button>
      </template>
      <template v-else>
        <button type="button" class="blog-btn is-ghost ao-btn" :disabled="working" @click="emit('close')">
          {{ phase === 'error' ? '关闭' : '先不发布' }}
        </button>
        <button v-if="phase === 'stale'" type="button" class="blog-btn ao-btn ao-btn--danger" @click="run">
          <Upload :size="16" aria-hidden="true" />
          <span>盖掉，发布</span>
        </button>
        <button v-else type="button" class="blog-btn ao-btn" :disabled="working || phase === 'loading' || !items.length" @click="check">
          <component :is="working ? LoaderCircle : Upload" :class="{ 'ao-spin': working }" :size="16" aria-hidden="true" />
          <span>{{ working ? '正在发布…' : phase === 'error' && items.length ? '再试一次' : `发布 ${items.length || ''} 页` }}</span>
        </button>
      </template>
    </template>
  </NbDialog>
</template>
