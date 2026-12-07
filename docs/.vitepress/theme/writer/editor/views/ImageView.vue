<script setup lang="ts">
/*
 * 单独一行的图片：居中显示，下面是图片说明（alt），点击说明可以改；正在上传时半透明加转圈。
 * 手写页（/ink/drawings/ 下的图片，见 ../ink.ts）右下角一直有「编辑手写」，点了全屏接着改
 */
import { computed, inject, nextTick, ref, watch } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { ImageOff, PenLine, Trash2 } from 'lucide-vue-next'
import { WR_CONTEXT } from '../context.ts'
import { canDraw, editDrawing, parseDrawingSrc } from '../ink.ts'

const props = defineProps(nodeViewProps)
const ctx = inject(WR_CONTEXT, null)

const uploading = computed(() => !!props.node.attrs.uploadId)
const isDrawing = computed(() => !uploading.value && !!parseDrawingSrc(String(props.node.attrs.src ?? '')))
const canEditDrawing = computed(() => isDrawing.value && props.editor.isEditable && canDraw())

function editInk() {
  editDrawing(props.editor, String(props.node.attrs.src ?? ''), () => props.getPos())
}
/** 编辑器刚创建时节点视图会先渲染一次（这时还拿不到 resolveImage），先不加载图片，免得请求一个打不开的地址 */
const src = computed(() => {
  const raw = String(props.node.attrs.src ?? '')
  if (uploading.value) return raw
  if (!ctx) return ''
  try {
    return ctx.resolveImage(raw)
  } catch {
    return raw
  }
})
const alt = computed(() => String(props.node.attrs.alt ?? ''))
const broken = ref(false)
watch(src, () => (broken.value = false))

const editing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

async function startEdit() {
  if (!props.editor.isEditable || uploading.value) return
  draft.value = alt.value
  editing.value = true
  await nextTick()
  inputEl.value?.focus()
  inputEl.value?.select()
}

function commit() {
  if (!editing.value) return
  editing.value = false
  const value = draft.value.replace(/\s*\n\s*/g, ' ').trim()
  if (value !== alt.value) props.updateAttributes({ alt: value })
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    commit()
    props.editor.commands.focus()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    editing.value = false
    props.editor.commands.focus()
  }
}

function remove() {
  props.deleteNode()
  props.editor.commands.focus()
}
</script>

<template>
  <NodeViewWrapper
    class="wr-image"
    :class="{ 'is-selected': selected, 'is-uploading': uploading, 'is-ink': isDrawing }"
    data-drag-handle
  >
    <div class="wr-image-frame" contenteditable="false">
      <img v-if="!broken && src" :src="src" :alt="alt" draggable="false" @error="broken = true" />
      <div v-else-if="broken" class="wr-image-broken" :title="String(node.attrs.src ?? '')">
        <ImageOff :size="28" />
        <span>图片显示不出来：{{ node.attrs.src }}</span>
      </div>
      <span v-if="uploading" class="wr-spinner" role="status" aria-label="正在上传" />
      <button
        v-if="canEditDrawing"
        type="button"
        class="wr-image-ink-edit"
        title="全屏接着画这一页"
        @mousedown.prevent.stop
        @click.stop="editInk"
      >
        <PenLine :size="16" aria-hidden="true" />
        <span>编辑手写</span>
      </button>
      <button
        v-if="selected && editor.isEditable && !uploading"
        type="button"
        class="wr-image-delete"
        title="删除图片"
        aria-label="删除图片"
        @mousedown.prevent.stop
        @click.stop="remove"
      >
        <Trash2 :size="16" />
      </button>
    </div>
    <div v-if="editing || alt || selected" class="wr-image-caption" contenteditable="false">
      <input
        v-if="editing"
        ref="inputEl"
        v-model="draft"
        class="wr-image-caption-input"
        placeholder="添加图片说明"
        aria-label="图片说明"
        @keydown="onKey"
        @blur="commit"
      />
      <button
        v-else
        type="button"
        class="wr-image-caption-text"
        :class="{ 'is-empty': !alt }"
        @mousedown.prevent.stop
        @click.stop="startEdit"
      >
        {{ alt || (uploading ? '正在上传…' : '添加图片说明') }}
      </button>
    </div>
  </NodeViewWrapper>
</template>
