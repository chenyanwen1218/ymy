<script setup lang="ts">
/*
 * 上传照片的弹窗。选好照片后打开：
 * 1. 一张张在浏览器里处理（缩小、转格式、去掉拍摄地点等信息），处理好的先列出来；
 * 2. 博主看一眼、可以去掉不想放的、顺手写说明，再点「上传」；照片多时自动分几次提交；
 * 3. 传好后关掉弹窗，照片马上出现在页面上。
 * 处理和上传的时候离开页面会先问一下。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import Icon from '../../Icon.vue'
import AlbumDialog from './AlbumDialog.vue'
import { preparePhoto, type PreparedPhoto } from './images'
import { afterCommitHint, uploadPhotos, type UploadProgress } from './actions'
import { showToast } from './toast'
import type { Album } from '../album'
import { CAPTION_MAX } from '../album'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

const props = defineProps<{ album: Album; files: File[] }>()
const emit = defineEmits<{ close: [] }>()
const owner = useOwner()

interface Item {
  key: number
  photo: PreparedPhoto
  /** 缩略图的临时地址，列表里预览用 */
  preview: string
  caption: string
}

const items = reactive<Item[]>([])
const failed = reactive<{ name: string; reason: string }[]>([])
/** 一共选了几张、处理完几张 */
const total = ref(0)
const processed = ref(0)
const processing = ref(false)
const uploading = ref(false)
const progress = shallowRef<UploadProgress | null>(null)
const error = ref('')
const moreInput = ref<HTMLInputElement>()
let alive = true
let seq = 0

const busy = computed(() => uploading.value)
const working = computed(() => processing.value || uploading.value)
const totalBytes = computed(() => items.reduce((s, it) => s + it.photo.full.size + (it.photo.thumb === it.photo.full ? 0 : it.photo.thumb.size), 0))
const mb = (n: number) => (n / 1024 / 1024).toFixed(1)

const percent = computed(() => {
  if (uploading.value && progress.value) return Math.round((progress.value.done / Math.max(1, progress.value.total)) * 100)
  return Math.round((processed.value / Math.max(1, total.value)) * 100)
})

async function process(files: File[]) {
  total.value += files.length
  processing.value = true
  for (const file of files) {
    if (!alive) return
    try {
      const photo = await preparePhoto(file)
      if (!alive) return
      items.push({ key: ++seq, photo, preview: URL.createObjectURL(photo.thumb), caption: '' })
    } catch (e) {
      failed.push({ name: file.name || '照片', reason: errorText(e) })
    }
    processed.value++
  }
  processing.value = false
}

function remove(index: number) {
  const [it] = items.splice(index, 1)
  if (it) URL.revokeObjectURL(it.preview)
}

function pickMore() {
  moreInput.value?.click()
}
function onMore(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (files.length) process(files)
}

async function upload() {
  if (!items.length || working.value) return
  error.value = ''
  uploading.value = true
  const list = items.map((it) => ({ photo: it.photo, caption: it.caption }))
  const result = await uploadPhotos(owner, props.album, list, (p) => (progress.value = p))
  uploading.value = false
  // 传好的从列表里拿掉（总是前面那几张）
  items.splice(0, result.uploaded).forEach((it) => URL.revokeObjectURL(it.preview))
  if (result.error) {
    const msg = errorText(result.error)
    error.value = result.uploaded ? `已经传好 ${result.uploaded} 张，剩下 ${items.length} 张没传上去：${msg}` : msg
    return
  }
  showToast(`传好了 ${result.uploaded} 张照片，已经显示在这一页上。${afterCommitHint(owner)}`)
  emit('close')
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (!working.value) return
  e.preventDefault()
  e.returnValue = ''
}

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  process(props.files)
})
onBeforeUnmount(() => {
  alive = false
  window.removeEventListener('beforeunload', onBeforeUnload)
  items.forEach((it) => URL.revokeObjectURL(it.preview))
})
</script>

<template>
  <AlbumDialog title="上传照片" :width="540" :busy="busy" @close="emit('close')">
    <p class="ao-status" role="status">
      <Icon :name="working ? 'loading' : 'images'" :class="{ 'ao-spin': working }" :size="16" />
      <span v-if="uploading && progress">
        正在上传 {{ progress.done }} / {{ progress.total }} 张<template v-if="progress.batches > 1">（第 {{ progress.batch }} 批，共 {{ progress.batches }} 批）</template>…
      </span>
      <span v-else-if="processing">正在处理照片 {{ processed }} / {{ total }}…</span>
      <span v-else-if="items.length">准备好了 {{ items.length }} 张，共 {{ mb(totalBytes) }} MB</span>
      <span v-else>没有能上传的照片</span>
    </p>
    <div
      v-if="working"
      class="ao-progress"
      role="progressbar"
      aria-label="进度"
      :aria-valuenow="percent"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div class="ao-progress__bar" :style="{ width: `${Math.max(4, percent)}%` }" />
    </div>

    <p v-if="error" class="ao-error" role="alert">{{ error }}</p>

    <ul v-if="failed.length" class="ao-failed">
      <li v-for="(f, i) in failed" :key="i">{{ f.name }}：{{ f.reason }}</li>
    </ul>

    <ul v-if="items.length" class="ao-list" aria-label="要上传的照片">
      <li v-for="(it, i) in items" :key="it.key" class="ao-item">
        <img class="ao-item__thumb" :src="it.preview" :alt="`第 ${i + 1} 张`" />
        <div class="ao-item__body">
          <input
            v-model="it.caption"
            class="ao-input"
            :maxlength="CAPTION_MAX"
            :disabled="uploading"
            placeholder="写一句说明（可以不写）"
            :aria-label="`第 ${i + 1} 张的说明`"
          />
          <span class="ao-item__meta">
            {{ it.photo.width }}×{{ it.photo.height }} · {{ mb(it.photo.full.size) }} MB<template v-if="it.photo.date"> · {{ it.photo.date }}</template>
          </span>
        </div>
        <button
          type="button"
          class="ao-icon-btn"
          :disabled="uploading"
          :aria-label="`不传第 ${i + 1} 张`"
          title="不传这张"
          @click="remove(i)"
        >
          <Icon name="close" :size="18" />
        </button>
      </li>
    </ul>

    <p class="ao-note">照片会公开在网站上，谁都能看到。上传前已经缩小（长边 2048 像素），去掉了拍摄地点、手机型号这些信息，不会传原图。</p>
    <input ref="moreInput" type="file" accept="image/*" multiple class="sr-only" tabindex="-1" aria-hidden="true" @change="onMore" />

    <template #footer>
      <button type="button" class="ao-link-btn ao-foot-start" :disabled="working" @click="pickMore">
        <Icon name="plus" :size="16" />
        <span>再选几张</span>
      </button>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="uploading" @click="emit('close')">取消</button>
      <button type="button" class="blog-btn ao-btn" :disabled="working || !items.length" @click="upload">
        <Icon :name="uploading ? 'loading' : 'upload'" :class="{ 'ao-spin': uploading }" :size="16" />
        <span>{{ uploading ? '正在上传…' : items.length ? `上传 ${items.length} 张` : '上传' }}</span>
      </button>
    </template>
  </AlbumDialog>
</template>
