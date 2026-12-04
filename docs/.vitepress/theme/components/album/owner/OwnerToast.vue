<script setup lang="ts">
/* 提示条。外面那层一直在（读屏软件才会念出后来放进去的文字），点一下提示条就关掉 */
import Icon from '../../Icon.vue'
import { installOwnerStyles } from './styles'
import { hideToast, toast } from './toast'

installOwnerStyles()
</script>

<template>
  <Teleport to="body">
    <div class="ao-toast-host" role="status" aria-live="polite">
      <div v-if="toast" :key="toast.id" class="ao-toast" :class="{ 'is-error': toast.error }" @click="hideToast">
        <Icon :name="toast.error ? 'alert' : 'circle-check'" :size="16" />
        <span>{{ toast.text }}</span>
      </div>
    </div>
  </Teleport>
</template>
