<script setup lang="ts">
/*
 * 博主模式下的弹窗：许个新心愿、修改、完成心愿、改回还没做到、删除。只在博主打开弹窗时才下载。
 * 点保存时才读仓库里最新的 wishes.yml，改好马上提交（见 actions.ts）。
 * 仓库在别处改过时不提交：清单换成最新的，弹窗留着，没动过的栏也换成最新的内容，博主确认后再点一次。
 */
import { computed, reactive, ref, shallowRef, useId } from 'vue'
import Icon from '../Icon.vue'
import WishDialog from './WishDialog.vue'
import type { useOwner } from '../../composables/useOwner'
import { errorText } from '../../writer/composables/utils'
import { CATEGORIES, DATE_RE, linkKind, today, type Wish, type WishCategory } from './wishes'
import { WishConflict, saveChange, type ChangeResult, type EditorMode, type WishChange } from './actions'

const props = defineProps<{
  mode: EditorMode
  /** 要改的心愿；许新心愿时不传 */
  wish?: Wish
  /** 许新心愿时默认选的分类 */
  category?: WishCategory
  owner: ReturnType<typeof useOwner>
}>()
const emit = defineEmits<{
  close: []
  saved: [result: ChangeResult, mode: EditorMode]
  /** 仓库在别处改过，换成这份最新的清单 */
  refreshed: [list: Wish[]]
}>()

const TEXT: Record<EditorMode, { title: string; submit: string }> = {
  add: { title: '许个新心愿', submit: '许下心愿' },
  edit: { title: '修改心愿', submit: '保存修改' },
  done: { title: '完成心愿', submit: '做到啦' },
  undone: { title: '改回还没做到？', submit: '改回去' },
  remove: { title: '删除这个心愿？', submit: '删除' }
}
const text = computed(() => TEXT[props.mode])

const formId = useId()
/** 打开弹窗时看到的那个心愿；仓库在别处改过后换成最新的 */
const base = shallowRef<Wish | undefined>(props.wish)
const busy = ref(false)
const error = ref('')
/** 这个心愿在仓库里已经不在了，没什么可保存的 */
const gone = ref(false)

type Fields = { title: string; category: WishCategory; note: string; link: string; doneAt: string; doneNote: string }
function fieldsFrom(w?: Wish): Fields {
  return {
    title: w?.title ?? '',
    category: w?.category ?? props.category ?? 'do',
    note: w?.note ?? '',
    link: w?.link ?? '',
    doneAt: w?.doneAt || today(),
    doneNote: w?.doneNote ?? ''
  }
}
let start = fieldsFrom(base.value)
const form = reactive<Fields>({ ...start })

const editsText = computed(() => props.mode === 'add' || props.mode === 'edit')
const editsDone = computed(() => props.mode === 'done' || (props.mode === 'edit' && !!base.value?.done))

function check(): string {
  if (editsText.value && !form.title.trim()) return '先写下心愿吧。'
  if (editsDone.value && !DATE_RE.test(form.doneAt)) return '选一下是哪天做到的。'
  if ((props.mode === 'done' || props.mode === 'edit') && form.link.trim() && !linkKind(form.link.trim())) {
    return '链接要以 / 开头（站内的文章），或者是 http:// 、https:// 开头的网址。'
  }
  return ''
}

function changeOf(): WishChange {
  const b = base.value as Wish
  switch (props.mode) {
    case 'add':
      return { type: 'add', title: form.title, category: form.category, note: form.note }
    case 'edit':
      return {
        type: 'edit',
        base: b,
        title: form.title,
        category: form.category,
        note: form.note,
        link: form.link,
        ...(b.done ? { doneAt: form.doneAt, doneNote: form.doneNote } : {})
      }
    case 'done':
      return { type: 'done', base: b, doneAt: form.doneAt, doneNote: form.doneNote, link: form.link }
    default:
      return { type: props.mode, base: b }
  }
}

/** 仓库在别处改过：换成最新的那个心愿，博主没动过的栏一起换掉，动过的留着 */
function rebase(latest: Wish | null | undefined) {
  if (latest === undefined) return
  if (latest === null) {
    gone.value = true
    return
  }
  base.value = latest
  const fresh = fieldsFrom(latest)
  for (const k of Object.keys(fresh) as (keyof Fields)[]) {
    if (form[k] === start[k]) (form[k] as string) = fresh[k]
  }
  start = fresh
}

async function submit() {
  if (busy.value || gone.value) return
  error.value = check()
  if (error.value) return
  busy.value = true
  try {
    emit('saved', await saveChange(props.owner, changeOf()), props.mode)
  } catch (e) {
    if (e instanceof WishConflict) {
      emit('refreshed', e.list)
      rebase(e.latest)
      error.value = e.message
    } else {
      error.value = errorText(e)
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <WishDialog :title="text.title" :busy="busy" @close="emit('close')">
    <form :id="formId" class="we" novalidate @submit.prevent="submit">
      <template v-if="!editsText">
        <p class="we-target">「{{ base?.title }}」</p>
        <p v-if="mode === 'undone'" class="we-text">做到的日期和写下的话会一起清掉。</p>
        <p v-else-if="mode === 'remove'" class="we-text">删掉以后，清单里就没有它了。</p>
      </template>

      <template v-if="editsText">
        <label class="we-field">
          <span class="we-label">心愿</span>
          <input
            v-model="form.title"
            class="we-input"
            type="text"
            maxlength="60"
            autocomplete="off"
            enterkeyhint="done"
            placeholder="比如：去京都看一次樱花"
            data-autofocus
          />
        </label>
        <fieldset class="we-field">
          <legend class="we-label">分类</legend>
          <div class="we-cats">
            <label v-for="c in CATEGORIES" :key="c.key" class="we-cat">
              <input v-model="form.category" class="sr-only" type="radio" :name="`${formId}-category`" :value="c.key" />
              <span class="we-cat-box"><Icon :name="c.icon" :size="18" />{{ c.label }}</span>
            </label>
          </div>
        </fieldset>
        <label class="we-field">
          <span class="we-label">备注<small>可以不写</small></span>
          <textarea v-model="form.note" class="we-input" rows="2" maxlength="200" placeholder="为什么想做、想和谁一起……" />
        </label>
      </template>

      <template v-if="editsDone">
        <label class="we-field">
          <span class="we-label">哪天做到的</span>
          <input v-model="form.doneAt" class="we-input" type="date" :max="today()" />
        </label>
        <label class="we-field">
          <span class="we-label">想说的话<small>可以不写</small></span>
          <textarea
            v-model="form.doneNote"
            class="we-input"
            rows="2"
            maxlength="200"
            placeholder="做到之后的心情，比如：比想象中还要好！"
            :data-autofocus="mode === 'done' ? '' : undefined"
          />
        </label>
      </template>

      <label v-if="mode === 'done' || mode === 'edit'" class="we-field">
        <span class="we-label">相关链接<small>可以不写</small></span>
        <input
          v-model="form.link"
          class="we-input"
          type="text"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          placeholder="例如 /posts/文章名，或者完整网址"
        />
      </label>

      <p v-if="mode === 'add' || mode === 'edit' || mode === 'done'" class="we-public">
        <Icon name="eye" :size="14" />仓库是公开的：写下的内容谁都能看到，也会一直留在提交记录里。
      </p>

      <p v-if="error" class="we-error" role="alert"><Icon name="alert" :size="16" />{{ error }}</p>
    </form>

    <template #footer>
      <button type="button" class="blog-btn is-ghost we-btn" :disabled="busy" @click="emit('close')">
        {{ gone ? '关闭' : '取消' }}
      </button>
      <button v-if="!gone" type="submit" :form="formId" class="blog-btn we-btn" :disabled="busy">
        <Icon v-if="busy" class="we-spin" name="loading" :size="16" />{{ busy ? '保存中…' : text.submit }}
      </button>
    </template>
  </WishDialog>
</template>

<style scoped>
.we {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.we-target {
  margin: 0;
  font-family: var(--blog-font-display);
  font-size: 17px;
  line-height: 1.5;
  color: var(--blog-text);
  overflow-wrap: anywhere;
}
.we-text {
  margin: -6px 0 0;
  font-size: 14px;
  color: var(--blog-text-2);
}
.we-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.we-label {
  padding: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--blog-text-2);
}
.we-label small {
  margin-left: 6px;
  font-size: 12px;
  font-weight: 400;
  color: var(--blog-text-3);
}
legend.we-label {
  margin-bottom: 6px;
}
.we-input {
  width: 100%;
  min-height: 44px;
  padding: 9px 12px;
  border: 1px solid var(--blog-border-strong);
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
  color: var(--blog-text);
  /* 16px：手机上点进输入框时不会自动放大页面 */
  font: inherit;
  font-size: 16px;
  line-height: 1.5;
  resize: vertical;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.we-input::placeholder {
  color: var(--blog-text-3);
}
.we-input:focus {
  outline: none;
  border-color: var(--blog-accent);
  box-shadow: 0 0 0 3px var(--blog-accent-soft);
}
.we-cats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.we-cat-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 64px;
  padding: 6px 4px;
  border: 1px solid var(--blog-border-strong);
  border-radius: var(--blog-radius-sm);
  font-size: 13px;
  color: var(--blog-text-2);
  text-align: center;
  cursor: pointer;
  transition: border-color 0.2s, background-color 0.2s, color 0.2s;
}
.we-cat-box:hover {
  border-color: var(--blog-accent);
}
.we-cat input:checked + .we-cat-box {
  border-color: var(--blog-accent);
  background: var(--blog-accent-soft);
  color: var(--blog-accent);
  font-weight: 600;
}
.we-cat input:focus-visible + .we-cat-box {
  outline: 2px solid var(--blog-accent);
  outline-offset: 2px;
}
.we-public,
.we-error {
  display: flex;
  gap: 6px;
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}
.we-public {
  color: var(--blog-text-3);
}
.we-public .blog-icon,
.we-error .blog-icon {
  margin-top: 0.2em;
}
.we-error {
  padding: 8px 12px;
  border-radius: var(--blog-radius-sm);
  background: var(--blog-accent-soft);
  color: var(--blog-text);
}
.we-error .blog-icon {
  color: var(--blog-accent);
}
.we-btn {
  min-height: 44px;
}
.we-btn:disabled {
  opacity: 0.6;
  cursor: progress;
}
.we-spin {
  animation: we-spin 1s linear infinite;
}
@keyframes we-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .we-spin {
    animation: none;
  }
}
</style>
