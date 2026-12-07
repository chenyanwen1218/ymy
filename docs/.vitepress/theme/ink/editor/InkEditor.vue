<script setup lang="ts">
/*
 * 手写编辑器。现在是占位版本：只能用笔或鼠标画钢笔线，没有别的工具。
 * 「手写编辑器」模块会整个换掉它，但下面的用法（props、事件、插槽）不变，笔记本和写作台按这个来接：
 *
 *   <InkEditor
 *     v-model="doc"                 // InkDoc。每改完一步（画完一笔、擦完、撤销……）发一次 update:modelValue，值是新的对象
 *     :page-key="pageId"            // 换成另一页时改它：清掉选中和撤销记录，重新把整页放进屏幕
 *     :resolve-image="resolveImage" // ImageItem.src → Blob 或能直接显示的地址
 *     :store-image="storeImage"     // 插入图片时保存它，返回 ImageItem.src
 *     title="第 3 页"               // 顶部中间显示的标题
 *     @close="..."                  // 点了左上角「完成」，或者在电脑上按 Esc：宿主关掉编辑器、保存
 *   >
 *     <template #bar-end>宿主自己的按钮（例如翻页、加一页、发布），放在顶栏最右边</template>
 *   </InkEditor>
 *
 * 编辑器铺满整个屏幕，盖在网页最上面（z-index 1000），打开期间网页本身不滚动。
 * 打开时把 inkEditing（composables/useUi.ts）设为 true，关掉时设回 false。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { InkDoc, InkImageResolver, InkImageStore, StrokeItem } from '../types'
import { drawDoc } from '../core/render'
import { loadInkImages } from '../core/export'
import { randomInkId } from '../core/doc'
import { inkEditing } from '../../composables/useUi'

const props = defineProps<{
  modelValue: InkDoc
  pageKey?: string
  resolveImage: InkImageResolver
  storeImage: InkImageStore
  title?: string
}>()
const emit = defineEmits<{
  'update:modelValue': [doc: InkDoc]
  close: []
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const wrap = ref<HTMLDivElement | null>(null)
let images = new Map<string, CanvasImageSource>()
let scale = 1
let current: StrokeItem | null = null

function fit() {
  const el = wrap.value
  const c = canvas.value
  if (!el || !c) return
  const doc = props.modelValue
  scale = Math.min((el.clientWidth - 24) / doc.width, (el.clientHeight - 24) / doc.height)
  const dpr = window.devicePixelRatio || 1
  c.style.width = `${doc.width * scale}px`
  c.style.height = `${doc.height * scale}px`
  c.width = Math.round(doc.width * scale * dpr)
  c.height = Math.round(doc.height * scale * dpr)
  redraw()
}

function redraw() {
  const c = canvas.value
  const ctx = c?.getContext('2d')
  if (!c || !ctx) return
  const dpr = window.devicePixelRatio || 1
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, c.width, c.height)
  const doc = current ? { ...props.modelValue, items: [...props.modelValue.items, current] } : props.modelValue
  drawDoc(ctx, doc, { scale: scale * dpr, images, tapeOpacity: 0.6 })
}

function toPage(e: PointerEvent): [number, number] {
  const r = canvas.value!.getBoundingClientRect()
  return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]
}

function onDown(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  canvas.value?.setPointerCapture(e.pointerId)
  const [x, y] = toPage(e)
  current = { type: 'stroke', id: randomInkId(), pen: 'fountain', color: '#2b2140', size: 4, points: [x, y, e.pressure || 0.5] }
}
function onMove(e: PointerEvent) {
  if (!current) return
  const [x, y] = toPage(e)
  current.points.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round((e.pressure || 0.5) * 100) / 100)
  redraw()
}
function onUp() {
  if (!current) return
  const doc = { ...props.modelValue, items: [...props.modelValue.items, current] }
  current = null
  emit('update:modelValue', doc)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}

watch(
  () => props.modelValue,
  () => redraw()
)
watch(
  () => props.pageKey,
  async () => {
    images = await loadInkImages(props.modelValue, props.resolveImage)
    fit()
  }
)

onMounted(async () => {
  inkEditing.value = true
  document.documentElement.style.overflow = 'hidden'
  window.addEventListener('resize', fit)
  window.addEventListener('keydown', onKey)
  images = await loadInkImages(props.modelValue, props.resolveImage)
  fit()
})
onBeforeUnmount(() => {
  inkEditing.value = false
  document.documentElement.style.overflow = ''
  window.removeEventListener('resize', fit)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div
    class="ink-editor"
    style="position: fixed; inset: 0; z-index: 1000; display: flex; flex-direction: column; background: #f1ecee; color: #2b2140"
  >
    <div style="display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 12px; background: #fff; border-bottom: 1px solid #e5dde0">
      <button type="button" style="min-height: 44px; padding: 0 14px; border-radius: 10px; background: #f6e3ea" @click="emit('close')">完成</button>
      <strong style="flex: 1; text-align: center">{{ title }}</strong>
      <slot name="bar-end" />
    </div>
    <div ref="wrap" style="flex: 1; display: grid; place-items: center; overflow: hidden; touch-action: none">
      <canvas
        ref="canvas"
        style="touch-action: none; box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12)"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="onUp"
      />
    </div>
  </div>
</template>
