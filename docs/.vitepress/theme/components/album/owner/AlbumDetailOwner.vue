<script setup lang="ts">
/*
 * 单个相册页面上的博主工具：「上传照片」「删除相册」两个按钮，
 * 以及点照片右上角「…」后弹出的编辑框（editing 是被点的那张，关掉时发出 close-edit）。
 */
import { ref } from 'vue'
import Icon from '../../Icon.vue'
import AlbumDialog from './AlbumDialog.vue'
import UploadDialog from './UploadDialog.vue'
import PhotoEditDialog from './PhotoEditDialog.vue'
import { installOwnerStyles } from './styles'
import { afterCommitHint, deleteAlbum } from './actions'
import { showToast } from './toast'
import type { Album, AlbumPhoto } from '../album'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

installOwnerStyles()

const props = defineProps<{ album: Album; editing: AlbumPhoto | null }>()
const emit = defineEmits<{ 'close-edit': [] }>()
const owner = useOwner()

const fileInput = ref<HTMLInputElement>()
const picked = ref<File[] | null>(null)
const confirmDelete = ref(false)
const deleting = ref(false)
const deleteError = ref('')

function pick() {
  fileInput.value?.click()
}
function onPicked(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  if (files.length) picked.value = files
}

function askDelete() {
  deleteError.value = ''
  confirmDelete.value = true
}

async function removeAlbum() {
  if (deleting.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    const title = props.album.title
    await deleteAlbum(owner, props.album)
    confirmDelete.value = false
    showToast(`相册「${title}」删掉了。${afterCommitHint(owner)}`)
  } catch (e) {
    deleteError.value = errorText(e)
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="ao-bar">
    <button type="button" class="blog-btn ao-btn" @click="pick">
      <Icon name="image-plus" :size="16" />
      <span>上传照片</span>
    </button>
    <button type="button" class="blog-btn is-ghost ao-btn ao-btn--danger" @click="askDelete">
      <Icon name="trash" :size="16" />
      <span>删除相册</span>
    </button>
    <p class="ao-bar__hint">照片会公开在网站上。上传前会先缩小、去掉拍摄地点等信息，不会传原图。点照片右上角的「…」可以改说明、设封面、删掉它。</p>
    <input ref="fileInput" type="file" accept="image/*" multiple class="sr-only" tabindex="-1" aria-hidden="true" @change="onPicked" />
  </div>

  <UploadDialog v-if="picked" :album="album" :files="picked" @close="picked = null" />
  <PhotoEditDialog v-if="editing" :key="editing.id" :album="album" :photo="editing" @close="emit('close-edit')" />

  <AlbumDialog v-if="confirmDelete" title="删除相册" :busy="deleting" @close="confirmDelete = false">
    <p class="ao-text">
      确定删除相册「{{ album.title }}」吗？会删掉它的数据文件和里面的 {{ album.photos.length }} 张照片，网站上就看不到了（仓库的提交记录里还能找回来）。
    </p>
    <p v-if="deleteError" class="ao-error ao-gap" role="alert">{{ deleteError }}</p>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="deleting" data-autofocus @click="confirmDelete = false">算了</button>
      <button type="button" class="blog-btn ao-btn ao-btn--danger" :disabled="deleting" @click="removeAlbum">
        <Icon :name="deleting ? 'loading' : 'trash'" :class="{ 'ao-spin': deleting }" :size="16" />
        <span>{{ deleting ? '正在删除…' : '删除相册' }}</span>
      </button>
    </template>
  </AlbumDialog>
</template>
