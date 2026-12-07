<script setup lang="ts">
/*
 * 编辑器顶上的两行：
 * 第一行：左边「完成」、撤销、重做；中间标题；右边插图片、纸、整页显示、用手指画，最右边是宿主自己的按钮（插槽 bar-end）
 * 第二行：工具（笔、荧光笔、橡皮、套索、形状、胶带、文字），后面是这个工具的颜色和三档粗细。
 * 手机上屏幕窄：第一行只留完成、撤销、重做、标题和宿主的按钮，其余的放到第二行最后，第二行左右滑动。
 * 再点一下已经选中的笔、胶带，弹出换笔、换花纹的小菜单。
 */
import { computed } from 'vue'
import type { EditorController } from './controller'
import { icons } from './icons'
import { clipboardCount } from './selection'
import {
  PEN_NAMES,
  SIZE_NAMES,
  SIZES,
  TOOL_NAMES,
  paletteOf,
  toolKey,
  type ToolId
} from './tools'

const props = defineProps<{
  ctl: EditorController
  title?: string
  /** 窄屏（手机） */
  narrow: boolean
  /** 现在打开着的小菜单 */
  pop: string | null
}>()
const emit = defineEmits<{
  done: []
  'pick-image': []
  popover: [name: string, anchor: HTMLElement]
}>()

const settings = props.ctl.settings
const ui = props.ctl.ui
const history = props.ctl.history.state

const TOOLS: ToolId[] = ['pen', 'highlighter', 'eraser', 'lasso', 'shape', 'tape', 'text']
/** 再点一下会弹出小菜单的工具 */
const HAS_MENU: Partial<Record<ToolId, string>> = { pen: '换笔', tape: '换花纹' }

const key = computed(() => toolKey(settings))
const palette = computed(() => (key.value && key.value !== 'eraser' ? paletteOf(key.value) : []))
const sizes = computed(() => (key.value ? SIZES[key.value] : null))
const activeColor = computed(() => (key.value ? settings.memory[key.value].color : ''))
const activeSize = computed(() => (key.value ? settings.memory[key.value].size : 1))

function toolIcon(id: ToolId) {
  if (id === 'pen') return icons[settings.pen]
  return icons[id]
}

function toolLabel(id: ToolId) {
  if (id === 'pen') return `笔（现在是${PEN_NAMES[settings.pen]}）`
  return TOOL_NAMES[id]
}

function onTool(id: ToolId, e: MouseEvent) {
  if (settings.tool === id && HAS_MENU[id]) emit('popover', id, e.currentTarget as HTMLElement)
  else props.ctl.setTool(id)
}

function pickColor(color: string) {
  const k = key.value
  if (!k) return
  settings.memory[k].color = color
  if (k === 'text' && ui.text) ui.text.color = color
}

function pickSize(i: number) {
  const k = key.value
  if (!k) return
  settings.memory[k].size = i
  if (k === 'text' && ui.text) ui.text.fontSize = SIZES.text[i]
}

/** 粗细按钮里那个点的样子（按第几档画，细、中、粗一眼看得出来） */
function sizeStyle(i: number) {
  const k = key.value
  if (k === 'eraser') {
    const d = [12, 18, 26][i]
    return { width: `${d}px`, height: `${d}px` }
  }
  if (k === 'tape') return { width: '24px', height: `${[5, 9, 14][i]}px`, borderRadius: '2px' }
  if (k === 'highlighter') return { width: '9px', height: `${[10, 16, 22][i]}px`, borderRadius: '2px' }
  const d = [5, 9, 14][i]
  return { width: `${d}px`, height: `${d}px` }
}

function sizeLabel(i: number) {
  const k = key.value
  if (k === 'text') return `字号：${['小', '中', '大'][i]}`
  if (k === 'eraser') return `橡皮大小：${['小', '中', '大'][i]}`
  if (k === 'tape') return `胶带宽度：${['窄', '中', '宽'][i]}`
  return `粗细：${SIZE_NAMES[i]}`
}

function toggleFinger() {
  settings.fingerDraw = !settings.fingerDraw
  props.ctl.toast(settings.fingerDraw ? '手指也能画了（一指画，两指移动和缩放）' : '手指只用来移动和缩放页面')
}

function openPaper(e: MouseEvent) {
  emit('popover', 'paper', e.currentTarget as HTMLElement)
}
</script>

<template>
  <div class="ink-bar" role="toolbar" aria-label="编辑器顶栏">
    <button type="button" class="ink-done" title="完成（Esc）" aria-label="完成，关闭手写编辑器" @click="emit('done')">完成</button>
    <!-- 手机上宿主的按钮占满了第一行：撤销、重做挪到第二行最前面（两指、三指点一下也能撤销、重做） -->
    <template v-if="!(narrow && $slots['bar-end'])">
      <button type="button" class="ink-btn" :disabled="!history.canUndo" title="撤销（Ctrl+Z，或者两指点一下）" aria-label="撤销" @click="ctl.undo()">
        <component :is="icons.undo" :size="21" aria-hidden="true" />
      </button>
      <button type="button" class="ink-btn" :disabled="!history.canRedo" title="重做（Ctrl+Shift+Z，或者三指点一下）" aria-label="重做" @click="ctl.redo()">
        <component :is="icons.redo" :size="21" aria-hidden="true" />
      </button>
    </template>
    <div class="ink-title" :class="{ 'is-spacer': narrow && !!$slots['bar-end'] }" :title="title">{{ title }}</div>
    <template v-if="!narrow">
      <button type="button" class="ink-btn" :disabled="ui.busy" title="插入图片" aria-label="插入图片" @click="emit('pick-image')">
        <component :is="icons.image" :size="21" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="ink-btn"
        :class="{ 'is-open': pop === 'paper' }"
        data-ink-pop-anchor
        title="纸：横线、方格、颜色"
        aria-label="纸的样式和颜色"
        aria-haspopup="dialog"
        :aria-expanded="pop === 'paper'"
        @click="openPaper"
      >
        <component :is="icons.paper" :size="21" aria-hidden="true" />
      </button>
      <button type="button" class="ink-btn" title="整页放进屏幕" aria-label="整页放进屏幕" @click="ctl.fit()">
        <component :is="icons.fit" :size="21" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="ink-btn ink-btn--label ink-finger"
        :aria-pressed="settings.fingerDraw"
        aria-label="用手指画"
        title="用手指画：没有 Apple Pencil 时打开；用笔时会自动关掉，手掌碰到屏幕不会画出线"
        @click="toggleFinger"
      >
        <component :is="icons.hand" :size="20" aria-hidden="true" />
        <span class="ink-finger-label">用手指画</span>
      </button>
    </template>
    <div v-if="$slots['bar-end']" class="ink-bar__end">
      <slot name="bar-end" />
    </div>
  </div>

  <div class="ink-tools" role="toolbar" aria-label="工具">
    <template v-if="narrow && $slots['bar-end']">
      <button type="button" class="ink-btn" :disabled="!history.canUndo" title="撤销（或者两指点一下）" aria-label="撤销" @click="ctl.undo()">
        <component :is="icons.undo" :size="21" aria-hidden="true" />
      </button>
      <button type="button" class="ink-btn" :disabled="!history.canRedo" title="重做（或者三指点一下）" aria-label="重做" @click="ctl.redo()">
        <component :is="icons.redo" :size="21" aria-hidden="true" />
      </button>
      <span class="ink-sep" aria-hidden="true" />
    </template>
    <div class="ink-group" role="group" aria-label="选工具">
      <button
        v-for="id in TOOLS"
        :key="id"
        type="button"
        class="ink-btn ink-tool"
        :class="{ 'is-open': pop === id }"
        :aria-pressed="settings.tool === id"
        :aria-label="toolLabel(id)"
        :title="HAS_MENU[id] && settings.tool === id ? `${TOOL_NAMES[id]}：再点一下${HAS_MENU[id]}` : TOOL_NAMES[id]"
        :aria-haspopup="HAS_MENU[id] ? 'dialog' : undefined"
        :data-ink-pop-anchor="HAS_MENU[id] ? '' : undefined"
        @click="onTool(id, $event)"
      >
        <component :is="toolIcon(id)" :size="22" aria-hidden="true" />
        <component :is="icons.more" v-if="HAS_MENU[id] && settings.tool === id" class="ink-tool__more" :size="11" :stroke-width="3" aria-hidden="true" />
      </button>
    </div>

    <span class="ink-sep" aria-hidden="true" />

    <!-- 橡皮：整笔还是局部 -->
    <div v-if="settings.tool === 'eraser'" class="ink-seg" role="radiogroup" aria-label="橡皮擦掉多少">
      <button
        type="button"
        class="ink-btn ink-btn--label"
        role="radio"
        :aria-checked="settings.eraserMode === 'partial'"
        title="只擦掉碰到的那一段"
        @click="settings.eraserMode = 'partial'"
      >
        局部
      </button>
      <button
        type="button"
        class="ink-btn ink-btn--label"
        role="radio"
        :aria-checked="settings.eraserMode === 'stroke'"
        title="碰到哪一笔就整笔擦掉"
        @click="settings.eraserMode = 'stroke'"
      >
        整笔
      </button>
    </div>

    <!-- 套索：提示和粘贴 -->
    <template v-if="settings.tool === 'lasso'">
      <span class="ink-hint">圈住要选的东西，或者点一下图片、文字框</span>
      <button v-if="clipboardCount" type="button" class="ink-btn ink-btn--label" title="粘贴（Ctrl+V）" @click="ctl.paste(null)">
        <component :is="icons.paste" :size="19" aria-hidden="true" />
        <span>粘贴</span>
      </button>
    </template>

    <!-- 颜色 -->
    <div v-if="palette.length" class="ink-group" role="radiogroup" aria-label="颜色" data-ink-keep-text>
      <button
        v-for="sw in palette"
        :key="sw.color"
        type="button"
        class="ink-swatch"
        role="radio"
        :aria-checked="activeColor === sw.color"
        :aria-label="`颜色：${sw.name}`"
        :title="sw.name"
        @pointerdown.prevent
        @mousedown.prevent
        @click="pickColor(sw.color)"
      >
        <span class="ink-swatch__dot" :style="{ background: sw.color }" />
      </button>
    </div>

    <!-- 粗细 -->
    <template v-if="sizes">
      <span v-if="palette.length" class="ink-sep" aria-hidden="true" />
      <div class="ink-group" role="radiogroup" :aria-label="key === 'text' ? '字号' : '粗细'" data-ink-keep-text>
        <button
          v-for="(_, i) in sizes"
          :key="i"
          type="button"
          class="ink-btn ink-size"
          :class="`is-${key}`"
          role="radio"
          :aria-checked="activeSize === i"
          :aria-label="sizeLabel(i)"
          :title="sizeLabel(i)"
          @pointerdown.prevent
          @mousedown.prevent
          @click="pickSize(i)"
        >
          <span v-if="key === 'text'" class="ink-size__text" :style="{ fontSize: `${12 + i * 4}px` }">A</span>
          <span v-else class="ink-size__dot" :style="sizeStyle(i)" />
        </button>
      </div>
    </template>

    <!-- 手机上：插图片、纸、整页、用手指画放在这里 -->
    <template v-if="narrow">
      <span class="ink-sep" aria-hidden="true" />
      <button type="button" class="ink-btn" :disabled="ui.busy" title="插入图片" aria-label="插入图片" @click="emit('pick-image')">
        <component :is="icons.image" :size="21" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="ink-btn"
        :class="{ 'is-open': pop === 'paper' }"
        data-ink-pop-anchor
        title="纸：横线、方格、颜色"
        aria-label="纸的样式和颜色"
        aria-haspopup="dialog"
        :aria-expanded="pop === 'paper'"
        @click="openPaper"
      >
        <component :is="icons.paper" :size="21" aria-hidden="true" />
      </button>
      <button type="button" class="ink-btn" title="整页放进屏幕" aria-label="整页放进屏幕" @click="ctl.fit()">
        <component :is="icons.fit" :size="21" aria-hidden="true" />
      </button>
      <button type="button" class="ink-btn ink-btn--label" :aria-pressed="settings.fingerDraw" title="用手指画" @click="toggleFinger">
        <component :is="icons.hand" :size="20" aria-hidden="true" />
        <span>用手指画</span>
      </button>
    </template>
  </div>
</template>
