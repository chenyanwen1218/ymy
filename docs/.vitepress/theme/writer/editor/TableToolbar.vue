<script setup lang="ts">
/* 光标在表格里时，表格上方的小工具条：加减行列、删除表格 */
import { computed } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import { PluginKey, TextSelection } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'
import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  Columns2,
  Rows2,
  Trash2,
} from 'lucide-vue-next'

const props = defineProps<{ editor: Editor }>()
const key = new PluginKey('wrTableToolbar')

function tableAround(state: Editor['state']) {
  const { $from } = state.selection
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name === 'table') return { pos: $from.before(d), depth: d }
  }
  return null
}

function shouldShow({ editor, view, state }: any) {
  if (!editor.isEditable || !tableAround(state)) return false
  const sel = state.selection
  // 选中了文字时让文字工具栏出来，这个先藏起来
  if (sel instanceof TextSelection && !sel.empty) return false
  if (!(sel instanceof TextSelection) && !(sel instanceof CellSelection)) return false
  return view.hasFocus()
}

function reference() {
  const t = tableAround(props.editor.state)
  if (!t) return null
  const dom = props.editor.view.nodeDOM(t.pos) as HTMLElement | null
  const el = (dom?.querySelector?.('table') as HTMLElement | null) ?? dom
  if (!el) return null
  return { getBoundingClientRect: () => el.getBoundingClientRect(), contextElement: el }
}

/** 光标在不在第一行（表头）。Markdown 的表格第一行一定是表头，上面不能再加行 */
const inHeaderRow = computed(() => {
  const { $from } = props.editor.state.selection
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name === 'tableRow') return $from.index(d - 1) === 0
  }
  return false
})

/** 删掉表头那一行以后，把新的第一行变成表头 */
function deleteRow() {
  const wasHeader = inHeaderRow.value
  const chain = props.editor.chain().focus().deleteRow()
  if (!chain.run()) return
  if (wasHeader && props.editor.isActive('table')) {
    const t = tableAround(props.editor.state)
    const table = t ? props.editor.state.doc.nodeAt(t.pos) : null
    const first = table?.firstChild
    if (first && first.firstChild?.type.name !== 'tableHeader') {
      props.editor
        .chain()
        .setTextSelection(t!.pos + 3)
        .toggleHeaderRow()
        .run()
    }
  }
}

const options = { placement: 'top-start' as const, offset: 8, flip: { padding: 8 }, shift: { padding: 8 } }

const buttons = computed(() => [
  {
    id: 'rowBefore',
    icon: BetweenHorizontalStart,
    label: '上方插入行',
    disabled: inHeaderRow.value,
    title: inHeaderRow.value ? '表头上面不能再加行' : '在上方插入一行',
    run: () => props.editor.chain().focus().addRowBefore().run(),
  },
  { id: 'rowAfter', icon: BetweenHorizontalEnd, label: '下方插入行', title: '在下方插入一行', run: () => props.editor.chain().focus().addRowAfter().run() },
  { id: 'colBefore', icon: BetweenVerticalStart, label: '左侧插入列', title: '在左侧插入一列', run: () => props.editor.chain().focus().addColumnBefore().run() },
  { id: 'colAfter', icon: BetweenVerticalEnd, label: '右侧插入列', title: '在右侧插入一列', run: () => props.editor.chain().focus().addColumnAfter().run() },
  { id: 'sep1' },
  { id: 'delRow', icon: Rows2, label: '删除行', title: '删除这一行', danger: true, run: deleteRow },
  { id: 'delCol', icon: Columns2, label: '删除列', title: '删除这一列', danger: true, run: () => props.editor.chain().focus().deleteColumn().run() },
  { id: 'delTable', icon: Trash2, label: '删除表格', title: '删除整个表格', danger: true, run: () => props.editor.chain().focus().deleteTable().run() },
])
</script>

<template>
  <BubbleMenu
    :editor="editor"
    :plugin-key="key"
    :should-show="shouldShow"
    :get-referenced-virtual-element="reference"
    :options="options"
    :update-delay="0"
  >
    <div class="wr-pop wr-toolbar wr-table-toolbar" role="toolbar" aria-label="表格" @mousedown.prevent>
      <template v-for="b in buttons" :key="b.id">
        <span v-if="!b.run" class="wr-tb-sep" />
        <button
          v-else
          type="button"
          class="wr-tb-btn has-label"
          :class="{ 'is-danger': b.danger }"
          :title="b.title"
          :aria-label="b.label"
          :disabled="b.disabled"
          @click="b.run()"
        >
          <component :is="b.icon" :size="16" />
          <span class="wr-tb-label">{{ b.label }}</span>
        </button>
      </template>
    </div>
  </BubbleMenu>
</template>
