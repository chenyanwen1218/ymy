<script setup lang="ts">
/*
 * 手写笔记首页的博主工具：新建笔记本（名字、介绍、网址名、封面、纸、页面大小）。
 * 网址名默认用名字里的英文，没有英文就是 notes-年月日，可以改；建好以后网站要等重新部署（约一分钟）才有这本的页面，
 * 这之前封面先显示在最前面，标着「网站更新后就能打开」。
 * 还会读出这台设备上的草稿，封面下面标出每本有几页还没发布。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import LoaderCircle from 'lucide-vue-next/dist/esm/icons/loader-circle.js'
import NbDialog from './NbDialog.vue'
import NbToast from './NbToast.vue'
import NotebookForm from './NotebookForm.vue'
import { installOwnerStyles } from './styles'
import { afterCommitHint, createNotebook, slugProblem, type NotebookInput } from './actions'
import { loadDrafts } from './state'
import { showToast } from './toast'
import { DEFAULT_COVER, DEFAULT_NOTEBOOK_PAPER, DEFAULT_SIZE, today } from '../notebook'
import { errorText } from '../../../writer/composables/utils'
import { useOwner } from '../../../composables/useOwner'

installOwnerStyles()

const props = defineProps<{ taken: string[] }>()
const owner = useOwner()

const open = ref(false)
const busy = ref(false)
const error = ref('')
const tried = ref(false)
/** 博主自己改过网址名以后，就不再跟着名字变 */
const slugTouched = ref(false)
const form = reactive<NotebookInput & { slug: string }>(blankForm())

function blankForm(): NotebookInput & { slug: string } {
  return {
    title: '',
    description: '',
    slug: '',
    cover: { ...DEFAULT_COVER },
    paper: { ...DEFAULT_NOTEBOOK_PAPER },
    size: DEFAULT_SIZE
  }
}

/** 默认的网址名：名字里有英文、数字就用它们，没有就是 notes-年月日；被占用了在后面加 -2、-3 */
function suggestSlug(title: string) {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
  const base = ascii || `notes-${today().replace(/-/g, '')}`
  let slug = base
  for (let n = 2; props.taken.includes(slug); n++) slug = `${base}-${n}`
  return slug
}

const suggested = computed(() => suggestSlug(form.title))

function start() {
  Object.assign(form, blankForm(), { slug: suggestSlug('') })
  slugTouched.value = false
  error.value = ''
  tried.value = false
  open.value = true
}

/** 手机输入法常常自动大写、带空格：顺手改成小写，空格换成 - */
function onSlugInput(value: string) {
  slugTouched.value = true
  form.slug = value.toLowerCase().replace(/[\s_]+/g, '-')
}

// 没改过网址名时，跟着名字里的英文变
watch(suggested, (s) => {
  if (!slugTouched.value) form.slug = s
})

const slugError = computed(() => slugProblem(form.slug.trim(), props.taken))
const titleError = computed(() => (form.title.trim() ? '' : '给笔记本起个名字吧'))

async function submit() {
  if (busy.value) return
  tried.value = true
  error.value = ''
  if (titleError.value || slugError.value) return
  busy.value = true
  try {
    const nb = await createNotebook(owner, { ...form, slug: form.slug.trim() }, props.taken)
    open.value = false
    showToast(`笔记本「${nb.title}」建好了。${afterCommitHint(owner, '网站大约一分钟后更新，之后就能打开它、开始写。')}`)
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  loadDrafts().catch(() => {})
})
</script>

<template>
  <div class="ao-bar">
    <button type="button" class="blog-btn ao-btn" @click="start">
      <Plus :size="16" aria-hidden="true" />
      <span>新建笔记本</span>
    </button>
    <p class="ao-bar__hint">博主模式：只有你能看到这个按钮。写好的页点「发布」以后会公开在网站上，谁都能看到。</p>
  </div>

  <NbDialog v-if="open" title="新建笔记本" :width="600" :busy="busy" @close="open = false">
    <NotebookForm
      :form="form"
      with-slug
      :slug-error="slugError"
      :title-error="titleError"
      :tried="tried"
      form-id="nb-new-notebook"
      @slug-input="onSlugInput"
      @submit="submit"
    />
    <p v-if="error" class="ao-error ao-gap" role="alert">{{ error }}</p>
    <template #footer>
      <button type="button" class="blog-btn is-ghost ao-btn" :disabled="busy" @click="open = false">取消</button>
      <button type="submit" form="nb-new-notebook" class="blog-btn ao-btn" :disabled="busy">
        <component :is="busy ? LoaderCircle : Check" :class="{ 'ao-spin': busy }" :size="16" aria-hidden="true" />
        <span>{{ busy ? '正在新建…' : '新建' }}</span>
      </button>
    </template>
  </NbDialog>

  <NbToast />
</template>
