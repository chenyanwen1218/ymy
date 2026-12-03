<script setup lang="ts">
/* 占位：编辑器模块实现。飞书风格的正文编辑器，v-model 是正文 Markdown */
defineProps<{ modelValue: string; postPath?: string }>()
defineEmits<{ (e: 'update:modelValue', value: string): void }>()
</script>

<template>
  <div class="wr-editor-placeholder">{{ modelValue }}</div>
</template>
