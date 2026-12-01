/* 跨组件共享的界面状态 */
import { ref } from 'vue'

/** 搜索框是否打开（导航栏按钮、快捷键都改它，SearchHost 负责显示） */
export const searchOpen = ref(false)
/** 手机端侧边菜单 */
export const menuOpen = ref(false)
/** 手机端文章目录浮层（右下角“目录”按钮切换，TocCard 负责显示） */
export const tocOpen = ref(false)
/** 阅读模式：隐藏侧栏和页脚 */
export const readMode = ref(false)

export function openSearch() {
  searchOpen.value = true
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
