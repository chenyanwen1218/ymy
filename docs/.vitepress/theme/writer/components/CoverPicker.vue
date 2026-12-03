<script setup lang="ts">
/* 选封面：从博客的默认封面（blog.config.ts 的 defaultCovers）里选一张，或者上传一张图片 */
import { ref } from 'vue'
import { withBase } from 'vitepress'
import { Check, LoaderCircle, Upload } from 'lucide-vue-next'
import { errorText } from '../composables/utils'
import BaseDialog from './BaseDialog.vue'

const props = defineProps<{
  covers: string[]
  current?: string
  /** 处理并存好图片，返回写进文章里的地址 */
  upload: (file: File) => Promise<string>
}>()
const emit = defineEmits<{ select: [src: string]; close: [] }>()

const fileInput = ref<HTMLInputElement>()
const uploading = ref(false)
const error = ref('')

async function onFile(e: Event) {
  const el = e.target as HTMLInputElement
  const file = el.files?.[0]
  el.value = ''
  if (!file) return
  // 有的手机选出来的文件没有类型，交给 prepareImage 按扩展名判断
  if (file.type && !file.type.startsWith('image/')) {
    error.value = '请选择图片文件'
    return
  }
  uploading.value = true
  error.value = ''
  try {
    emit('select', await props.upload(file))
  } catch (err) {
    error.value = errorText(err)
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <BaseDialog title="选择封面" :width="560" :busy="uploading" @close="emit('close')">
    <h3 class="wr-cp__label">默认封面</h3>
    <div v-if="covers.length" class="wr-cp__grid">
      <button
        v-for="(c, i) in covers"
        :key="c"
        type="button"
        class="wr-cp__opt"
        :class="{ 'is-current': c === current }"
        :aria-label="`默认封面 ${i + 1}`"
        :title="`默认封面 ${i + 1}`"
        :aria-pressed="c === current"
        :disabled="uploading"
        @click="emit('select', c)"
      >
        <img :src="withBase(c)" alt="" loading="lazy" />
        <span v-if="c === current" class="wr-cp__check"><Check :size="14" aria-hidden="true" /></span>
      </button>
    </div>
    <p v-else class="wr-cp__empty">博客还没有设置默认封面（blog.config.ts 的 defaultCovers）。</p>

    <h3 class="wr-cp__label">上传图片</h3>
    <button
      type="button"
      class="wr-btn wr-btn--secondary"
      :disabled="uploading"
      data-autofocus
      @click="fileInput?.click()"
    >
      <LoaderCircle v-if="uploading" class="wr-spin" :size="16" aria-hidden="true" />
      <Upload v-else :size="16" aria-hidden="true" />
      {{ uploading ? '正在处理图片…' : '选择一张图片' }}
    </button>
    <p class="wr-cp__hint">图片先存在这个浏览器里，发布时和文章一起上传。</p>
    <p v-if="error" class="wr-cp__error" role="alert">{{ error }}</p>
    <input ref="fileInput" class="wr-cp__file" type="file" accept="image/*" tabindex="-1" aria-hidden="true" @change="onFile" />
  </BaseDialog>
</template>

