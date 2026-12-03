/* 提示块的几种类型：名字、图标、博客上不填标题时显示的默认标题（VitePress 自带的） */
import type { Component } from 'vue'
import { ChevronRight, Info, Lightbulb, OctagonAlert, TriangleAlert } from 'lucide-vue-next'
import type { CalloutKind } from './md/tokenizers.ts'

export const CALLOUT_ORDER: CalloutKind[] = ['tip', 'warning', 'danger', 'info', 'details']

export const CALLOUT_META: Record<CalloutKind, { label: string; icon: Component; defaultTitle: string }> = {
  tip: { label: '提示', icon: Lightbulb, defaultTitle: 'TIP' },
  warning: { label: '警告', icon: TriangleAlert, defaultTitle: 'WARNING' },
  danger: { label: '危险', icon: OctagonAlert, defaultTitle: 'DANGER' },
  info: { label: '信息', icon: Info, defaultTitle: 'INFO' },
  details: { label: '折叠', icon: ChevronRight, defaultTitle: 'Details' },
}
