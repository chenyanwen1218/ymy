<script setup lang="ts">
/*
 * 页面顶部中间的提示条，内容来自 useToast。
 * 类名用 wr-toaster：编辑器（BlockEditor）里有它自己的 .wr-toasts，两个不要混在一起
 */
import { CircleAlert, CircleCheck, Info, LoaderCircle, X } from 'lucide-vue-next'
import { closeToast, holdToast, toasts } from '../composables/useToast'
</script>

<template>
  <div class="wr-toaster" role="status" aria-live="polite">
    <TransitionGroup name="wr-toaster">
      <div
        v-for="t in toasts"
        :key="t.id"
        class="wr-toaster__item"
        :class="`is-${t.kind}`"
        @mouseenter="holdToast(t.id, true)"
        @mouseleave="holdToast(t.id, false)"
      >
        <LoaderCircle v-if="t.loading" class="wr-toaster__icon wr-spin" :size="16" aria-hidden="true" />
        <CircleCheck v-else-if="t.kind === 'success'" class="wr-toaster__icon" :size="16" aria-hidden="true" />
        <CircleAlert v-else-if="t.kind === 'error'" class="wr-toaster__icon" :size="16" aria-hidden="true" />
        <Info v-else class="wr-toaster__icon" :size="16" aria-hidden="true" />
        <span class="wr-toaster__text">{{ t.text }}</span>
        <a
          v-if="t.action?.href"
          class="wr-toaster__action"
          :href="t.action.href"
          target="_blank"
          rel="noopener noreferrer"
        >{{ t.action.label }}</a>
        <button v-else-if="t.action" type="button" class="wr-toaster__action" @click="t.action.onClick?.()">
          {{ t.action.label }}
        </button>
        <button type="button" class="wr-toaster__close" aria-label="关闭提示" title="关闭" @click="closeToast(t.id)">
          <X :size="14" aria-hidden="true" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

