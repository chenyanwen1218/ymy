<script setup lang="ts">
/*
 * 搜索弹窗：用 VitePress 默认主题自带的本地搜索框，第一次打开时才下载它的代码和索引。
 * 打开方式：导航栏的搜索按钮（openSearch）、Ctrl + K / ⌘ + K、不在输入框里时按 /。
 */
import { defineAsyncComponent, onBeforeUnmount, onMounted } from 'vue'
import { searchOpen } from '../composables/useUi'

const VPLocalSearchBox = defineAsyncComponent(
  () => import('vitepress/dist/client/theme-default/components/VPLocalSearchBox.vue')
)

function isEditing(target: EventTarget | null) {
  const el = target as HTMLElement | null
  if (!el || !el.tagName) return false
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
}

function onKeydown(e: KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented) return
  if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
    // 不让浏览器执行自己的 Ctrl + K（例如跳到地址栏搜索）
    e.preventDefault()
    searchOpen.value = true
  } else if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditing(e.target)) {
    e.preventDefault()
    searchOpen.value = true
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <VPLocalSearchBox v-if="searchOpen" @close="searchOpen = false" />
</template>

<style>
/*
 * 搜索弹窗的外观。弹窗挂在 <body> 下，组件自带的样式是 scoped 的，
 * 这里只改 .VPLocalSearchBox 里面的东西；颜色全部来自 vars.css 的变量。
 * 选择器前面加 html 是为了比自带样式优先。
 */
html .VPLocalSearchBox {
  --vp-backdrop-bg-color: var(--blog-mask);
  --vp-local-search-bg: var(--blog-card);
  --vp-local-search-result-bg: var(--blog-card);
  --vp-local-search-result-border: var(--blog-border);
  --vp-local-search-result-selected-bg: color-mix(in srgb, var(--blog-accent) 7%, var(--blog-card));
  --vp-local-search-result-selected-border: var(--blog-accent);
  --vp-local-search-highlight-bg: var(--blog-accent);
  --vp-local-search-highlight-text: var(--blog-on-accent);
  color: var(--blog-text);
  font-family: var(--blog-font);
}
html.dark .VPLocalSearchBox {
  --vp-backdrop-bg-color: var(--blog-mask-strong);
}
html .VPLocalSearchBox .backdrop {
  -webkit-backdrop-filter: blur(2px);
  backdrop-filter: blur(2px);
}
/* 手机上弹窗铺满整屏（自带样式），只在宽屏时加圆角和阴影 */
@media (min-width: 768px) {
  html .VPLocalSearchBox .shell {
    border-radius: var(--blog-radius);
    border: 1px solid var(--blog-border);
    box-shadow: var(--blog-shadow-hover);
  }
}
html .VPLocalSearchBox .search-bar {
  border-color: var(--blog-border-strong);
  border-radius: var(--blog-radius-sm);
  background: var(--blog-card-alt);
}
html .VPLocalSearchBox .search-bar:focus-within {
  border-color: var(--blog-accent);
  background: var(--blog-card);
}
html .VPLocalSearchBox .search-input {
  color: var(--blog-text);
}
html .VPLocalSearchBox .search-input::placeholder {
  color: var(--blog-text-3);
}
html .VPLocalSearchBox .search-actions button {
  border-radius: var(--blog-radius-sm);
  color: var(--blog-text-2);
}
html .VPLocalSearchBox .search-actions button:not([disabled]):hover,
html .VPLocalSearchBox .toggle-layout-button.detailed-list {
  color: var(--blog-accent);
}
/* 选中项的背景由自带样式切换变量，这里统一用变量上色，上下的渐变遮罩才能和背景一致 */
html .VPLocalSearchBox .result {
  border-width: 1px;
  border-radius: var(--blog-radius-sm);
  background: var(--vp-local-search-result-bg);
}
html .VPLocalSearchBox .title-icon {
  color: var(--blog-accent);
}
html .VPLocalSearchBox .no-results {
  color: var(--blog-text-2);
}
html .VPLocalSearchBox .search-keyboard-shortcuts {
  color: var(--blog-text-2);
  opacity: 1;
}
html .VPLocalSearchBox .search-keyboard-shortcuts kbd {
  background: var(--blog-card-alt);
  border-color: var(--blog-border-strong);
  box-shadow: 0 1px 0 var(--blog-border-strong);
  color: var(--blog-text-2);
}
</style>
