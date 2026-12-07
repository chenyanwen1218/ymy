/* 博主工具底部的提示条：做完一件事说一声，出错时多停留一会儿。编辑器开着时也显示在最上面 */
import { ref } from 'vue'

export const toast = ref<{ id: number; text: string; error: boolean } | null>(null)

let timer: ReturnType<typeof setTimeout> | undefined
let seq = 0

export function showToast(text: string, error = false) {
  toast.value = { id: ++seq, text, error }
  clearTimeout(timer)
  timer = setTimeout(() => (toast.value = null), error ? 9000 : 6000)
}

export function hideToast() {
  clearTimeout(timer)
  toast.value = null
}
