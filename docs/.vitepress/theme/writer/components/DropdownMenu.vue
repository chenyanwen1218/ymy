<script setup lang="ts">
/*
 * 点开的小菜单（文章行的「…」、右上角的头像）。
 * 默认的按钮是「…」；想换成别的，用 trigger 插槽，把 triggerAttrs 绑到按钮上、点击时调用 toggle。
 * 上下方向键在菜单项之间移动，Esc 关闭，点菜单外面也会关闭。
 */
import { nextTick, onBeforeUnmount, ref, useId, type Component } from 'vue'
import { Ellipsis } from 'lucide-vue-next'

export interface MenuItem {
  key: string
  label: string
  icon?: Component
  danger?: boolean
}

const props = withDefaults(defineProps<{ items: MenuItem[]; label: string; align?: 'left' | 'right' }>(), {
  align: 'right'
})
const emit = defineEmits<{ select: [key: string] }>()

const open = ref(false)
const root = ref<HTMLElement>()
const menu = ref<HTMLElement>()
const menuId = useId()

function trigger() {
  return root.value?.querySelector<HTMLElement>('[data-dd-trigger]') ?? null
}

function menuItems() {
  return [...(menu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
}

function onOutside(e: Event) {
  if (!root.value?.contains(e.target as Node)) close()
}

async function show(focusFirst = false) {
  open.value = true
  document.addEventListener('pointerdown', onOutside, true)
  await nextTick()
  if (focusFirst) menuItems()[0]?.focus()
}

function close(returnFocus = false) {
  if (!open.value) return
  open.value = false
  document.removeEventListener('pointerdown', onOutside, true)
  if (returnFocus) trigger()?.focus()
}

function toggle() {
  if (open.value) close()
  else void show()
}

function choose(item: MenuItem) {
  close(true)
  emit('select', item.key)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    e.stopPropagation()
    close(true)
    return
  }
  if (e.key === 'Tab' && open.value) {
    close()
    return
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  if (!open.value) {
    void show(true)
    return
  }
  const list = menuItems()
  const i = list.indexOf(document.activeElement as HTMLElement)
  const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length
  list[next]?.focus()
}

onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside, true))

const triggerAttrs = {
  'data-dd-trigger': '',
  'aria-haspopup': 'menu' as const,
  'aria-controls': menuId
}
defineExpose({ close })
</script>

<template>
  <div ref="root" class="wr-dd" @keydown="onKeydown">
    <slot name="trigger" :open="open" :toggle="toggle" :triggerAttrs="{ ...triggerAttrs, 'aria-expanded': open }">
      <button
        type="button"
        class="wr-btn wr-btn--text wr-icon-btn wr-dd__dots"
        v-bind="triggerAttrs"
        :aria-expanded="open"
        :aria-label="label"
        :title="label"
        @click.stop="toggle"
      >
        <Ellipsis :size="18" aria-hidden="true" />
      </button>
    </slot>
    <div v-if="open" :id="menuId" ref="menu" class="wr-dd__menu" :class="`is-${align}`" role="menu" :aria-label="label">
      <slot name="header" />
      <button
        v-for="item in props.items"
        :key="item.key"
        type="button"
        role="menuitem"
        class="wr-dd__item"
        :class="{ 'is-danger': item.danger }"
        @click.stop="choose(item)"
      >
        <component :is="item.icon" v-if="item.icon" :size="16" aria-hidden="true" />
        <span>{{ item.label }}</span>
      </button>
    </div>
  </div>
</template>

