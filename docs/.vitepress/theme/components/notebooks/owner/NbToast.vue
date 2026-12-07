<script setup lang="ts">
/* 提示条。外面那层一直在（读屏软件才会念出后来放进去的文字），点一下提示条就关掉；盖在手写编辑器上面 */
import CircleAlert from 'lucide-vue-next/dist/esm/icons/circle-alert.js'
import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import { installOwnerStyles } from './styles'
import { hideToast, toast } from './toast'

installOwnerStyles()
</script>

<template>
  <Teleport to="body">
    <div class="ao-toast-host nb-top-layer-toast" role="status" aria-live="polite">
      <div v-if="toast" :key="toast.id" class="ao-toast" :class="{ 'is-error': toast.error }" @click="hideToast">
        <component :is="toast.error ? CircleAlert : CircleCheck" class="blog-icon" :size="16" aria-hidden="true" />
        <span>{{ toast.text }}</span>
      </div>
    </div>
  </Teleport>
</template>
