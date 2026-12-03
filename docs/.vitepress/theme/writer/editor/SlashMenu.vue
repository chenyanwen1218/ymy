<script setup lang="ts">
/* 斜杠菜单的列表。键盘：上下选择、回车确认（Esc 由编辑器处理） */
import { computed, nextTick, ref, watch } from 'vue'
import type { SlashItem } from './slash.ts'

const props = defineProps<{
  items: SlashItem[]
  query: string
  /** 正在按输入过滤（这时列表可能还是空的，不显示「没有找到」） */
  loading?: boolean
  command: (item: SlashItem) => void
}>()

const active = ref(0)
const listEl = ref<HTMLElement | null>(null)

watch(
  () => props.items,
  () => (active.value = 0),
)

type Row = { kind: 'group'; label: string } | { kind: 'item'; item: SlashItem; index: number }

/** 没有输入时按分组显示 */
const rows = computed<Row[]>(() => {
  const out: Row[] = []
  let group = ''
  props.items.forEach((item, index) => {
    if (!props.query && item.group !== group) {
      group = item.group
      out.push({ kind: 'group', label: group })
    }
    out.push({ kind: 'item', item, index })
  })
  return out
})

function choose(index: number) {
  const item = props.items[index]
  if (item) props.command(item)
}

async function scrollToActive() {
  await nextTick()
  const el = listEl.value?.querySelector<HTMLElement>(`[data-index="${active.value}"]`)
  el?.scrollIntoView({ block: 'nearest' })
}

function onKeyDown(e: KeyboardEvent): boolean {
  const n = props.items.length
  if (!n) return false
  if (e.key === 'ArrowDown') {
    active.value = (active.value + 1) % n
    scrollToActive()
    return true
  }
  if (e.key === 'ArrowUp') {
    active.value = (active.value - 1 + n) % n
    scrollToActive()
    return true
  }
  if (e.key === 'Enter' || e.key === 'Tab') {
    choose(active.value)
    return true
  }
  return false
}

defineExpose({ onKeyDown })
</script>

<template>
  <div ref="listEl" class="wr-pop wr-slash" role="listbox" aria-label="插入内容" @mousedown.prevent>
    <template v-for="row in rows" :key="row.kind === 'group' ? `g-${row.label}` : row.item.id">
      <div v-if="row.kind === 'group'" class="wr-pop-group">{{ row.label }}</div>
      <button
        v-else
        type="button"
        class="wr-pop-item"
        :class="{ 'is-active': row.index === active }"
        :data-index="row.index"
        role="option"
        :aria-selected="row.index === active"
        @click="choose(row.index)"
        @mousemove="active = row.index"
      >
        <span class="wr-pop-icon" :style="row.item.color ? { color: row.item.color } : undefined">
          <component :is="row.item.icon" :size="18" />
        </span>
        <span class="wr-pop-label">{{ row.item.label }}</span>
        <span v-if="row.item.hint" class="wr-pop-hint">{{ row.item.hint }}</span>
      </button>
    </template>
    <div v-if="!items.length && !loading" class="wr-pop-empty">没有找到「{{ query }}」</div>
  </div>
</template>
