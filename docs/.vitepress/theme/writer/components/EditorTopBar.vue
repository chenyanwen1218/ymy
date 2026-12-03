<script setup lang="ts">
/* 编辑页顶栏：左边「返回」，中间保存状态，右边「预览」「发布」和头像。手机上只留返回、保存状态和发布 */
import { ArrowLeft, Check, CircleAlert, Eye, LoaderCircle, Send } from 'lucide-vue-next'
import UserMenu from './UserMenu.vue'

export interface SaveStatus {
  /** busy：正在保存；ok：已保存到本机；dirty：有未发布的修改；error：保存失败；idle：不显示 */
  kind: 'busy' | 'ok' | 'dirty' | 'error' | 'idle'
  text: string
  /** 手机上显示的短文字 */
  short: string
  title?: string
}

defineProps<{
  status: SaveStatus
  publishLabel: string
  publishing: boolean
  publishDisabled: boolean
  publishTitle?: string
  canPreview: boolean
  /** 页面还在加载时只显示返回 */
  ready: boolean
}>()
const emit = defineEmits<{ back: []; preview: []; publish: [] }>()
</script>

<template>
  <header class="wr-topbar">
    <div class="wr-topbar__left">
      <button type="button" class="wr-btn wr-btn--text wr-topbar__back" title="返回文章列表" @click="emit('back')">
        <ArrowLeft :size="18" aria-hidden="true" />
        <span>返回</span>
      </button>
    </div>

    <div class="wr-topbar__status" :class="`is-${status.kind}`" role="status" :title="status.title">
      <template v-if="ready && status.kind !== 'idle'">
        <LoaderCircle v-if="status.kind === 'busy'" class="wr-spin" :size="14" aria-hidden="true" />
        <Check v-else-if="status.kind === 'ok'" :size="14" aria-hidden="true" />
        <CircleAlert v-else-if="status.kind === 'error'" :size="14" aria-hidden="true" />
        <span v-else class="wr-topbar__dot" aria-hidden="true" />
        <span class="wr-topbar__long">{{ status.text }}</span>
        <span class="wr-topbar__short">{{ status.short }}</span>
      </template>
    </div>

    <div class="wr-topbar__right">
      <template v-if="ready">
        <button
          v-if="canPreview"
          type="button"
          class="wr-btn wr-btn--secondary wr-topbar__preview"
          title="在新窗口打开网站上的这篇文章"
          @click="emit('preview')"
        >
          <Eye :size="16" aria-hidden="true" />
          预览
        </button>
        <button
          type="button"
          class="wr-btn wr-btn--primary wr-topbar__publish"
          :disabled="publishing || publishDisabled"
          :title="publishTitle"
          @click="emit('publish')"
        >
          <LoaderCircle v-if="publishing" class="wr-spin" :size="16" aria-hidden="true" />
          <Send v-else :size="15" aria-hidden="true" />
          {{ publishing ? '发布中…' : publishLabel }}
        </button>
      </template>
      <UserMenu class="wr-topbar__user" compact />
    </div>
  </header>
</template>

