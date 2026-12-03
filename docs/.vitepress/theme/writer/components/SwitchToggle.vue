<script setup lang="ts">
/*
 * 开关（置顶、草稿、允许评论）。
 * 看起来是 32×18 的小开关；按钮本身更高（电脑上 28px，手机上 40px），好点，也不会和上下一行的开关抢点击
 */
const model = defineModel<boolean>({ required: true })
defineProps<{ label?: string; labelledby?: string; describedby?: string }>()
</script>

<template>
  <button
    type="button"
    role="switch"
    class="wr-switch"
    :class="{ 'is-on': model }"
    :aria-checked="model"
    :aria-label="label"
    :aria-labelledby="labelledby"
    :aria-describedby="describedby"
    @click="model = !model"
  >
    <span class="wr-switch__track"><span class="wr-switch__thumb" /></span>
  </button>
</template>

