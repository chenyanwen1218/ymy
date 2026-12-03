/* 页面顶部中间的提示条。几秒后自己消失；duration 为 0 时一直留着，直到手动关闭或者更新成别的内容 */
import { reactive } from 'vue'

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastAction {
  label: string
  /** 新窗口打开的地址 */
  href?: string
  onClick?: () => void
}

export interface ToastItem {
  id: number
  text: string
  kind: ToastKind
  /** 显示转圈的图标（例如「网站更新中…」） */
  loading?: boolean
  action?: ToastAction
  /** 多少毫秒后消失；0 表示不自动消失 */
  duration: number
}

export type ToastOptions = Partial<Omit<ToastItem, 'id' | 'text'>>

export interface ToastHandle {
  update: (patch: Partial<Omit<ToastItem, 'id'>>) => void
  close: () => void
}

export const toasts = reactive<ToastItem[]>([])
const timers = new Map<number, ReturnType<typeof setTimeout>>()
let seq = 0

function arm(item: ToastItem) {
  clearTimeout(timers.get(item.id))
  timers.delete(item.id)
  if (item.duration > 0) timers.set(item.id, setTimeout(() => closeToast(item.id), item.duration))
}

export function closeToast(id: number) {
  clearTimeout(timers.get(id))
  timers.delete(id)
  const i = toasts.findIndex((t) => t.id === id)
  if (i > -1) toasts.splice(i, 1)
}

export function showToast(text: string, opts: ToastOptions = {}): ToastHandle {
  const kind = opts.kind ?? 'info'
  const item: ToastItem = { id: ++seq, text, kind, duration: kind === 'error' ? 6000 : 3000, ...opts }
  toasts.push(item)
  // 同时最多留 3 条，多的先关掉最早的
  while (toasts.length > 3) closeToast(toasts[0].id)
  arm(toasts[toasts.length - 1])
  return {
    update(patch) {
      const t = toasts.find((x) => x.id === item.id)
      if (!t) return
      Object.assign(t, patch)
      arm(t)
    },
    close: () => closeToast(item.id)
  }
}

/** 鼠标停在提示条上时暂停计时，移开后重新开始 */
export function holdToast(id: number, hold: boolean) {
  const t = toasts.find((x) => x.id === id)
  if (!t) return
  if (hold) {
    clearTimeout(timers.get(id))
    timers.delete(id)
  } else arm(t)
}

export function clearToasts() {
  for (const t of [...toasts]) closeToast(t.id)
}
