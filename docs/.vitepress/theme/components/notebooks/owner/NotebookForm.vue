<script setup lang="ts">
/*
 * 新建笔记本、改笔记本信息共用的表单：名字、介绍、网址名（只有新建时有）、封面颜色和花纹、纸、页面大小。
 * 右边（手机上是上面）实时显示封面的样子。form 由外面传进来，这里直接改它。
 */
import { computed, useId } from 'vue'
import NotebookCover from '../NotebookCover.vue'
import {
  COVER_COLORS,
  COVER_STYLES,
  DESCRIPTION_MAX,
  PAGE_SIZE_OPTIONS,
  PAPER_COLORS,
  PAPER_KINDS,
  TITLE_MAX,
  type NotebookSummary
} from '../notebook'
import type { NotebookInput } from './actions'

const props = defineProps<{
  form: NotebookInput & { slug: string }
  /** 新建时可以填网址名 */
  withSlug: boolean
  slugError?: string
  titleError?: string
  /** 点过「新建」「保存」以后才显示错误 */
  tried: boolean
  formId: string
}>()
const emit = defineEmits<{ submit: []; 'slug-input': [value: string] }>()

const ids = { slugHint: useId(), slugError: useId(), titleError: useId(), sizeHint: useId() }
const name = useId()

const preview = computed<NotebookSummary>(() => ({
  slug: props.form.slug || 'new',
  title: props.form.title.trim() || '新的笔记本',
  description: '',
  cover: props.form.cover,
  size: props.form.size,
  count: 0,
  created: '',
  updated: '',
  example: false
}))
</script>

<template>
  <form :id="formId" class="ao-form nb-form" novalidate @submit.prevent="emit('submit')">
    <div class="nb-form__preview" aria-hidden="true">
      <NotebookCover :notebook="preview" pending />
    </div>

    <div class="nb-form__fields">
      <label class="ao-field">
        <span class="ao-field__label">笔记本的名字</span>
        <input
          v-model="form.title"
          class="ao-input"
          :maxlength="TITLE_MAX"
          placeholder="例如：JavaScript 学习笔记"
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

      <label v-if="withSlug" class="ao-field">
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
          @input="emit('slug-input', ($event.target as HTMLInputElement).value)"
        />
        <span v-if="slugError" :id="ids.slugError" class="ao-field__error">{{ slugError }}</span>
        <span :id="ids.slugHint" class="ao-field__hint">这本的网址是 /notebooks/{{ form.slug || '…' }}，建好以后不能改</span>
      </label>
    </div>

    <fieldset class="nb-choice">
      <legend class="ao-field__label">封面颜色</legend>
      <div class="nb-choice__row">
        <label v-for="c in COVER_COLORS" :key="c.value" class="nb-swatch" :title="c.label">
          <input v-model="form.cover.color" type="radio" :name="`${name}-cc`" :value="c.value" class="sr-only" />
          <span class="nb-swatch__dot" :style="{ background: c.value }" />
          <span class="sr-only">{{ c.label }}</span>
        </label>
      </div>
    </fieldset>

    <fieldset class="nb-choice">
      <legend class="ao-field__label">封面花纹</legend>
      <div class="nb-choice__row">
        <label v-for="s in COVER_STYLES" :key="s.value" class="nb-pill">
          <input v-model="form.cover.style" type="radio" :name="`${name}-cs`" :value="s.value" class="sr-only" />
          <span>{{ s.label }}</span>
        </label>
      </div>
    </fieldset>

    <fieldset class="nb-choice">
      <legend class="ao-field__label">纸 <small>（新加的页用这种纸）</small></legend>
      <div class="nb-choice__row">
        <label v-for="k in PAPER_KINDS" :key="k.value" class="nb-pill nb-pill--paper">
          <input v-model="form.paper.kind" type="radio" :name="`${name}-pk`" :value="k.value" class="sr-only" />
          <span class="nb-paper-mini" :class="`is-${k.value}`" :style="{ backgroundColor: form.paper.color }" aria-hidden="true" />
          <span>{{ k.label }}</span>
        </label>
      </div>
      <div class="nb-choice__row">
        <label v-for="c in PAPER_COLORS" :key="c.value" class="nb-swatch nb-swatch--paper" :title="`${c.label}色的纸`">
          <input v-model="form.paper.color" type="radio" :name="`${name}-pc`" :value="c.value" class="sr-only" />
          <span class="nb-swatch__dot" :style="{ background: c.value }" />
          <span class="sr-only">{{ c.label }}色的纸</span>
        </label>
      </div>
    </fieldset>

    <fieldset class="nb-choice" :aria-describedby="ids.sizeHint">
      <legend class="ao-field__label">页面大小</legend>
      <div class="nb-choice__row">
        <label v-for="s in PAGE_SIZE_OPTIONS" :key="s.value" class="nb-pill">
          <input v-model="form.size" type="radio" :name="`${name}-sz`" :value="s.value" class="sr-only" />
          <span class="nb-size-mini" :class="`is-${s.value}`" aria-hidden="true" />
          <span>{{ s.label }}</span>
        </label>
      </div>
      <span :id="ids.sizeHint" class="ao-field__hint">纸和页面大小只管以后新加的页，已经写好的页不变。</span>
    </fieldset>
  </form>
</template>
