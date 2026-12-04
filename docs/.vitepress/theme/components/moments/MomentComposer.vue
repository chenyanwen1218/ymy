<script setup lang="ts">
/*
 * 博主发即刻的输入框（只在博主模式下才下载和显示，见 MomentsView.vue）。
 * 写几句话、最多加 9 张照片、可以写个地点，点「发布」（电脑上也可以按 Ctrl + Enter）。
 * 照片先在浏览器里缩小、重新编码（顺便去掉拍摄地点这些信息），再和文字一起提交到仓库，一次提交。
 * 还没发出去的文字和地点存在这个浏览器里，刷新页面不会丢；照片不存，刷新后要重新选。
 */
import { computed, markRaw, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useData, withBase } from 'vitepress'
import Icon from '../Icon.vue'
import { useOwner } from '../../composables/useOwner'
import { errorText } from '../../writer/composables/utils'
import type { ThemeConfig } from '../../types'
import { preparePhoto, type PreparedPhoto } from './photos'
import { publishMoment } from './publish'
import type { LocalMoment } from './types'

const emit = defineEmits<{ published: [moment: LocalMoment] }>()

const MAX_PHOTOS = 9
const DRAFT_KEY = 'blog-moments:draft'

const { theme } = useData<ThemeConfig>()
const owner = useOwner()

interface Photo {
  key: number
  file: File
  status: 'working' | 'ready'
  /** 预览用的小图地址（blob:） */
  preview?: string
  prepared?: PreparedPhoto
}

const text = ref('')
const location = ref('')
const showLocation = ref(false)
const photos = ref<Photo[]>([])
const busy = ref(false)
const error = ref('')

const textarea = ref<HTMLTextAreaElement>()
const fileInput = ref<HTMLInputElement>()
const locInput = ref<HTMLInputElement>()

const working = computed(() => photos.value.some((p) => p.status === 'working'))
const canPublish = computed(
  () => !busy.value && !working.value && (text.value.trim() !== '' || photos.value.length > 0)
)
const room = computed(() => MAX_PHOTOS - photos.value.length)

/* ---------- 输入框跟着内容变高 ---------- */
function grow() {
  const el = textarea.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}
watch(text, () => nextTick(grow))

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault()
    publish()
  }
}

/* ---------- 照片 ---------- */
let nextKey = 1
/** 一张一张处理，手机上不会一下子占太多内存 */
let queue: Promise<void> = Promise.resolve()

function pick() {
  if (busy.value || room.value <= 0) return
  fileInput.value?.click()
}

function onFiles(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  // 清空，下次选同一张照片也能触发
  input.value = ''
  if (!files.length) return
  error.value = ''
  const take = files.slice(0, Math.max(0, room.value))
  if (files.length > take.length) error.value = `一条最多 ${MAX_PHOTOS} 张照片，多出来的 ${files.length - take.length} 张没有加上。`
  const added = take.map((file) => {
    const p = reactive<Photo>({ key: nextKey++, file: markRaw(file), status: 'working' })
    photos.value.push(p)
    return p
  })
  queue = queue.then(() => processPhotos(added))
}

async function processPhotos(list: Photo[]) {
  const failed: string[] = []
  for (const p of list) {
    // 等着处理的时候被移除了
    if (!photos.value.includes(p)) continue
    try {
      const prepared = markRaw(await preparePhoto(p.file))
      if (!photos.value.includes(p)) continue
      p.prepared = prepared
      p.preview = URL.createObjectURL(prepared.thumb ?? prepared.full)
      p.status = 'ready'
    } catch (err) {
      failed.push(errorText(err))
      photos.value = photos.value.filter((x) => x !== p)
    }
  }
  if (failed.length) error.value = [...new Set(failed)].join('\n')
}

const photoList = ref<HTMLElement>()

function removePhoto(i: number) {
  const [p] = photos.value.splice(i, 1)
  if (p?.preview) URL.revokeObjectURL(p.preview)
  // 被点的按钮没了，焦点挪到下一张的小叉上（没有了就挪到加号，再没有就回到输入框）
  nextTick(() => {
    const buttons = Array.from(photoList.value?.querySelectorAll<HTMLElement>('button') ?? [])
    ;(buttons.filter((b) => b.classList.contains('composer__remove'))[Math.min(i, photos.value.length - 1)] ?? buttons.at(-1) ?? textarea.value)?.focus()
  })
}

/* ---------- 地点 ---------- */
function toggleLocation() {
  showLocation.value = !showLocation.value
  if (showLocation.value) nextTick(() => locInput.value?.focus())
}

function clearLocation() {
  location.value = ''
  showLocation.value = false
}

/* ---------- 没发出去的文字存在浏览器里 ---------- */
let saveTimer: ReturnType<typeof setTimeout> | undefined
watch([text, location], () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      if (text.value.trim() || location.value.trim()) {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ text: text.value, location: location.value }))
      } else {
        localStorage.removeItem(DRAFT_KEY)
      }
    } catch {}
  }, 400)
})

onMounted(() => {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as { text?: string; location?: string } | null
    if (saved && !text.value && !location.value) {
      text.value = String(saved.text ?? '')
      location.value = String(saved.location ?? '')
      showLocation.value = !!location.value
    }
  } catch {}
  nextTick(grow)
  window.addEventListener('beforeunload', onBeforeUnload)
})

/** 正在发布、或者选了照片还没发时关掉页面，浏览器会先问一下 */
function onBeforeUnload(e: BeforeUnloadEvent) {
  if (busy.value || photos.value.length) {
    e.preventDefault()
    e.returnValue = ''
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  clearTimeout(saveTimer)
  for (const p of photos.value) if (p.preview) URL.revokeObjectURL(p.preview)
})

/* ---------- 发布 ---------- */
async function publish() {
  if (!canPublish.value) return
  busy.value = true
  error.value = ''
  try {
    const moment = await publishMoment(owner, {
      text: text.value,
      location: showLocation.value ? location.value : '',
      photos: photos.value.map((p) => p.prepared!)
    })
    emit('published', moment)
    for (const p of photos.value) if (p.preview) URL.revokeObjectURL(p.preview)
    photos.value = []
    text.value = ''
    location.value = ''
    showLocation.value = false
    clearTimeout(saveTimer)
    try {
      localStorage.removeItem(DRAFT_KEY)
    } catch {}
  } catch (err) {
    error.value = errorText(err)
  } finally {
    busy.value = false
  }
}

const avatar = computed(() => withBase(theme.value.avatar))
</script>

<template>
  <section class="blog-card composer" aria-label="发一条即刻">
    <img class="composer__avatar" :src="avatar" alt="" width="40" height="40" />
    <div class="composer__main">
      <label class="sr-only" for="moment-text">这一刻的想法</label>
      <textarea
        id="moment-text"
        ref="textarea"
        v-model="text"
        class="composer__text"
        rows="2"
        placeholder="这一刻的想法……"
        :disabled="busy"
        @keydown="onKeydown"
      />

      <ul v-if="photos.length" ref="photoList" class="composer__photos" aria-label="要发的照片">
        <li v-for="(p, i) in photos" :key="p.key" class="composer__photo">
          <img v-if="p.preview" :src="p.preview" :alt="`第 ${i + 1} 张照片`" />
          <span v-else class="composer__wait">
            <Icon name="loading" :size="20" class="composer__spin" />
            <span class="sr-only">正在处理第 {{ i + 1 }} 张照片</span>
          </span>
          <button
            type="button"
            class="composer__remove"
            :aria-label="`移除第 ${i + 1} 张照片`"
            :disabled="busy"
            @click="removePhoto(i)"
          >
            <Icon name="close" :size="14" :stroke-width="2.5" />
          </button>
        </li>
        <li v-if="room > 0" class="composer__photo">
          <button type="button" class="composer__add" :disabled="busy" @click="pick">
            <Icon name="plus" :size="24" />
            <span class="sr-only">再加照片</span>
          </button>
        </li>
      </ul>

      <div v-if="showLocation" class="composer__loc">
        <Icon name="map-pin" :size="16" />
        <label class="sr-only" for="moment-location">地点</label>
        <input
          id="moment-location"
          ref="locInput"
          v-model="location"
          class="composer__loc-input"
          maxlength="40"
          placeholder="在哪里？例如：杭州 · 西湖"
          enterkeyhint="done"
          :disabled="busy"
          @keydown.enter.prevent="textarea?.focus()"
        />
        <button type="button" class="composer__loc-clear" aria-label="不写地点" :disabled="busy" @click="clearLocation">
          <Icon name="close" :size="16" />
        </button>
      </div>

      <p class="composer__hint">
        <Icon name="info" :size="13" />照片会公开在网上；发布前会自动压缩，并去掉拍摄地点等信息。
      </p>
      <p v-if="error" class="composer__error" role="alert">{{ error }}</p>
      <p v-if="busy" class="composer__status" role="status">正在发布，照片多的话要等一会儿……</p>

      <div class="composer__bar">
        <button type="button" class="composer__tool" :disabled="busy || room <= 0" @click="pick">
          <Icon name="image-plus" :size="20" />
          <span>照片</span>
          <span v-if="photos.length" class="composer__count">{{ photos.length }}/{{ MAX_PHOTOS }}</span>
        </button>
        <button type="button" class="composer__tool" :aria-pressed="showLocation" :disabled="busy" @click="toggleLocation">
          <Icon name="map-pin" :size="20" />
          <span>位置</span>
        </button>
        <button type="button" class="blog-btn composer__send" :disabled="!canPublish" @click="publish">
          <Icon :name="busy ? 'loading' : 'send'" :size="16" :class="{ composer__spin: busy }" />
          {{ busy ? '发布中…' : '发布' }}
        </button>
      </div>
      <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onFiles" />
    </div>
  </section>
</template>

<style scoped>
.composer {
  display: flex;
  gap: 12px;
  padding: 16px;
}
.composer__avatar {
  display: none;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
  box-shadow: 0 0 0 2px var(--blog-accent-soft);
}
.composer__main {
  flex: 1;
  min-width: 0;
}

.composer__text {
  display: block;
  width: 100%;
  min-height: 76px;
  max-height: 60vh;
  padding: 12px 14px;
  border: 1px solid var(--blog-border-strong);
  border-radius: var(--blog-radius-sm);
  background: color-mix(in srgb, var(--blog-card) 70%, transparent);
  color: var(--blog-text);
  /* 16px：iPhone 上点进输入框时不会自动放大页面 */
  font: inherit;
  font-size: 16px;
  line-height: 1.7;
  resize: none;
  overflow-y: auto;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.composer__text::placeholder,
.composer__loc-input::placeholder {
  color: var(--blog-text-3);
}
.composer__text:focus {
  outline: none;
  border-color: var(--blog-accent);
  box-shadow: 0 0 0 3px var(--blog-accent-soft);
}

/* 选好的照片：三列方格 */
.composer__photos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
  width: min(100%, 360px);
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
}
.composer__photo {
  position: relative;
  aspect-ratio: 1;
}
.composer__photo img,
.composer__wait,
.composer__add {
  width: 100%;
  height: 100%;
  border-radius: 8px;
}
.composer__photo img {
  object-fit: cover;
  max-width: none;
}
.composer__wait {
  display: grid;
  place-items: center;
  background: var(--blog-card-alt);
  color: var(--blog-accent);
}
.composer__add {
  display: grid;
  place-items: center;
  border: 1.5px dashed var(--blog-border-strong);
  color: var(--blog-text-3);
  transition: border-color 0.2s, color 0.2s, background 0.2s;
}
.composer__add:hover {
  border-color: var(--blog-accent);
  color: var(--blog-accent);
  background: var(--blog-accent-softer);
}
/* 右上角的小叉：看起来 24px，可点的范围有 44px */
.composer__remove {
  position: absolute;
  top: 4px;
  right: 4px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: rgba(31, 13, 23, 0.62);
  color: #fff;
}
.composer__remove::before {
  content: '';
  position: absolute;
  inset: -10px;
}
.composer__remove:hover {
  background: rgba(31, 13, 23, 0.82);
}

/* 地点 */
.composer__loc {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 12px;
  padding-left: 12px;
  border: 1px solid var(--blog-border-strong);
  border-radius: 999px;
  color: var(--blog-accent);
  background: color-mix(in srgb, var(--blog-card) 70%, transparent);
  transition: border-color 0.2s, box-shadow 0.2s;
}
.composer__loc:focus-within {
  border-color: var(--blog-accent);
  box-shadow: 0 0 0 3px var(--blog-accent-soft);
}
.composer__loc-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  border: 0;
  background: transparent;
  color: var(--blog-text);
  font: inherit;
  font-size: 16px;
}
.composer__loc-input:focus {
  outline: none;
}
.composer__loc-clear {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--blog-text-3);
}
.composer__loc-clear:hover {
  color: var(--blog-accent);
}

.composer__hint,
.composer__status {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin-top: 10px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--blog-text-3);
}
.composer__hint .blog-icon {
  margin-top: 0.25em;
}
.composer__status {
  color: var(--blog-accent);
}
.composer__error {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, #c0264b 9%, transparent);
  color: #b0244a;
  font-size: 13.5px;
  line-height: 1.6;
  white-space: pre-line;
}
:global(.dark) .composer__error {
  color: #ff9ab0;
}

/* 底部一排按钮 */
.composer__bar {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
}
.composer__tool {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: 999px;
  color: var(--blog-text-2);
  font-size: 14px;
  white-space: nowrap;
  transition: background 0.2s, color 0.2s;
}
.composer__tool:first-child {
  margin-left: -8px;
}
.composer__tool .blog-icon {
  color: var(--blog-accent);
}
.composer__tool:hover:not(:disabled),
.composer__tool[aria-pressed='true'] {
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
}
.composer__count {
  font-size: 12px;
  color: var(--blog-text-3);
  font-variant-numeric: tabular-nums;
}
.composer__send {
  min-height: 44px;
  min-width: 96px;
  margin-left: auto;
}
.composer button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.composer__send:disabled {
  opacity: 0.45;
}
@media (prefers-reduced-motion: no-preference) {
  .composer__spin {
    animation: composer-spin 0.9s linear infinite;
  }
}
@keyframes composer-spin {
  to {
    transform: rotate(360deg);
  }
}

/* 够宽时左边放头像，和下面的即刻对齐 */
@container moments (min-width: 560px) {
  .composer {
    padding: 20px 26px 18px;
  }
  .composer__avatar {
    display: block;
  }
}
</style>
