<script setup lang="ts">
/* 点照片右上角「…」打开：改说明和拍摄日期、设为封面、删掉这张（删之前再问一次） */
import { computed, ref } from 'vue'
import Icon from '../../Icon.vue'
import AlbumDialog from './AlbumDialog.vue'
import { afterCommitHint, deletePhoto, setCover, updatePhoto } from './actions'
import { showToast } from './toast'
import { CAPTION_MAX, coverPhoto, type Album, type AlbumPhoto } from '../album'
import { imageUrl } from '../store'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

const props = defineProps<{ album: Album; photo: AlbumPhoto }>()
const emit = defineEmits<{ close: [] }>()
const owner = useOwner()

const caption = ref(props.photo.caption ?? '')
const date = ref(props.photo.date ?? '')
const busy = ref<'' | 'save' | 'cover' | 'delete'>('')
const confirming = ref(false)
const error = ref('')

const index = computed(() => props.album.photos.findIndex((p) => p.id === props.photo.id))
const isCover = computed(() => coverPhoto(props.album)?.id === props.photo.id)
const changed = computed(() => caption.value.trim() !== (props.photo.caption ?? '') || date.value !== (props.photo.date ?? ''))

async function run(kind: 'save' | 'cover' | 'delete', job: () => Promise<unknown>, done: string) {
  if (busy.value) return
  error.value = ''
  busy.value = kind
  try {
    await job()
    showToast(`${done}${afterCommitHint(owner)}`)
    emit('close')
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = ''
  }
}

const save = () =>
  run('save', () => updatePhoto(owner, props.album, props.photo.id, { caption: caption.value, date: date.value }), '说明改好了。')
const makeCover = () => run('cover', () => setCover(owner, props.album, props.photo.id), '封面换好了。')
const remove = () => run('delete', () => deletePhoto(owner, props.album, props.photo.id), '照片删掉了。')
</script>

<template>
  <AlbumDialog :title="`第 ${index + 1} 张照片`" :busy="!!busy" @close="emit('close')">
    <img class="ao-photo-preview" :src="imageUrl(photo.thumb)" :alt="photo.caption || ''" :width="photo.width" :height="photo.height" />
    <form id="ao-photo-form" class="ao-form" @submit.prevent="save">
      <label class="ao-field">
        <span class="ao-field__label">说明 <small>（可以不写）</small></span>
        <textarea v-model="caption" class="ao-input ao-textarea" rows="2" :maxlength="CAPTION_MAX" data-autofocus placeholder="这张照片想说点什么" />
      </label>
      <label class="ao-field">
        <span class="ao-field__label">拍摄日期 <small>（可以不写）</small></span>
        <input v-model="date" type="date" class="ao-input" />
      </label>
    </form>
    <div class="ao-actions ao-gap">
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="isCover || !!busy" @click="makeCover">
        <Icon :name="busy === 'cover' ? 'loading' : 'star'" :class="{ 'ao-spin': busy === 'cover' }" :size="16" />
        <span>{{ isCover ? '已经是封面' : '设为封面' }}</span>
      </button>
      <button v-if="!confirming" type="button" class="blog-btn is-ghost ao-btn ao-btn--danger" :disabled="!!busy" @click="confirming = true">
        <Icon name="trash" :size="16" />
        <span>删掉这张</span>
      </button>
    </div>
    <div v-if="confirming" class="ao-error ao-confirm ao-gap" role="alert">
      <p>确定删掉这张照片吗？网站上就看不到了（仓库的提交记录里还留着）。</p>
      <div class="ao-actions">
        <button type="button" class="blog-btn is-ghost ao-btn" :disabled="!!busy" data-autofocus @click="confirming = false">算了</button>
        <button type="button" class="blog-btn ao-btn ao-btn--danger" :disabled="!!busy" @click="remove">
          <Icon :name="busy === 'delete' ? 'loading' : 'trash'" :class="{ 'ao-spin': busy === 'delete' }" :size="16" />
          <span>{{ busy === 'delete' ? '正在删…' : '确定删掉' }}</span>
        </button>
      </div>
    </div>
    <p v-if="error" class="ao-error ao-gap" role="alert">{{ error }}</p>

    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="!!busy" @click="emit('close')">关闭</button>
      <button type="submit" form="ao-photo-form" class="blog-btn ao-btn" :disabled="!changed || !!busy">
        <Icon :name="busy === 'save' ? 'loading' : 'check'" :class="{ 'ao-spin': busy === 'save' }" :size="16" />
        <span>{{ busy === 'save' ? '正在保存…' : '保存说明' }}</span>
      </button>
    </template>
  </AlbumDialog>
</template>
