<script setup lang="ts">
/*
 * 选中东西以后，框上面浮着的小菜单：换颜色、复制、粘贴、删除、取消选择。
 * 放在选中框上面，上面放不下就放到下面，再放不下就放在框里面靠上。
 */
import { computed, nextTick, ref, watch } from 'vue'
import type { EditorController } from './controller'
import { icons } from './icons'
import { clipboardCount } from './selection'
import { HIGHLIGHT_COLORS, INK_COLORS, TAPE_COLORS } from './tools'

const props = defineProps<{ ctl: EditorController }>()
const ui = props.ctl.ui

const el = ref<HTMLElement | null>(null)
const size = ref({ w: 320, h: 52 })
const colors = ref(false)

const palette = computed(() => {
  const p = ui.sel?.palette
  return p === 'tape' ? TAPE_COLORS : p === 'highlighter' ? HIGHLIGHT_COLORS : INK_COLORS
})

const style = computed(() => {
  void ui.viewTick
  const sel = ui.sel
  if (!sel) return {}
  const r = sel.rect
  const { w, h } = size.value
  const W = props.ctl.stageW
  const H = props.ctl.stageH
  let top = r.y - h - 12
  if (top < 8) top = r.y + r.height + 12
  if (top + h > H - 8) top = Math.max(8, r.y + 8)
  const left = Math.max(8, Math.min(W - w - 8, r.x + r.width / 2 - w / 2))
  return { left: `${left}px`, top: `${top}px` }
})

async function measure() {
  await nextTick()
  if (el.value) size.value = { w: el.value.offsetWidth, h: el.value.offsetHeight }
}

watch(
  () => [ui.sel?.count, colors.value, clipboardCount.value],
  () => measure(),
  { immediate: true }
)
// 选中别的东西时收起颜色
watch(
  () => ui.sel,
  (v, old) => {
    if (!v || !old) colors.value = false
  }
)

function recolor(color: string) {
  props.ctl.recolorSelection(color)
  colors.value = false
}
</script>

<template>
  <div ref="el" class="ink-menu ink-selmenu" role="toolbar" :aria-label="`选中了 ${ui.sel?.count ?? 0} 样东西`" :style="style">
    <div v-if="colors" class="ink-menu__row" role="radiogroup" aria-label="换成哪个颜色">
      <button
        v-for="sw in palette"
        :key="sw.color"
        type="button"
        class="ink-swatch"
        role="radio"
        :aria-checked="false"
        :aria-label="`换成${sw.name}`"
        :title="sw.name"
        @click="recolor(sw.color)"
      >
        <span class="ink-swatch__dot" :style="{ background: sw.color }" />
      </button>
    </div>
    <div class="ink-menu__row">
      <button
        v-if="ui.sel?.palette"
        type="button"
        class="ink-btn ink-btn--menu"
        :aria-expanded="colors"
        title="换颜色"
        @click="colors = !colors"
      >
        <component :is="icons.palette" :size="18" aria-hidden="true" />
        <span>换颜色</span>
      </button>
      <button type="button" class="ink-btn ink-btn--menu" title="复制（Ctrl+C）" @click="ctl.copySelection()">
        <component :is="icons.copy" :size="18" aria-hidden="true" />
        <span>复制</span>
      </button>
      <button v-if="clipboardCount" type="button" class="ink-btn ink-btn--menu" title="粘贴（Ctrl+V）" @click="ctl.paste(null)">
        <component :is="icons.paste" :size="18" aria-hidden="true" />
        <span>粘贴</span>
      </button>
      <button type="button" class="ink-btn ink-btn--menu ink-btn--danger" title="删除（Delete）" @click="ctl.deleteSelection()">
        <component :is="icons.trash" :size="18" aria-hidden="true" />
        <span>删除</span>
      </button>
      <button type="button" class="ink-btn ink-btn--menu" title="取消选择（Esc）" @click="ctl.deselect()">
        <component :is="icons.deselect" :size="18" aria-hidden="true" />
        <span>取消选择</span>
      </button>
    </div>
  </div>
</template>
