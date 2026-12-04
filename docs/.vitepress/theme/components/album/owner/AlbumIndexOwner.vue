<script setup lang="ts">
/*
 * 相册首页的博主工具：新建相册（名字、介绍、网址名、日期）。
 * 网址名默认是 album-年月日，可以改；建好以后网站要等重新部署（约一分钟）才有这个相册的页面，
 * 这之前卡片先显示在最前面，标着「网站更新后就能打开」。
 */
import { computed, reactive, ref, useId } from 'vue'
import Icon from '../../Icon.vue'
import AlbumDialog from './AlbumDialog.vue'
import OwnerToast from './OwnerToast.vue'
import { installOwnerStyles } from './styles'
import { afterCommitHint, createAlbum, slugProblem } from './actions'
import { showToast } from './toast'
import { DESCRIPTION_MAX, TITLE_MAX, today } from '../album'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

installOwnerStyles()

const props = defineProps<{ taken: string[] }>()
const owner = useOwner()

const open = ref(false)
const busy = ref(false)
const error = ref('')
const tried = ref(false)
const form = reactive({ title: '', description: '', slug: '', date: today() })
const ids = { slugHint: useId(), slugError: useId(), titleError: useId() }

function defaultSlug() {
  const base = `album-${today().replace(/-/g, '')}`
  let slug = base
  for (let n = 2; props.taken.includes(slug); n++) slug = `${base}-${n}`
  return slug
}

function start() {
  Object.assign(form, { title: '', description: '', slug: defaultSlug(), date: today() })
  error.value = ''
  tried.value = false
  open.value = true
}

/** 手机输入法常常自动大写、带空格：顺手改成小写，空格换成 - */
function onSlugInput(e: Event) {
  form.slug = (e.target as HTMLInputElement).value.toLowerCase().replace(/[\s_]+/g, '-')
}

const slugError = computed(() => slugProblem(form.slug.trim(), props.taken))
const titleError = computed(() => (form.title.trim() ? '' : '给相册起个名字吧'))

async function submit() {
  if (busy.value) return
  tried.value = true
  error.value = ''
  if (titleError.value || slugError.value) return
  busy.value = true
  try {
    const album = await createAlbum(owner, { ...form }, props.taken)
    open.value = false
    showToast(`相册「${album.title}」建好了。${afterCommitHint(owner, '网站大约一分钟后更新，之后就能打开它、上传照片。')}`)
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="ao-bar">
    <button type="button" class="blog-btn ao-btn" @click="start">
      <Icon name="plus" :size="16" />
      <span>新建相册</span>
    </button>
    <p class="ao-bar__hint">博主模式：只有你能看到这个按钮。相册和照片会公开在网站上。</p>
  </div>

  <AlbumDialog v-if="open" title="新建相册" :busy="busy" @close="open = false">
    <form id="ao-new-album" class="ao-form" novalidate @submit.prevent="submit">
      <label class="ao-field">
        <span class="ao-field__label">相册名字</span>
        <input
          v-model="form.title"
          class="ao-input"
          :maxlength="TITLE_MAX"
          placeholder="例如：京都的秋天"
          data-autofocus
          :aria-invalid="tried && !!titleError"
          :aria-describedby="tried && titleError ? ids.titleError : undefined"
        />
        <span v-if="tried && titleError" :id="ids.titleError" class="ao-field__error">{{ titleError }}</span>
      </label>
      <label class="ao-field">
        <span class="ao-field__label">一句话介绍 <small>（可以不写）</small></span>
        <textarea v-model="form.description" class="ao-input ao-textarea" rows="2" :maxlength="DESCRIPTION_MAX" />
      </label>
      <div class="ao-row">
        <label class="ao-field">
          <span class="ao-field__label">网址名</span>
          <input
            :value="form.slug"
            class="ao-input"
            inputmode="url"
            autocapitalize="off"
            autocomplete="off"
            spellcheck="false"
            :aria-invalid="!!slugError"
            :aria-describedby="slugError ? `${ids.slugError} ${ids.slugHint}` : ids.slugHint"
            @input="onSlugInput"
          />
          <span v-if="slugError" :id="ids.slugError" class="ao-field__error">{{ slugError }}</span>
          <span :id="ids.slugHint" class="ao-field__hint">相册的网址是 /album/{{ form.slug || '…' }}，建好以后不能改</span>
        </label>
        <label class="ao-field">
          <span class="ao-field__label">日期</span>
          <input v-model="form.date" type="date" class="ao-input" />
        </label>
      </div>
      <p v-if="error" class="ao-error" role="alert">{{ error }}</p>
    </form>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="busy" @click="open = false">取消</button>
      <button type="submit" form="ao-new-album" class="blog-btn ao-btn" :disabled="busy">
        <Icon :name="busy ? 'loading' : 'check'" :class="{ 'ao-spin': busy }" :size="16" />
        <span>{{ busy ? '正在新建…' : '新建' }}</span>
      </button>
    </template>
  </AlbumDialog>

  <OwnerToast />
</template>
