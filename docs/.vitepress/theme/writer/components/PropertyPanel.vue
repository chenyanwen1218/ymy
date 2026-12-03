<script setup lang="ts">
/*
 * 文章属性，像飞书文档的属性面板：一行一个属性，左边灰色的属性名带图标，右边是值，鼠标移上去整行变浅灰底。
 * 常用的（发布时间、标签、分类、简介）一直显示；置顶、草稿、评论、更新时间、网址收在「更多属性」里。
 */
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import {
  AlignLeft,
  CalendarClock,
  ChevronRight,
  FileText,
  Folder,
  History,
  Link2,
  MessageSquare,
  Pin,
  Tag,
  X
} from 'lucide-vue-next'
import type { PostMeta } from '../types'
import { formatDateTime } from '../composables/utils'
import TagInput from './TagInput.vue'
import DateTimeField from './DateTimeField.vue'
import SwitchToggle from './SwitchToggle.vue'

const meta = defineModel<PostMeta>('meta', { required: true })
const slug = defineModel<string>('slug', { required: true })
const props = defineProps<{
  isNew: boolean
  knownTags: string[]
  knownCategories: string[]
  /** 新文章的网址不合格时的提示 */
  slugError: string
}>()

const uid = useId()
const id = (name: string) => `${uid}-${name}`
const more = ref(false)
// 网址有问题（例如发布时发现被占用了）：展开「更多属性」，让提示看得见
watch(
  () => props.slugError,
  (err) => {
    if (err) more.value = true
  }
)

/** 改一个属性。可选的属性清空时去掉这个字段，不留空值 */
function set<K extends keyof PostMeta>(key: K, value: PostMeta[K] | undefined) {
  const next = { ...meta.value }
  if (value === undefined || value === '') delete next[key]
  else next[key] = value as PostMeta[K]
  meta.value = next
}

const pinned = computed(() => (meta.value.sticky ?? 0) > 0)
function setPinned(on: boolean) {
  set('sticky', on ? Math.max(1, meta.value.sticky ?? 0) || 1 : undefined)
}
function onStickyInput(e: Event) {
  const el = e.target as HTMLInputElement
  const n = Math.floor(Number(el.value))
  if (Number.isFinite(n) && n > 0) set('sticky', n)
  // 填了 0、负数或者不是数字：改回原来的
  else el.value = String(meta.value.sticky ?? 1)
}

/** 「更多属性」收起时，提示里面改过哪些 */
const moreSummary = computed(() => {
  const m = meta.value
  const list: string[] = []
  if (pinned.value) list.push('置顶')
  if (m.draft) list.push('草稿')
  if (m.comments === false) list.push('关闭评论')
  if (m.updated) list.push('有更新时间')
  return list.join(' · ')
})

// ---------- 简介：自动变高的多行输入框 ----------
const desc = ref<HTMLTextAreaElement>()
function fitDesc() {
  const el = desc.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
function onDescInput(e: Event) {
  set('description', (e.target as HTMLTextAreaElement).value)
  fitDesc()
}
onMounted(fitDesc)
watch(
  () => meta.value.description,
  () => nextTick(fitDesc)
)

/** 网址：大写字母自动变小写、空格变短横线。一个字换一个字，光标留在原处 */
function onSlugInput(e: Event) {
  const el = e.target as HTMLInputElement
  const value = el.value.toLowerCase().replace(/\s/g, '-')
  if (value !== el.value) {
    const pos = el.selectionStart
    el.value = value
    if (pos !== null) el.setSelectionRange(pos, pos)
  }
  slug.value = value
}
</script>

<template>
  <section class="wr-props" aria-label="文章属性">
    <div class="wr-prop">
      <label class="wr-prop__name" :for="id('date')">
        <CalendarClock :size="16" aria-hidden="true" /><span>发布时间</span>
      </label>
      <div class="wr-prop__value">
        <DateTimeField
          :id="id('date')"
          label="发布时间"
          :model-value="meta.date"
          @update:model-value="(v) => v && set('date', v)"
        />
      </div>
    </div>

    <div class="wr-prop is-top">
      <label class="wr-prop__name" :for="id('tags')"><Tag :size="16" aria-hidden="true" /><span>标签</span></label>
      <div class="wr-prop__value">
        <TagInput
          :input-id="id('tags')"
          label="标签"
          placeholder="添加标签，回车或逗号分开"
          :suggestions="knownTags"
          :model-value="meta.tags"
          @update:model-value="(v) => set('tags', v)"
        />
      </div>
    </div>

    <div class="wr-prop is-top">
      <label class="wr-prop__name" :for="id('cats')"><Folder :size="16" aria-hidden="true" /><span>分类</span></label>
      <div class="wr-prop__value">
        <TagInput
          :input-id="id('cats')"
          label="分类"
          placeholder="添加分类"
          :suggestions="knownCategories"
          :model-value="meta.categories"
          @update:model-value="(v) => set('categories', v)"
        />
      </div>
    </div>

    <div class="wr-prop is-top">
      <label class="wr-prop__name" :for="id('desc')"><AlignLeft :size="16" aria-hidden="true" /><span>简介</span></label>
      <div class="wr-prop__value">
        <textarea
          :id="id('desc')"
          ref="desc"
          class="wr-prop__textarea"
          rows="1"
          :value="meta.description ?? ''"
          placeholder="不写就自动截取正文开头"
          @input="onDescInput"
        />
      </div>
    </div>

    <button
      type="button"
      class="wr-props__more"
      :aria-expanded="more"
      :aria-controls="id('more')"
      @click="more = !more"
    >
      <ChevronRight class="wr-props__chevron" :class="{ 'is-open': more }" :size="16" aria-hidden="true" />
      <span>{{ more ? '收起' : '更多属性' }}</span>
      <span v-if="!more && moreSummary" class="wr-props__summary">{{ moreSummary }}</span>
    </button>

    <div v-show="more" :id="id('more')" class="wr-props__group">
      <div class="wr-prop">
        <span :id="id('sticky-label')" class="wr-prop__name"><Pin :size="16" aria-hidden="true" /><span>置顶</span></span>
        <div class="wr-prop__value">
          <SwitchToggle
            :model-value="pinned"
            :labelledby="id('sticky-label')"
            @update:model-value="setPinned"
          />
          <template v-if="pinned">
            <label class="wr-prop__hint" :for="id('sticky')">权重</label>
            <input
              :id="id('sticky')"
              class="wr-input wr-prop__number"
              type="number"
              inputmode="numeric"
              min="1"
              step="1"
              :value="meta.sticky"
              @change="onStickyInput"
            />
            <span class="wr-prop__hint">数字越大越靠前</span>
          </template>
        </div>
      </div>

      <div class="wr-prop">
        <span :id="id('draft-label')" class="wr-prop__name"><FileText :size="16" aria-hidden="true" /><span>草稿</span></span>
        <div class="wr-prop__value">
          <SwitchToggle
            :model-value="meta.draft"
            :labelledby="id('draft-label')"
            :describedby="id('draft-hint')"
            @update:model-value="(v) => set('draft', v)"
          />
          <span :id="id('draft-hint')" class="wr-prop__hint">打开后，发布了也不会出现在网站上</span>
        </div>
      </div>

      <div class="wr-prop">
        <span :id="id('comments-label')" class="wr-prop__name">
          <MessageSquare :size="16" aria-hidden="true" /><span>允许评论</span>
        </span>
        <div class="wr-prop__value">
          <SwitchToggle
            :model-value="meta.comments !== false"
            :labelledby="id('comments-label')"
            @update:model-value="(v) => set('comments', v)"
          />
        </div>
      </div>

      <div v-if="!isNew" class="wr-prop">
        <label class="wr-prop__name" :for="id('updated')"><History :size="16" aria-hidden="true" /><span>更新时间</span></label>
        <div class="wr-prop__value">
          <DateTimeField
            :id="id('updated')"
            label="更新时间"
            placeholder="没有"
            :model-value="meta.updated"
            @update:model-value="(v) => set('updated', v)"
          />
          <button
            v-if="meta.updated"
            type="button"
            class="wr-prop__clear"
            aria-label="清除更新时间"
            title="清除更新时间"
            @click="set('updated', undefined)"
          >
            <X :size="14" aria-hidden="true" />
          </button>
          <button type="button" class="wr-btn wr-btn--text wr-prop__now" @click="set('updated', formatDateTime(new Date()))">
            设为现在
          </button>
          <span class="wr-prop__hint">改了内容可以填上更新时间</span>
        </div>
      </div>

      <div class="wr-prop" :class="{ 'is-top': isNew }">
        <label class="wr-prop__name" :for="isNew ? id('slug') : undefined"><Link2 :size="16" aria-hidden="true" /><span>网址</span></label>
        <div class="wr-prop__value is-column">
          <template v-if="isNew">
            <div class="wr-slug" :class="{ 'is-invalid': !!slugError }">
              <span class="wr-slug__prefix">posts/</span>
              <input
                :id="id('slug')"
                class="wr-slug__input"
                :value="slug"
                autocapitalize="off"
                autocomplete="off"
                spellcheck="false"
                :aria-invalid="!!slugError"
                :aria-describedby="id('slug-msg')"
                @input="onSlugInput"
              />
            </div>
            <p v-if="slugError" :id="id('slug-msg')" class="wr-prop__error" role="alert">{{ slugError }}</p>
            <p v-else :id="id('slug-msg')" class="wr-prop__hint is-block">发布以后就不能改了</p>
          </template>
          <span v-else class="wr-prop__readonly" title="已经发布的文章不能改网址">posts/{{ slug }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

